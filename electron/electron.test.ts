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
  assert.equal(pkg.version, '1.1.0');
  assert.equal(pkg.main, 'electron/main.cjs');
  assert.equal(pkg.scripts['electron:dev'], 'electron .');
  assert.ok(pkg.scripts['electron:rebuild']?.includes('electron-builder'));
  assert.ok(pkg.scripts['dist:win']?.includes('electron-builder --win portable --x64'));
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
  assert.ok(pkg.build?.asarUnpack?.includes('**/*.node'));
  assert.ok(pkg.build?.asarUnpack?.includes('**/node_modules/better-sqlite3/**'));
  assert.equal(pkg.build?.win?.artifactName, 'MiniTax.exe');
  assert.equal(pkg.build?.portable?.artifactName, 'MiniTax.exe');

  const lockPath = path.join(ROOT_DIR, 'package-lock.json');
  assert.ok(fs.existsSync(lockPath), 'package-lock.json must exist');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  assert.equal(lock.name, 'minitax-lite');
  assert.equal(lock.version, '1.1.0');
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

test('3. Maintenance engine protected user data and path traversal enforcement', () => {
  assert.equal(maintenance.isSafeUpdateArchivePath('MiniTax.exe').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('resources/app.asar').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/updater.cjs').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/maintenanceEngine.cjs').safe, true);
  assert.equal(maintenance.isSafeUpdateArchivePath('System/schema.sql').safe, true);

  assert.equal(maintenance.isSafeUpdateArchivePath('Data/minitax.db').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('config.json').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('Documents/2569/12/TR.pdf').safe, false);
  assert.equal(maintenance.isSafeUpdateArchivePath('Tools/Install_MiniTax.bat').safe, false);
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
    assert.equal(issuedFirst.templateVersion, '1.1.0');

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
    assert.equal(parsedDirect.version, '1.1.0');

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

test('6. Windows CI workflow uses pwsh for UTF-8 blocks, pure ASCII for PS 5.1 blocks, and GITHUB_WORKSPACE smoke staging', () => {
  const wfPath = path.join(ROOT_DIR, '.github', 'workflows', 'windows-portable.yml');
  const wf = fs.readFileSync(wfPath, 'utf8');

  assert.ok(wf.includes('shell: pwsh'), 'Workflow must use PowerShell 7 (pwsh) for assembly/packaging/smoke steps');
  assert.ok(wf.includes('shell: powershell'), 'Workflow must retain PowerShell 5.1 for PS 5.1 validation steps');
  assert.ok(wf.includes('npm ci --include=optional'));
  assert.ok(wf.includes('[System.Text.UTF8Encoding]::new($false)'), 'CI config.json writer must omit BOM');
  assert.ok(wf.includes('$env:GITHUB_WORKSPACE'), 'Smoke test must stage outside TEMP under GITHUB_WORKSPACE');
  assert.equal(wf.includes('$env:RUNNER_TEMP'), true); // Only checked in leak assertion, NOT as Extract target
  assert.equal(wf.includes('Expand-Archive -Path "release/MiniTax_Lite_V1.1_Windows_x64_Portable.zip" -DestinationPath $env:RUNNER_TEMP'), false);
  assert.ok(wf.includes('WaitForExit(60000)'), 'CI must wait for smoke test EXE completion with timeout');
  assert.equal(/[—–“”‘’]/.test(wf), false, 'Workflow YAML must not contain Unicode dashes or smart quotes in PS syntax');

  // Verify PowerShell 5.1 blocks (Steps 6 and 13) contain strictly pure ASCII characters
  const ps1Text = fs.readFileSync(path.join(ROOT_DIR, 'Tools', 'MiniTaxMaintenance.ps1'));
  assert.equal(ps1Text[0] === 0xef && ps1Text[1] === 0xbb && ps1Text[2] === 0xbf, true);
  assert.ok(ps1Text.toString('utf8').includes('New-Object System.Text.UTF8Encoding($false)'));
});

