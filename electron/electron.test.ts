import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT_DIR = process.cwd();

const maintenance = require(path.join(ROOT_DIR, 'electron', 'maintenanceEngine.cjs'));
const mainBackend = require(path.join(ROOT_DIR, 'electron', 'main.cjs'));

test('1. Package configuration, lockfile sync, and offline Vite base path', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'minitax-lite');
  assert.equal(pkg.version, '2.0.0');
  assert.equal(pkg.main, 'electron/main.cjs');
  assert.equal(pkg.scripts['electron:dev'], 'electron .');
  assert.ok(pkg.scripts['electron:rebuild']?.includes('electron-builder'));
  assert.ok(pkg.scripts['dist:win']?.includes('electron-builder --win portable --x64'));
  assert.ok(pkg.scripts['dist:win:fast']?.includes('electron-builder --win dir --x64'));
  assert.ok(pkg.scripts['dist:win:all']?.includes('electron-builder --win dir portable --x64'));
  assert.ok(pkg.dependencies['better-sqlite3']);
  assert.ok(pkg.devDependencies['electron']);
  assert.ok(pkg.devDependencies['electron-builder']);
  assert.equal(pkg.devDependencies['typescript'], '5.9.3');
  assert.equal(pkg.dependencies['vite'], undefined);
  assert.equal(pkg.dependencies['@vitejs/plugin-react'], undefined);
  assert.equal(pkg.dependencies['@tailwindcss/vite'], undefined);
  assert.ok(pkg.devDependencies['vite']);
  assert.equal(pkg.dependencies['@google/genai'], undefined);
  assert.equal(pkg.dependencies['express'], undefined);
  assert.equal(pkg.build?.executableName, 'MiniTax');
  assert.equal(pkg.build?.win?.executableName, 'MiniTax');
  assert.ok(Array.isArray(pkg.build?.win?.target));
  assert.ok(pkg.build.win.target.some((t: { target: string }) => t.target === 'dir'));
  assert.ok(pkg.build.win.target.some((t: { target: string }) => t.target === 'portable'));
  assert.ok(pkg.build?.asarUnpack?.includes('**/*.node'));
  assert.ok(pkg.build?.asarUnpack?.includes('**/node_modules/better-sqlite3/**'));
  assert.equal(pkg.build?.win?.artifactName, 'MiniTax.exe');
  assert.equal(pkg.build?.portable?.artifactName, 'MiniTax.exe');

  const lockPath = path.join(ROOT_DIR, 'package-lock.json');
  assert.ok(fs.existsSync(lockPath), 'package-lock.json must exist');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(lock.name, 'minitax-lite');
  assert.equal(lock.version, '2.0.0');
  const lockKeys = Object.keys(lock.packages || {});
  assert.equal(lock.packages?.['node_modules/typescript']?.version, '5.9.3');
  assert.equal(lockKeys.some((k) => k.includes('@typescript/typescript-')), false);
  assert.ok(lockKeys.includes('node_modules/@esbuild/win32-x64'));
  assert.ok(lockKeys.includes('node_modules/@rolldown/binding-win32-x64-msvc'));
  assert.ok(lockKeys.includes('node_modules/@tailwindcss/oxide-win32-x64-msvc'));

  const viteCfg = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
  assert.ok(viteCfg.includes("base: './'"), "vite.config.ts must specify base: './' for Electron offline loading");
});

test('2. PowerShell UTF-8 BOM, no external Node dependency, MiniTax.exe guard, and ASCII .bat scripts', () => {
  const ps1Path = path.join(ROOT_DIR, 'Tools', 'MiniTaxMaintenance.ps1');
  const ps1Bytes = fs.readFileSync(ps1Path);
  assert.equal(ps1Bytes[0], 0xef, 'PS1 must start with UTF-8 BOM byte 0xEF');
  assert.equal(ps1Bytes[1], 0xbb, 'PS1 must start with UTF-8 BOM byte 0xBB');
  assert.equal(ps1Bytes[2], 0xbf, 'PS1 must start with UTF-8 BOM byte 0xBF');

  const ps1Text = ps1Bytes.slice(3).toString('utf8');
  assert.ok(
    ps1Text.includes('ไม่พบ MiniTax.exe กรุณาดาวน์โหลด Windows Portable Release ไม่ใช่ Source Code ZIP'),
    'PS1 must display clear Thai message when MiniTax.exe is missing'
  );
  assert.equal(/Get-Command\s+node/i.test(ps1Text), false, 'PS1 must never look up external node');
  assert.equal(ps1Text.includes('node.exe'), false, 'PS1 must never require external node.exe');

  const toolsDir = path.join(ROOT_DIR, 'Tools');
  const batFiles = fs.readdirSync(toolsDir).filter((f) => f.toLowerCase().endsWith('.bat'));
  assert.equal(batFiles.length, 7, 'Expected 7 maintenance .bat scripts in Tools/');
  for (const bat of batFiles) {
    const bytes = fs.readFileSync(path.join(toolsDir, bat));
    for (let i = 0; i < bytes.length; i += 1) {
      assert.ok(bytes[i] <= 0x7f, `${bat} contains non-ASCII byte at offset ${i}`);
    }
  }
});

test('3. Maintenance engine protected user data, unpacked runtime whitelist, and path traversal enforcement', () => {
  assert.equal(maintenance.isSafeUpdateArchivePath('MiniTax.exe').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('resources/app.asar').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('locales/th.pak').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('swiftshader/libEGL.dll').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('ffmpeg.dll').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('icudtl.dat').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/updater.cjs').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/maintenanceEngine.cjs').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/schema.sql').safe, true);

  assert.equal(maintenance.isSafeUpdateArchivePath('Data/minitax.db').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('config.json').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('Documents/2569/12/TR.pdf').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('Tools/Install_MiniTax.bat').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/Logs/startup-performance.log').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/Recovery/v1.0/MiniTax.exe').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('../MiniTax.exe').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('C:\\Windows\\System32\\cmd.exe').safe, false);

  assert.equal(mainBackend.isTempOrAsarPath(os.tmpdir()), true);
  assert.equal(mainBackend.isTempOrAsarPath(path.join(os.tmpdir(), 'extract-123')), true);
  assert.equal(mainBackend.isTempOrAsarPath('/opt/MiniTax/resources/app.asar'), true);
  assert.equal(mainBackend.isTempOrAsarPath('/opt/MiniTaxPortable'), false);
});

test('4. Real SQLite WAL integration: schema, persistence, contractNumber leading zeros, cancellation & integrity', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-sqlite-test-'));
  let db: any = null;
  try {
    const dirs = maintenance.ensurePortableLayout(tempRoot);
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });
    assert.ok(db, 'SQLite database handle must initialize');

    const journalMode = db.pragma('journal_mode', { simple: true });
    assert.equal(String(journalMode).toLowerCase(), 'wal');

    // Verify contract_number column exists (Schema v2)
    const docCols = db.prepare('PRAGMA table_info(documents)').all() as Array<{ name: string }>;
    assert.ok(docCols.some((c) => c.name === 'contract_number'));

    // Persist settings & customer
    mainBackend.saveSettingsToDb(db, dirs, {
      shopName: 'ร้านทดสอบมือถือ SQLite',
      legalName: 'บริษัท ทดสอบมือถือ จำกัด',
      address: '88 ถนนสาทร กรุงเทพฯ',
      taxId: '0105564009876',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '02-999-8888',
      isVatRegistered: true,
      defaultVatRate: 7,
      defaultPricingMode: 'INCLUSIVE',
      numberingMode: 'ANNUAL',
      digitLength: 6,
      prefixes: { TAX: 'TAX', STAX: 'STAX', REC: 'REC', TR: 'TR', CN: 'CN', DN: 'DN' },
      dataDirectory: dirs.data,
      backupDirectory: dirs.backup,
      paperSize: 'A4',
      orientation: 'PORTRAIT',
      printLayout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
      defaultCopies: 2,
      firstTimeSetupCompleted: true,
    });

    mainBackend.saveCustomerToDb(db, {
      id: 'cust-sqlite-1',
      customerType: 'INDIVIDUAL',
      name: 'คุณวรัญญา ทดสอบ',
      taxId: '1100702948152',
      address: '45/12 ถนนพระราม 9 กรุงเทพฯ',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '089-123-4567',
    });

    // Issue document with idempotency key & leading-zero contractNumber
    const issuePayload = {
      idempotencyKey: 'idem-sqlite-001',
      documentType: 'TR',
      issueDate: '2026-12-01',
      salesDate: '2026-12-01',
      taxDate: '2026-12-01',
      taxPeriod: '2026-12',
      pricingMode: 'INCLUSIVE',
      vatRate: 7,
      sellerSnapshot: {
        shopName: 'ร้านทดสอบมือถือ SQLite',
        legalName: 'บริษัท ทดสอบมือถือ จำกัด',
        address: '88 ถนนสาทร กรุงเทพฯ',
        taxId: '0105564009876',
        branchType: 'HEAD_OFFICE',
        branchCode: '00000',
        phone: '02-999-8888',
      },
      buyerSnapshot: {
        customerId: 'cust-sqlite-1',
        customerType: 'INDIVIDUAL',
        name: 'คุณวรัญญา ทดสอบ',
        taxId: '1100702948152',
        address: '45/12 ถนนพระราม 9 กรุงเทพฯ',
        branchType: 'HEAD_OFFICE',
        branchCode: '00000',
      },
      contractNumber: '000123',
      items: [
        {
          id: 'item-sql-1',
          category: 'โทรศัพท์มือถือ',
          description: 'iPhone 16 128GB',
          quantity: 1,
          unitPriceSatang: 2990000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [
            {
              id: 'dev-sql-1',
              brand: 'Apple',
              model: 'iPhone 16',
              imei1: '351234567890123',
            },
          ],
          grossBeforeDiscountSatang: 2990000,
          lineTotalAfterItemDiscountSatang: 2990000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 2990000,
          taxBaseSatang: 2794393,
          vatAmountSatang: 195607,
          lineGrandTotalSatang: 2990000,
        },
      ],
      subtotalSatang: 2990000,
      itemDiscountTotalSatang: 0,
      documentDiscountSatang: 0,
      totalDiscountSatang: 0,
      standardTaxBaseSatang: 2794393,
      zeroRatedBaseSatang: 0,
      exemptBaseSatang: 0,
      taxableAmountSatang: 2794393,
      totalBeforeVatSatang: 2794393,
      vatAmountSatang: 195607,
      grandTotalSatang: 2990000,
      thaiAmountInWords: 'สองหมื่นเก้าพันเก้าร้อยบาทถ้วน',
      paymentMethod: 'เงินสด',
      paidAmountSatang: 2990000,
      outstandingSatang: 0,
    };

    const issuedFirst = mainBackend.issueDocumentTransactional(db, issuePayload, 'ISSUED');
    assert.equal(issuedFirst.documentNumber, 'TR-2569-000001');
    assert.equal(issuedFirst.contractNumber, '000123');
    assert.equal(issuedFirst.templateVersion, '2.0.0');

    // Retry with identical idempotencyKey must NOT increment sequence
    const issuedRetry = mainBackend.issueDocumentTransactional(db, issuePayload, 'ISSUED');
    assert.equal(issuedRetry.documentNumber, 'TR-2569-000001');
    assert.equal(issuedRetry.id, issuedFirst.id);

    // Reopen database from disk to verify real SQLite durability
    db.close();
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });

    const loaded = mainBackend.loadInitialStateFromDb(db, dirs.root);
    assert.equal(loaded.settings.shopName, 'ร้านทดสอบมือถือ SQLite');
    assert.equal(loaded.customers.length, 1);
    assert.equal(loaded.documents.length, 1);
    assert.equal(loaded.documents[0].contractNumber, '000123');
    assert.equal(loaded.documents[0].items[0].devices[0].imei1, '351234567890123');

    // Cancel preserves immutable document record and marks CANCELLED
    const cancelRes = mainBackend.cancelDocumentTransactional(db, issuedFirst.id, 'ทดสอบการยกเลิก');
    assert.equal(cancelRes.ok, true);
    assert.equal(cancelRes.documentNumber, 'TR-2569-000001');

    const afterCancel = mainBackend.loadInitialStateFromDb(db, dirs.root);
    assert.equal(afterCancel.documents.length, 1);
    assert.equal(afterCancel.documents[0].status, 'CANCELLED');
    assert.equal(afterCancel.documents[0].cancellationReason, 'ทดสอบการยกเลิก');

    const integrity = mainBackend.runIntegrityCheckOnDb(db);
    assert.equal(integrity.ok, true);

    const rec = mainBackend.reconcileSequencesOnDb(db);
    assert.ok(Array.isArray(rec));
    assert.equal(rec.length, 1);
    assert.equal(rec[0].currentSequence, 1);
  } finally {
    try {
      if (db && typeof db.close === 'function') db.close();
    } catch {
      // ignore close error
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('5. JSON UTF-8 without BOM guarantee and legacy BOM config compatibility', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-json-bom-test-'));
  try {
    const dirs = maintenance.ensurePortableLayout(tempRoot);
    const cfgBytes = fs.readFileSync(dirs.configFile);
    assert.notEqual(
      cfgBytes[0] === 0xef && cfgBytes[1] === 0xbb && cfgBytes[2] === 0xbf,
      true,
      'Newly created config.json must NOT contain UTF-8 BOM'
    );
    const parsedDirect = JSON.parse(cfgBytes.toString('utf8'));
    assert.equal(parsedDirect.version, '2.0.0');

    // Simulate legacy config.json written with UTF-8 BOM + custom user settings
    const legacyCfg = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(JSON.stringify({ version: '1.1.0', customShopNote: 'ห้ามเขียนทับ' }, null, 2), 'utf8'),
    ]);
    fs.writeFileSync(dirs.configFile, legacyCfg);

    // Ensure layout re-run does NOT overwrite user config, and readPortableConfig strips BOM safely
    maintenance.ensurePortableLayout(tempRoot);
    const readBack = maintenance.readPortableConfig(tempRoot);
    assert.equal(readBack.version, '1.1.0');
    assert.equal(readBack.customShopNote, 'ห้ามเขียนทับ');
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('6. Windows CI workflow uses pwsh for UTF-8 blocks, pure ASCII for PS 5.1 blocks, GITHUB_WORKSPACE smoke staging, and atomic result JSON verification', () => {
  const wfPath = path.join(ROOT_DIR, '.github', 'workflows', 'windows-portable.yml');
  const wf = fs.readFileSync(wfPath, 'utf8');

  assert.ok(wf.includes('shell: pwsh'), 'Workflow must use PowerShell 7 (pwsh) for assembly/packaging/smoke steps');
  assert.ok(wf.includes('shell: powershell'), 'Workflow must retain PowerShell 5.1 for PS 5.1 validation steps');
  assert.ok(wf.includes('npm ci --include=optional'));
  assert.ok(wf.includes('[System.Text.UTF8Encoding]::new($false)'), 'CI config.json writer must omit BOM');
  assert.ok(wf.includes('$env:GITHUB_WORKSPACE'), 'Smoke test must stage outside TEMP under GITHUB_WORKSPACE');
  assert.equal(wf.includes('$env:RUNNER_TEMP'), true); // Only checked in leak assertion, NOT as Extract target
  assert.equal(wf.includes('Expand-Archive -Path "release/MiniTax_Lite_V2.0_Windows_x64_Portable.zip" -DestinationPath $env:RUNNER_TEMP'), false);
  assert.ok(wf.includes('--smoke-run-id=$runId'), 'CI must pass unique --smoke-run-id per smoke run');
  assert.ok(wf.includes('--smoke-result-file=$resultFile'), 'CI must pass --smoke-result-file independent of STDOUT');
  assert.ok(wf.includes('Read-SafeLogText'), 'CI must normalize null/empty STDOUT and STDERR logs before regex usage');
  assert.ok(wf.includes('$null -eq $raw'), 'CI must guard null Get-Content -Raw output cleanly');
  assert.ok(wf.includes('Win32_Process'), 'CI must track spawned MiniTax.exe child processes for Single Portable');
  assert.ok(wf.includes('testStatus -ne "PASS"') && wf.includes('applicationReady -ne $true'), 'CI must validate machine-readable JSON pass criteria strictly');
  assert.ok(wf.includes('Launcher-to-Ready') && wf.includes('InternalStartup') && wf.includes('ProcessShutdown') && wf.includes('TotalSmokeTestExecution'), 'CI must separate startup, shutdown, and smoke execution metrics');
  assert.ok(wf.includes('ci-diagnostics'), 'CI must preserve diagnostic logs under release/ci-diagnostics');
  assert.ok(wf.includes('if: always()'), 'Artifact upload step must preserve diagnostics on failure');
  assert.equal(wf.includes('continue-on-error'), false, 'CI must NEVER use continue-on-error to hide benchmark failures');
  assert.ok(wf.includes('MiniTax_Lite_V2.0_Windows_x64_Fast_Portable.zip'), 'CI must build Fast Portable ZIP');
  assert.ok(wf.includes('MiniTax_Lite_V2.0_Windows_x64_Update.zip'), 'CI release notes must document separate Update ZIP status');
  assert.ok(wf.includes('startup-performance.log'), 'CI must verify startup-performance.log output');
  assert.ok(wf.includes('-le 5'), 'CI must benchmark 5 cold-flag and 5 warm-flag launches');
  assert.equal(/[—–“”‘’]/.test(wf), false, 'Workflow YAML must not contain Unicode dashes or smart quotes in PS syntax');

  // Verify PowerShell maintenance script BOM, Unpacked Portable detection, and pure UTF-8 encoding writer
  const ps1Text = fs.readFileSync(path.join(ROOT_DIR, 'Tools', 'MiniTaxMaintenance.ps1'));
  assert.equal(ps1Text[0] === 0xef && ps1Text[1] === 0xbb && ps1Text[2] === 0xbf, true);
  const psStr = ps1Text.toString('utf8');
  assert.ok(psStr.includes('New-Object System.Text.UTF8Encoding($false)'));
  assert.ok(psStr.includes('Get-MiniTaxDistributionInfo'));
  assert.ok(psStr.includes('Fast Portable (Unpacked)'));
});

test('7. Startup profiler logs all 11 milestones cleanly into System/Logs/startup-performance.log', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-perf-log-test-'));
  try {
    const dirs = maintenance.ensurePortableLayout(tempRoot);
    const profiler = mainBackend.createStartupProfiler(process.hrtime.bigint());
    for (const stage of mainBackend.STARTUP_MILESTONE_NAMES) {
      if (stage !== 'Process Launch') {
        profiler.record(stage);
      }
    }
    const summary = profiler.flush(dirs);
    assert.ok(summary, 'Profiler summary must be returned');
    assert.equal(summary.milestones.length, 11, 'Expected exact 11 startup milestones');
    assert.ok(summary.rssMb > 0, 'RSS memory telemetry must be positive');

    const logFile = path.join(dirs.logs, 'startup-performance.log');
    assert.ok(fs.existsSync(logFile), 'startup-performance.log must be created');
    const logContent = fs.readFileSync(logFile, 'utf8');
    for (const stage of mainBackend.STARTUP_MILESTONE_NAMES) {
      assert.ok(logContent.includes(`${stage}=`), `Missing milestone "${stage}" in startup-performance.log`);
    }
    assert.ok(logContent.includes('rss='), 'Missing RSS memory measurement in log line');
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('8. Pre-migration mandatory backup, composite indexes, bounded startup snapshot, and single-flight background maintenance', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-fast-sqlite-test-'));
  let db: any = null;
  try {
    const dirs = maintenance.ensurePortableLayout(tempRoot);
    const BetterSqlite3 = require('better-sqlite3');
    // Seed a Schema v1 DB lacking contract_number column to test pre-migration backup + safe upgrade
    const v1Db = new BetterSqlite3(dirs.dbFile);
    v1Db.exec(`
      CREATE TABLE app_metadata (database_uuid TEXT PRIMARY KEY, schema_version INTEGER NOT NULL, application_version TEXT NOT NULL, creation_date TEXT NOT NULL, migration_metadata TEXT);
      CREATE TABLE schema_migrations (migration_id TEXT PRIMARY KEY, source_schema_version INTEGER NOT NULL, target_schema_version INTEGER NOT NULL, executed_at TEXT NOT NULL, migration_result TEXT NOT NULL);
      CREATE TABLE settings (id INTEGER PRIMARY KEY, shop_json TEXT NOT NULL, vat_json TEXT NOT NULL, numbering_json TEXT NOT NULL, printing_json TEXT NOT NULL, preferences_json TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE customers (id TEXT PRIMARY KEY, customer_type TEXT NOT NULL, name TEXT NOT NULL, company_name TEXT, tax_id TEXT, address TEXT, branch_type TEXT NOT NULL, branch_code TEXT NOT NULL, phone TEXT, email TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE sales_transactions (id TEXT PRIMARY KEY, sales_date TEXT NOT NULL, primary_document_id TEXT, sale_total_satang INTEGER NOT NULL, paid_total_satang INTEGER NOT NULL, sale_status TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE documents (id TEXT PRIMARY KEY, idempotency_key TEXT, document_type TEXT NOT NULL, document_number TEXT NOT NULL UNIQUE, status TEXT NOT NULL, transaction_id TEXT NOT NULL, counts_as_primary_sale INTEGER NOT NULL, recognizes_output_vat INTEGER NOT NULL, issue_date TEXT NOT NULL, sales_date TEXT NOT NULL, tax_date TEXT NOT NULL, tax_period TEXT NOT NULL, pricing_mode TEXT NOT NULL, vat_rate REAL NOT NULL, seller_snapshot_json TEXT NOT NULL, buyer_snapshot_json TEXT NOT NULL, subtotal_satang INTEGER NOT NULL, item_discount_total_satang INTEGER NOT NULL, document_discount_satang INTEGER NOT NULL, total_discount_satang INTEGER NOT NULL, standard_tax_base_satang INTEGER NOT NULL, zero_rated_base_satang INTEGER NOT NULL, exempt_base_satang INTEGER NOT NULL, taxable_amount_satang INTEGER NOT NULL, total_before_vat_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, grand_total_satang INTEGER NOT NULL, thai_amount_in_words TEXT NOT NULL, payment_method TEXT NOT NULL, paid_amount_satang INTEGER NOT NULL, outstanding_satang INTEGER NOT NULL, reference_document_id TEXT, reference_document_number TEXT, reference_document_date TEXT, adjustment_reason TEXT, original_amount_satang INTEGER, corrected_amount_satang INTEGER, difference_amount_satang INTEGER, cancelled_at TEXT, cancellation_reason TEXT, replaced_by_document_id TEXT, replaced_by_document_number TEXT, notes TEXT, template_version TEXT NOT NULL, archived_pdf_path TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE document_items (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, line_number INTEGER NOT NULL, product_code TEXT, category TEXT NOT NULL, description TEXT NOT NULL, unit TEXT, quantity REAL NOT NULL, unit_price_satang INTEGER NOT NULL, discount_satang INTEGER NOT NULL, tax_treatment TEXT NOT NULL, vat_rate REAL NOT NULL, tax_base_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, line_grand_total_satang INTEGER NOT NULL);
      CREATE TABLE device_identifiers (id TEXT PRIMARY KEY, document_item_id TEXT NOT NULL, imei_1 TEXT, imei_2 TEXT, serial_number TEXT, brand TEXT, model TEXT, storage_capacity TEXT, ram TEXT, color TEXT, condition TEXT, warranty_period TEXT, warranty_expire_date TEXT, notes TEXT);
      CREATE TABLE purchase_vat (id TEXT PRIMARY KEY, invoice_date TEXT NOT NULL, receive_date TEXT NOT NULL, tax_period TEXT NOT NULL, invoice_number TEXT NOT NULL, supplier_name TEXT NOT NULL, supplier_tax_id TEXT NOT NULL, branch_type TEXT NOT NULL, branch_code TEXT NOT NULL, taxable_amount_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, total_amount_satang INTEGER NOT NULL, deductibility_status TEXT NOT NULL, deductible_vat_satang INTEGER NOT NULL, non_deductible_vat_satang INTEGER NOT NULL, adjustment_reference TEXT, notes TEXT, created_at TEXT NOT NULL);
      CREATE TABLE sequences (id TEXT PRIMARY KEY, document_type TEXT NOT NULL, period_key TEXT NOT NULL, prefix TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', current_sequence INTEGER NOT NULL, updated_at TEXT NOT NULL, UNIQUE(document_type, period_key, scope));
      CREATE TABLE audit_logs (id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, timestamp TEXT NOT NULL, operator_info TEXT, details TEXT NOT NULL);
      INSERT INTO app_metadata VALUES ('legacy-v1-uuid', 1, '1.0.0', '2026-01-01T00:00:00Z', '{}');
    `);
    v1Db.close();

    // Open with initSqliteDatabase -> must create PreMigration backup and upgrade to v2
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });
    assert.ok(db, 'Upgraded v2 DB handle must initialize cleanly');

    const backupFiles = fs.readdirSync(dirs.backup);
    assert.ok(
      backupFiles.some((f) => f.startsWith('MiniTax_Backup_PreMigration_') && f.endsWith('.db')),
      'Mandatory PreMigration backup file must exist before ALTER TABLE'
    );

    const metaAfter = db.prepare('SELECT database_uuid, schema_version FROM app_metadata LIMIT 1').get();
    assert.equal(metaAfter.database_uuid, 'legacy-v1-uuid', 'Existing DB UUID must be preserved');
    assert.equal(Number(metaAfter.schema_version), 4, 'Schema must upgrade to v4');

    const indexes = db
      .prepare("SELECT name FROM sqlite_master WHERE type='index'")
      .all()
      .map((r: { name: string }) => r.name);
    assert.ok(indexes.includes('idx_documents_issue_created'), 'Composite document index must exist');
    assert.ok(indexes.includes('idx_document_items_doc_line'), 'Composite item index must exist');

    // Insert 12 documents and verify bounded snapshot vs full hydration
    for (let i = 1; i <= 12; i++) {
      mainBackend.issueDocumentTransactional(db, {
        idempotencyKey: `snap-idem-${i}`,
        documentType: 'TR',
        issueDate: `2026-12-${String(i).padStart(2, '0')}`,
        salesDate: `2026-12-${String(i).padStart(2, '0')}`,
        taxDate: `2026-12-${String(i).padStart(2, '0')}`,
        taxPeriod: '2026-12',
        pricingMode: 'INCLUSIVE',
        vatRate: 7,
        sellerSnapshot: { shopName: 'ร้านทดสอบ' },
        buyerSnapshot: { name: `ลูกค้า ${i}` },
        items: [{ id: `it-${i}`, category: 'โทรศัพท์มือถือ', description: `Model ${i}`, quantity: 1, unitPriceSatang: 100000, lineGrandTotalSatang: 100000 }],
        grandTotalSatang: 100000,
        paidAmountSatang: 100000
      });
    }

    const snap = mainBackend.loadStartupSnapshotFromDb(db, dirs, 5);
    assert.equal(snap.documents.length, 5, 'Startup snapshot should bound loaded documents');
    assert.equal(snap.totalDocumentCount, 12, 'Startup snapshot must report full count');
    assert.equal(snap.isPartialSnapshot, true);

    const full = mainBackend.loadInitialStateFromDb(db, dirs);
    assert.equal(full.documents.length, 12, 'Full state must hydrate all 12 documents');

    // Clear pre-migration backup so background catch-up backup is needed, then test single-flight deduplication
    for (const f of fs.readdirSync(dirs.backup)) {
      fs.unlinkSync(path.join(dirs.backup, f));
    }

    const [m1, m2] = await Promise.all([
      mainBackend.runBackgroundStartupMaintenance(db, dirs),
      mainBackend.runBackgroundStartupMaintenance(db, dirs)
    ]);
    assert.equal(m1.ran, true);
    assert.equal(m2.ran, true);
    assert.equal(m1.backupFilePath, m2.backupFilePath, 'Concurrent background backups must deduplicate');

    const m3 = await mainBackend.runBackgroundStartupMaintenance(db, dirs);
    assert.equal(m3.skipped, true, 'Subsequent call in same session must skip redundant backup');
  } finally {
    try {
      if (db && typeof db.close === 'function') db.close();
    } catch {
      // ignore
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('9. Atomic smoke test result writer emits BOM-free JSON cleanly without leftover temp files', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-smoke-json-test-'));
  try {
    const resultPath = path.join(tempRoot, 'nested', 'smoke_result.json');
    const payload = {
      runId: 'run-abc-123',
      applicationVersion: '2.0.0',
      distributionMode: 'SINGLE_PORTABLE',
      startupKind: 'COLD_START',
      startupDurationMs: 1420.5,
      totalSmokeTestMs: 1685.2,
      memoryRssMb: 129.4,
      databasePath: path.join(tempRoot, 'Data', 'minitax.db'),
      databaseUuid: 'uuid-test-999',
      schemaVersion: 4,
      journalMode: 'wal',
      integrityResult: 'ok',
      applicationReady: true,
      testStatus: 'PASS'
    };

    const writtenPath = mainBackend.writeSmokeTestResultAtomically(resultPath, payload);
    assert.equal(writtenPath, path.resolve(resultPath));

    const bytes = fs.readFileSync(resultPath);
    assert.notEqual(
      bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf,
      true,
      'Atomic smoke result JSON must NOT have UTF-8 BOM'
    );

    const parsed = JSON.parse(bytes.toString('utf8'));
    assert.equal(parsed.runId, 'run-abc-123');
    assert.equal(parsed.applicationVersion, '2.0.0');
    assert.equal(parsed.distributionMode, 'SINGLE_PORTABLE');
    assert.equal(parsed.schemaVersion, 4);
    assert.equal(parsed.journalMode, 'wal');
    assert.equal(parsed.integrityResult, 'ok');
    assert.equal(parsed.applicationReady, true);
    assert.equal(parsed.testStatus, 'PASS');

    const dirEntries = fs.readdirSync(path.dirname(resultPath));
    assert.deepEqual(dirEntries, ['smoke_result.json'], 'No temporary files may remain after atomic rename');
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

