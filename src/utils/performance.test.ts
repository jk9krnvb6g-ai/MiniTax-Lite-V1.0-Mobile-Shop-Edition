import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';
import { DOCUMENT_TYPE_LABELS_TH } from './documentLabels';

const ROOT_DIR = process.cwd();

test('Performance: documentLabels exports all 6 document types with zero heavy deps', () => {
  const keys = Object.keys(DOCUMENT_TYPE_LABELS_TH).sort();
  assert.deepEqual(keys, ['CN', 'DN', 'REC', 'STAX', 'TAX', 'TR']);
  for (const key of keys) {
    const entry = DOCUMENT_TYPE_LABELS_TH[key as keyof typeof DOCUMENT_TYPE_LABELS_TH];
    assert.ok(entry.title.length > 0);
    assert.ok(entry.subtitle.length > 0);
    assert.ok(entry.shortLabel.length > 0);
  }
});

test('Performance: SQLite schema preserves WAL durability and adds 3 composite indexes with optimal query plans', () => {
  const schemaPath = path.join(ROOT_DIR, 'electron', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  assert.match(schemaSql, /PRAGMA journal_mode\s*=\s*WAL;/i);
  assert.match(schemaSql, /PRAGMA foreign_keys\s*=\s*ON;/i);
  assert.match(schemaSql, /PRAGMA busy_timeout\s*=\s*5000;/i);

  const mainSrc = fs.readFileSync(path.join(ROOT_DIR, 'electron', 'main.cjs'), 'utf8');
  for (const idxName of [
    'idx_device_identifiers_item_id',
    'idx_documents_status_deleted_issue_created',
    'idx_documents_period_status',
  ]) {
    assert.ok(schemaSql.includes(idxName), `schema.sql missing ${idxName}`);
    assert.ok(mainSrc.includes(idxName), `main.cjs fast-startup path missing ${idxName}`);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-perf-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  try {
    const db = new Database(dbPath);
    db.exec(schemaSql);

    const startupPlan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT dev.* FROM device_identifiers dev
         INNER JOIN document_items di ON di.id = dev.document_item_id
         INNER JOIN (SELECT id FROM documents ORDER BY issue_date DESC, created_at DESC LIMIT 150) rd
           ON rd.id = di.document_id`
      )
      .all() as Array<{ detail: string }>;
    const startupDetails = startupPlan.map((r) => r.detail).join(' | ');
    assert.equal(
      /SCAN dev\b/.test(startupDetails),
      false,
      `Expected indexed lookup on device_identifiers, got: ${startupDetails}`
    );

    const pagePlan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT * FROM documents
         WHERE status = 'ISSUED' AND is_deleted = 0
         ORDER BY issue_date DESC, created_at DESC
         LIMIT 50`
      )
      .all() as Array<{ detail: string }>;
    const pageDetails = pagePlan.map((r) => r.detail).join(' | ');
    assert.equal(
      pageDetails.includes('USE TEMP B-TREE FOR ORDER BY'),
      false,
      `Expected no temp B-tree sort for page50_issued, got: ${pageDetails}`
    );

    const aggPlan = db
      .prepare(
        `EXPLAIN QUERY PLAN
         SELECT COUNT(*), COALESCE(SUM(grand_total_satang), 0)
         FROM documents
         WHERE tax_period = '2026-12' AND status = 'ISSUED' AND is_deleted = 0`
      )
      .all() as Array<{ detail: string }>;
    const aggDetails = aggPlan.map((r) => r.detail).join(' | ');
    assert.ok(
      aggDetails.includes('idx_documents_period_status'),
      `Expected idx_documents_period_status for period aggregate, got: ${aggDetails}`
    );

    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Performance: UI avoids backdrop-blur, static heavy-engine imports, unbounded history rendering, and chart entry animations', () => {
  const walkFiles = (dir: string): string[] => {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkFiles(full));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  for (const file of walkFiles(path.join(ROOT_DIR, 'src'))) {
    if (file.endsWith('.test.ts')) continue;
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(
      src.includes('backdrop-blur'),
      false,
      `Found expensive backdrop-blur in ${path.relative(ROOT_DIR, file)}`
    );
  }

  const uiFiles = [
    path.join(ROOT_DIR, 'src', 'App.tsx'),
    ...walkFiles(path.join(ROOT_DIR, 'src', 'components')),
  ];
  for (const file of uiFiles) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(
      /from\s+['"][^'"]*(exportEngine|reportEngine|pdfEngine)['"]/.test(src),
      false,
      `Found static heavy-engine import in ${path.relative(ROOT_DIR, file)}`
    );
  }

  const historySrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'DocumentHistoryView.tsx'),
    'utf8'
  );
  assert.ok(historySrc.includes('useDebouncedValue'));
  assert.ok(historySrc.includes('paginateItems'));
  assert.ok(historySrc.includes('<Pagination'));

  const dashboardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'DashboardView.tsx'),
    'utf8'
  );
  assert.ok(dashboardSrc.includes('isAnimationActive={false}'));
});
