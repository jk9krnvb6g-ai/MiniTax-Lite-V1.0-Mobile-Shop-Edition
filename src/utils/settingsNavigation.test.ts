import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import Database from 'better-sqlite3';
import {
  getProductMasterTabMeta,
  PRODUCT_MASTER_TABS,
  resolveProductMasterTab,
  resolveSettingsSection,
  SETTINGS_SECTION_IDS,
} from './settingsNavigation';

const require = createRequire(import.meta.url);
const ROOT_DIR = process.cwd();

test('Settings Navigation: all 8 cards map 1-to-1 and reject stale/invalid state', () => {
  assert.deepEqual(
    [...SETTINGS_SECTION_IDS],
    [
      'SHOP_INFO',
      'CUSTOMERS',
      'PRODUCTS_BRANDS',
      'PRINTING',
      'DATABASE',
      'BACKUP_RESTORE',
      'APP_UPDATE',
      'ABOUT',
    ]
  );
  assert.equal(new Set(SETTINGS_SECTION_IDS).size, 8);

  for (const id of SETTINGS_SECTION_IDS) {
    assert.equal(resolveSettingsSection(id), id);
  }
  assert.equal(resolveSettingsSection('DATA_MANAGEMENT'), 'SHOP_INFO');
  assert.equal(resolveSettingsSection('ADVANCED'), 'SHOP_INFO');
  assert.equal(resolveSettingsSection('UNKNOWN_TAB'), 'SHOP_INFO');
  assert.equal(resolveSettingsSection(null), 'SHOP_INFO');
  assert.equal(resolveSettingsSection(undefined), 'SHOP_INFO');
});

test('Product Management: exact 7 separate tabs with no customer or merged tabs', () => {
  const tabIds = PRODUCT_MASTER_TABS.map((t) => t.id);
  assert.deepEqual(tabIds, [
    'PRODUCT_NAME',
    'BRAND',
    'MODEL',
    'RAM',
    'STORAGE',
    'COLOR',
    'WARRANTY',
  ]);
  assert.equal(tabIds.includes('CUSTOMERS' as never), false);
  assert.equal(tabIds.includes('BRAND_MODEL' as never), false);
  assert.equal(tabIds.includes('RAM_STORAGE' as never), false);

  // Invalid/legacy tab names fall back safely to PRODUCT_NAME
  assert.equal(resolveProductMasterTab('CUSTOMERS'), 'PRODUCT_NAME');
  assert.equal(resolveProductMasterTab('BRAND_MODEL'), 'PRODUCT_NAME');
  assert.equal(resolveProductMasterTab('RAM_STORAGE'), 'PRODUCT_NAME');
  assert.equal(resolveProductMasterTab('RAM'), 'RAM');
  assert.equal(resolveProductMasterTab('STORAGE'), 'STORAGE');
  assert.equal(getProductMasterTabMeta('STORAGE').label, 'ความจุ');
  assert.equal(getProductMasterTabMeta('RAM').label, 'RAM');
});

test('Settings Navigation: 100 rapid switching cycles preserve strict 1-to-1 section resolution', () => {
  const sequence = [
    'PRODUCTS_BRANDS',
    'CUSTOMERS',
    'DATABASE',
    'PRINTING',
    'BACKUP_RESTORE',
    'APP_UPDATE',
    'ABOUT',
    'SHOP_INFO',
  ] as const;

  let current = 'SHOP_INFO';
  for (let i = 0; i < 100; i++) {
    const target = sequence[i % sequence.length];
    current = resolveSettingsSection(target);
    assert.equal(current, target);
  }
});

test('SettingsView & MasterDataManagementPanel enforce state isolation and single source of truth', () => {
  const settingsSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'SettingsView.tsx'),
    'utf8'
  );
  assert.equal(settingsSrc.includes('DATA_MANAGEMENT'), false);
  assert.equal(settingsSrc.includes('setActiveCard'), false);
  assert.equal(settingsSrc.includes('setActiveGroup'), false);
  assert.ok(settingsSrc.includes("safeSection === 'CUSTOMERS'"));
  assert.ok(settingsSrc.includes("safeSection === 'PRODUCTS_BRANDS'"));
  assert.ok(settingsSrc.includes('<CustomerManagementPanel'));
  assert.ok(settingsSrc.includes('<ProductMasterManagementPanel'));

  const panelSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'MasterDataManagementPanel.tsx'),
    'utf8'
  );
  assert.ok(panelSrc.includes('export const CustomerManagementPanel'));
  assert.ok(panelSrc.includes('export const ProductMasterManagementPanel'));
  assert.ok(panelSrc.includes('React.memo'));
  assert.ok(panelSrc.includes('useDebouncedValue'));
  assert.equal(panelSrc.includes('BRAND_MODEL'), false);
  assert.equal(panelSrc.includes('RAM_STORAGE'), false);
});

test('DEV LocalStorage: customer & product CRUD persist and deleted seeded item never resurrects', async () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { window?: unknown }).window = { localStorage: mockLocalStorage };
  (globalThis as { localStorage?: unknown }).localStorage = mockLocalStorage;

  try {
    const { repository } = await import('../repositories/browserRepository');
    // Seeded items exist initially
    const initialSuggestions = repository.getMasterSuggestions();
    const initialBrand = initialSuggestions.find((s) => s.category === 'BRAND');
    assert.ok(initialBrand, 'Expected at least one seeded BRAND');

    // Delete a seeded item and verify it never comes back on re-read
    const delRes = repository.deleteMasterSuggestion(initialBrand.id);
    assert.equal(delRes.ok, true);
    assert.equal(
      repository.getMasterSuggestions().some((s) => s.id === initialBrand.id),
      false,
      'Deleted seeded suggestion must not resurrect after restart'
    );

    // Add BRAND -> MODEL relation, verify
    const newBrand = repository.saveMasterSuggestion({
      category: 'BRAND',
      value: 'TestBrand_SettingsHotfix',
    });
    assert.equal(newBrand.ok, true);
    const newModel = repository.saveMasterSuggestion({
      category: 'MODEL',
      value: 'TestPhone_3',
      parentBrand: 'TestBrand_SettingsHotfix',
    });
    assert.equal(newModel.ok, true);
    assert.equal(newModel.suggestion?.parentBrand, 'TestBrand_SettingsHotfix');

    // Add, edit, delete customer
    const savedCust = repository.saveCustomer({
      customerType: 'INDIVIDUAL',
      name: 'ลูกค้าทดสอบ Settings',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '081-000-0001',
    });
    assert.ok(repository.getCustomers().some((c) => c.id === savedCust.id));
    const editedCust = repository.saveCustomer({
      id: savedCust.id,
      customerType: 'INDIVIDUAL',
      name: 'ลูกค้าทดสอบแก้ไขแล้ว',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '081-000-0002',
    });
    assert.equal(editedCust.name, 'ลูกค้าทดสอบแก้ไขแล้ว');
    assert.equal(repository.deleteCustomer(savedCust.id).ok, true);
    assert.equal(repository.getCustomers().some((c) => c.id === savedCust.id), false);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
  }
});

test('PROD SQLite: deleted suggestion never resurrects on reopen & historical doc snapshots stay intact', () => {
  const maintenance = require(path.join(ROOT_DIR, 'electron', 'maintenanceEngine.cjs'));
  const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'electron', 'schema.sql'), 'utf8');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-settings-hotfix-'));
  const dbPath = path.join(tmpDir, 'minitax.db');

  try {
    let db = new Database(dbPath);
    db.exec(schemaSql);
    maintenance.ensureMasterDataTablesAndSeed(db, '2026-12-23T00:00:00.000Z');

    const seeded = db
      .prepare("SELECT id, value FROM master_suggestions WHERE is_seed = 1 LIMIT 1")
      .get() as { id: string; value: string };
    assert.ok(seeded?.id);

    // Delete seeded item & insert custom brand+model
    db.prepare('DELETE FROM master_suggestions WHERE id = ?').run(seeded.id);
    db.prepare(
      `INSERT INTO master_suggestions (
         id, category, value, normalized_value, parent_brand, normalized_parent_brand,
         usage_count, is_seed, created_at, updated_at
       ) VALUES ('brand-test', 'BRAND', 'TestBrandSQL', 'testbrandsql', '', '', 0, 0, '2026-12-23T00:00:00Z', '2026-12-23T00:00:00Z')`
    ).run();
    db.prepare(
      `INSERT INTO master_suggestions (
         id, category, value, normalized_value, parent_brand, normalized_parent_brand,
         usage_count, is_seed, created_at, updated_at
       ) VALUES ('model-test', 'MODEL', 'TestModelSQL', 'testmodelsql', 'TestBrandSQL', 'testbrandsql', 0, 0, '2026-12-23T00:00:00Z', '2026-12-23T00:00:00Z')`
    ).run();

    // Insert customer + historical document snapshot, then delete customer
    db.prepare(
      `INSERT INTO customers (id, customer_type, name, branch_type, branch_code, phone, created_at, updated_at)
       VALUES ('cust-hist', 'INDIVIDUAL', 'คุณสมชาย ประวัติเดิม', 'HEAD_OFFICE', '00000', '081-111-1111', '2026-12-23T00:00:00Z', '2026-12-23T00:00:00Z')`
    ).run();
    db.prepare(
      `INSERT INTO sales_transactions (id, sales_date, sale_total_satang, paid_total_satang, sale_status, created_at)
       VALUES ('tx-hist', '2026-12-23', 100000, 100000, 'ACTIVE', '2026-12-23T00:00:00Z')`
    ).run();
    db.prepare(
      `INSERT INTO documents (
         id, document_type, document_number, status, transaction_id, counts_as_primary_sale, recognizes_output_vat,
         issue_date, sales_date, tax_date, tax_period, pricing_mode, vat_rate, seller_snapshot_json, buyer_snapshot_json,
         subtotal_satang, item_discount_total_satang, document_discount_satang, total_discount_satang,
         standard_tax_base_satang, zero_rated_base_satang, exempt_base_satang, taxable_amount_satang,
         total_before_vat_satang, vat_amount_satang, grand_total_satang, thai_amount_in_words,
         payment_method, paid_amount_satang, outstanding_satang, is_deleted, template_version, created_at, updated_at
       ) VALUES (
         'doc-hist', 'TR', 'TR256912-000001', 'ISSUED', 'tx-hist', 1, 1,
         '2026-12-23', '2026-12-23', '2026-12-23', '2026-12', 'INCLUSIVE', 7, '{}', '{"name":"คุณสมชาย ประวัติเดิม"}',
         100000, 0, 0, 0, 93458, 0, 0, 93458, 93458, 6542, 100000, 'หนึ่งพันบาทถ้วน',
         'CASH', 100000, 0, 0, '2.0', '2026-12-23T00:00:00Z', '2026-12-23T00:00:00Z'
       )`
    ).run();
    db.prepare('DELETE FROM customers WHERE id = ?').run('cust-hist');
    db.close();

    // Reopen DB & re-run seed check
    db = new Database(dbPath);
    maintenance.ensureMasterDataTablesAndSeed(db, '2026-12-24T00:00:00.000Z');

    assert.equal(
      db.prepare('SELECT id FROM master_suggestions WHERE id = ?').get(seeded.id),
      undefined,
      'Deleted seeded suggestion must stay deleted after SQLite reopen'
    );
    const modelRow = db
      .prepare('SELECT parent_brand FROM master_suggestions WHERE id = ?')
      .get('model-test') as { parent_brand: string };
    assert.equal(modelRow.parent_brand, 'TestBrandSQL');

    const docRow = db
      .prepare('SELECT buyer_snapshot_json FROM documents WHERE id = ?')
      .get('doc-hist') as { buyer_snapshot_json: string };
    assert.equal(JSON.parse(docRow.buyer_snapshot_json).name, 'คุณสมชาย ประวัติเดิม');
    db.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
