import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { MINITAX_APP_VERSION, MINITAX_SCHEMA_VERSION } from './maintenance';
import { aggregateSalesAndVatMetrics } from './finance';
import {
  aggregateTopBrands,
  aggregateTopCustomers,
  aggregateTopProducts,
  buildActiveFilterChips,
  filterDocumentsSmart,
  paginateItems,
  resolveDatePresetRange,
  sortDocuments,
  summarizeDocumentSet,
} from './analyticsFilter';
import type { FinancialDocument } from '../types/minitax';

const require = createRequire(import.meta.url);
const ROOT_DIR = process.cwd();
const maintenance = require(path.join(ROOT_DIR, 'electron', 'maintenanceEngine.cjs'));
const mainBackend = require(path.join(ROOT_DIR, 'electron', 'main.cjs'));
const updater = require(path.join(ROOT_DIR, 'electron', 'updater.cjs'));

function makeTestDoc(overrides: Partial<FinancialDocument> = {}): FinancialDocument {
  const id = overrides.id || 'doc-1';
  return {
    id,
    documentType: 'TR',
    documentNumber: 'TR-2569-000001',
    status: 'ISSUED',
    transactionId: `tx-${id}`,
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-12-22',
    salesDate: '2026-12-22',
    taxDate: '2026-12-22',
    taxPeriod: '2026-12',
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    sellerSnapshot: {
      shopName: 'ร้านทดสอบมือถือ V2',
      legalName: 'ร้านทดสอบมือถือ V2',
      address: 'กรุงเทพมหานคร',
      taxId: '0105560000001',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '0812345678',
      email: 'shop@example.com',
    },
    buyerSnapshot: {
      customerId: 'cust-1',
      customerType: 'INDIVIDUAL',
      name: 'สมชาย ใจดี',
      taxId: '1100100000001',
      address: 'กรุงเทพฯ',
      branchType: 'HEAD_OFFICE',
      phone: '0890001111',
    },
    items: [
      {
        id: `item-${id}`,
        category: 'โทรศัพท์มือถือ',
        description: 'iPhone 16 Pro 256GB',
        quantity: 1,
        unitPriceSatang: 3990000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        devices: [
          {
            id: `dev-${id}`,
            brand: 'Apple',
            model: 'iPhone 16 Pro',
            ram: '8GB',
            storageCapacity: '256GB',
            color: 'Black Titanium',
            imei1: '351234567890001',
          },
        ],
        grossBeforeDiscountSatang: 3990000,
        lineTotalAfterItemDiscountSatang: 3990000,
        allocatedDocDiscountSatang: 0,
        netLineAmountSatang: 3990000,
        taxBaseSatang: 3728972,
        vatAmountSatang: 261028,
        lineGrandTotalSatang: 3990000,
      },
    ],
    subtotalSatang: 3990000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 3728972,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 3728972,
    totalBeforeVatSatang: 3728972,
    vatAmountSatang: 261028,
    grandTotalSatang: 3990000,
    thaiAmountInWords: 'สามหมื่นเก้าพันเก้าร้อยบาทถ้วน',
    paymentMethod: 'เงินสด',
    paidAmountSatang: 3990000,
    outstandingSatang: 0,
    templateVersion: '2.0.0',
    createdAt: '2026-12-22T09:00:00Z',
    updatedAt: '2026-12-22T09:00:00Z',
    ...overrides,
  };
}

test('1. V2.0 version is strictly decoupled from DB Schema v4', () => {
  assert.equal(MINITAX_APP_VERSION, '2.0.0');
  assert.equal(MINITAX_SCHEMA_VERSION, 4);
  assert.equal(maintenance.MINITAX_APP_VERSION, '2.0.0');
  assert.equal(maintenance.MINITAX_SCHEMA_VERSION, 4);
});

test('2. Smart Filter date presets, facet filters, and active filter chips work accurately', () => {
  const ref = '2026-12-22';
  assert.deepEqual(resolveDatePresetRange('TODAY', ref), {
    startDate: '2026-12-22',
    endDate: '2026-12-22',
    label: 'วันนี้',
  });
  assert.deepEqual(resolveDatePresetRange('YESTERDAY', ref), {
    startDate: '2026-12-21',
    endDate: '2026-12-21',
    label: 'เมื่อวาน',
  });
  assert.deepEqual(resolveDatePresetRange('THIS_MONTH', ref), {
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    label: 'เดือนนี้',
  });
  assert.deepEqual(resolveDatePresetRange('LAST_MONTH', ref), {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    label: 'เดือนก่อน',
  });

  const appleDoc = makeTestDoc({ id: 'a1', issueDate: '2026-12-22', paymentMethod: 'โอนเงิน' });
  const samsungDoc = makeTestDoc({
    id: 's1',
    documentNumber: 'TR-2569-000002',
    issueDate: '2026-11-15',
    paymentMethod: 'เงินสด',
    buyerSnapshot: { ...appleDoc.buyerSnapshot, name: 'สมหญิง มือถือ' },
    items: [
      {
        ...appleDoc.items[0],
        description: 'Samsung Galaxy S25 Ultra',
        devices: [
          {
            id: 'dev-s1',
            brand: 'Samsung',
            model: 'Galaxy S25 Ultra',
            ram: '12GB',
            storageCapacity: '512GB',
            color: 'Silver',
            imei1: '869999000111222',
          },
        ],
      },
    ],
    grandTotalSatang: 4590000,
    isDeleted: true,
    deletedReason: 'ซ่อนชั่วคราว',
  });

  const all = [appleDoc, samsungDoc];
  assert.equal(filterDocumentsSmart(all, { brand: 'Apple' }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { brand: 'Samsung', ram: '12GB', storage: '512GB' }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { imeiOrSerial: '869999' }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { deletedMode: 'VISIBLE_ONLY' }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { deletedMode: 'DELETED_ONLY' }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { minAmountBaht: 42000 }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { paymentMethods: ['โอนเงิน'] }, ref).length, 1);
  assert.equal(filterDocumentsSmart(all, { datePreset: 'LAST_MONTH' }, ref).length, 1);

  const chips = buildActiveFilterChips({ brand: 'Apple', ram: '8GB', deletedMode: 'DELETED_ONLY' });
  assert.equal(chips.length, 3);
});

test('3. Top products, brands, and customers match aggregateSalesAndVatMetrics without double-counting', () => {
  const issuedPrimary = makeTestDoc({ id: 'p1', transactionId: 'tx-1', grandTotalSatang: 2000000, vatAmountSatang: 130841, totalBeforeVatSatang: 1869159 });
  issuedPrimary.items[0].lineGrandTotalSatang = 2000000;

  const followUpReceipt = makeTestDoc({
    id: 'r1',
    documentType: 'REC',
    documentNumber: 'REC-2569-000001',
    transactionId: 'tx-1',
    countsAsPrimarySale: false,
    recognizesOutputVat: false,
    grandTotalSatang: 2000000,
    vatAmountSatang: 130841,
  });

  const softDeletedIssued = makeTestDoc({
    id: 'sd1',
    documentNumber: 'TR-2569-000003',
    transactionId: 'tx-2',
    isDeleted: true,
    deletedReason: 'ซ่อนจากการแสดงผลปกติ',
    grandTotalSatang: 1000000,
    vatAmountSatang: 65421,
    totalBeforeVatSatang: 934579,
  });
  softDeletedIssued.items[0].lineGrandTotalSatang = 1000000;

  const cancelled = makeTestDoc({ id: 'c1', status: 'CANCELLED', grandTotalSatang: 5000000 });
  const replaced = makeTestDoc({ id: 'rp1', status: 'REPLACED', grandTotalSatang: 5000000 });
  const draft = makeTestDoc({ id: 'd1', status: 'DRAFT', grandTotalSatang: 5000000 });

  const docs = [issuedPrimary, followUpReceipt, softDeletedIssued, cancelled, replaced, draft];
  const sales = aggregateSalesAndVatMetrics(docs);
  const topBrands = aggregateTopBrands(docs, 10);
  const topProds = aggregateTopProducts(docs, 10);
  const topCusts = aggregateTopCustomers(docs, 10);

  // Soft-deleted ISSUED MUST be included; REPLACED, CANCELLED, DRAFT, and follow-up REC MUST NOT double count
  assert.equal(sales.grossSalesSatang, 3000000);
  assert.equal(topBrands[0]?.brand, 'Apple');
  assert.equal(topBrands[0]?.totalSatang, 3000000);
  assert.equal(topProds[0]?.totalSatang, 3000000);
  assert.equal(topCusts[0]?.totalSatang, 3000000);
});

test('4. Sorting and pagination return deterministic slices', () => {
  const docs = Array.from({ length: 27 }, (_, i) =>
    makeTestDoc({
      id: `doc-${i + 1}`,
      documentNumber: `TR-2569-${String(i + 1).padStart(6, '0')}`,
      grandTotalSatang: (i + 1) * 100000,
    })
  );
  const sortedDesc = sortDocuments(docs, 'grandTotalSatang', 'desc');
  assert.equal(sortedDesc[0].grandTotalSatang, 2700000);
  const page3 = paginateItems(sortedDesc, 3, 10);
  assert.equal(page3.totalPages, 3);
  assert.equal(page3.items.length, 7);
  assert.equal(page3.startIndex, 20);
  assert.equal(page3.endIndex, 27);
});

test('5. Release Gate — V1.1 to V2.0 Existing Installation Upgrade preserves UUID, data, sequences, VAT, PDFs, and settings', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-v2-upgrade-gate-'));
  let db: any = null;
  try {
    const dirs = maintenance.ensurePortableLayout(tempRoot);
    // Simulate V1.1 portable config.json
    fs.writeFileSync(
      dirs.configFile,
      JSON.stringify({ appName: 'MiniTax Lite', version: '1.1.0', schemaVersion: 4 }, null, 2),
      'utf8'
    );

    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });

    // Force historical V1.1 metadata version (same schema v4) and capture UUID
    db.prepare("UPDATE app_metadata SET application_version = '1.1.0'").run();
    const initialUuid = db.prepare('SELECT database_uuid FROM app_metadata LIMIT 1').get().database_uuid;

    // Seed completed shop settings (must never re-trigger First-Run Setup)
    mainBackend.saveSettingsToDb(db, dirs, {
      shopName: 'ร้านมือถือต้นแบบ V1.1',
      legalName: 'ร้านมือถือต้นแบบ V1.1 จำกัด',
      taxId: '0105561234567',
      firstTimeSetupCompleted: true,
      defaultVatRate: 7,
      defaultPricingMode: 'INCLUSIVE',
      isVatRegistered: true,
      prefixes: { TR: 'TR', TAX: 'TAX', STAX: 'STAX', REC: 'REC', CN: 'CN', DN: 'DN' },
      numberingMode: 'YEARLY',
      digitLength: 6,
      numberingScope: '',
    });

    // Seed customer + multi-year documents (ISSUED, CANCELLED, SOFT DELETED, DRAFT)
    mainBackend.saveCustomerToDb(db, {
      id: 'cust-legacy-1',
      customerType: 'INDIVIDUAL',
      name: 'ลูกค้าเดิม ตั้งแต่ปี 2568',
      phone: '0811112222',
      branchType: 'HEAD_OFFICE',
    });

    const basePayload = {
      documentType: 'TR',
      transactionId: 'tx-v11-1',
      countsAsPrimarySale: true,
      recognizesOutputVat: true,
      issueDate: '2025-12-10',
      salesDate: '2025-12-10',
      taxDate: '2025-12-10',
      taxPeriod: '2025-12',
      pricingMode: 'INCLUSIVE',
      vatRate: 7,
      buyerSnapshot: { customerId: 'cust-legacy-1', customerType: 'INDIVIDUAL', name: 'ลูกค้าเดิม ตั้งแต่ปี 2568', phone: '0811112222', branchType: 'HEAD_OFFICE' },
      contractNumber: '000789',
      items: [
        {
          id: 'it-1',
          category: 'โทรศัพท์มือถือ',
          description: 'Samsung Galaxy S24',
          quantity: 1,
          unitPriceSatang: 2890000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [{ id: 'dv-1', brand: 'Samsung', model: 'S24', ram: '8GB', storageCapacity: '256GB', imei1: '350000000000111' }],
          grossBeforeDiscountSatang: 2890000,
          lineTotalAfterItemDiscountSatang: 2890000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 2890000,
          taxBaseSatang: 2700935,
          vatAmountSatang: 189065,
          lineGrandTotalSatang: 2890000,
        },
      ],
      subtotalSatang: 2890000,
      totalBeforeVatSatang: 2700935,
      vatAmountSatang: 189065,
      grandTotalSatang: 2890000,
      thaiAmountInWords: 'สองหมื่นแปดพันเก้าร้อยบาทถ้วน',
      paymentMethod: 'เงินสด',
      paidAmountSatang: 2890000,
      outstandingSatang: 0,
    };

    const docIssued = mainBackend.issueDocumentTransactional(db, basePayload, 'ISSUED');
    const docCancelled = mainBackend.issueDocumentTransactional(
      db,
      { ...basePayload, idempotencyKey: 'k-cancel', transactionId: 'tx-v11-2', issueDate: '2026-01-15', taxPeriod: '2026-01' },
      'ISSUED'
    );
    mainBackend.cancelDocumentTransactional(db, docCancelled.id, 'ออกผิดชื่อลูกค้า');

    const docHidden = mainBackend.issueDocumentTransactional(
      db,
      { ...basePayload, idempotencyKey: 'k-hide', transactionId: 'tx-v11-3', issueDate: '2026-02-20', taxPeriod: '2026-02' },
      'ISSUED'
    );
    mainBackend.softDeleteDocumentTransactional(db, docHidden.id, 'ซ่อนเอกสารทดสอบ');

    mainBackend.saveDraftDocumentToDb(db, {
      ...basePayload,
      id: 'draft-v11-1',
      documentNumber: 'DRAFT-0001',
      status: 'DRAFT',
      transactionId: 'tx-draft-1',
      items: [{ ...basePayload.items[0], id: 'it-draft-1', devices: [{ ...basePayload.items[0].devices[0], id: 'dv-draft-1' }] }],
    });

    // Attach a real historical PDF file on disk
    const pdfRel = path.join('Documents', 'TR-2568-000001.pdf');
    fs.writeFileSync(path.join(tempRoot, pdfRel), Buffer.from('%PDF-1.4\n%%EOF\n'));
    db.prepare('UPDATE documents SET archived_pdf_path = ? WHERE id = ?').run(pdfRel, docIssued.id);

    // Pre-upgrade identity + snapshot verification
    const identity = maintenance.verifyExistingInstallationIdentity(tempRoot, db);
    assert.equal(identity.ok, true);
    assert.equal(identity.databaseUuid, initialUuid);
    assert.equal(identity.applicationVersion, '1.1.0');

    const beforeSnap = maintenance.captureDatabaseUpgradeSnapshot(db, tempRoot);
    assert.equal(beforeSnap.documentCounts.issued, 2); // docIssued + soft-deleted docHidden
    assert.equal(beforeSnap.documentCounts.cancelled, 1);
    assert.equal(beforeSnap.documentCounts.hiddenDeleted, 1);
    assert.equal(beforeSnap.documentCounts.draft, 1);
    assert.equal(beforeSnap.historicalPdfCheck.present, 1);
    assert.equal(beforeSnap.settingsSnapshot.firstTimeSetupCompleted, true);

    // Close V1.1 DB and reopen with V2.0 initSqliteDatabase
    db.close();
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });

    const afterSnap = maintenance.captureDatabaseUpgradeSnapshot(db, tempRoot);
    assert.equal(afterSnap.applicationVersion, '2.0.0');
    assert.equal(afterSnap.schemaVersion, 4);

    const compareRes = maintenance.compareUpgradeSnapshots(beforeSnap, afterSnap);
    assert.equal(compareRes.ok, true, compareRes.mismatches.join('; '));

    // Verify document numbering continues cleanly without resetting
    const nextDoc = mainBackend.issueDocumentTransactional(
      db,
      { ...basePayload, idempotencyKey: 'k-post-v2', transactionId: 'tx-v20-next', issueDate: '2026-12-22', taxPeriod: '2026-12' },
      'ISSUED'
    );
    assert.equal(nextDoc.documentNumber, 'TR-2569-000003');

    // Negative check: compareUpgradeSnapshots MUST catch UUID drift, setup reset, sequence reset, or lost sales
    const tamperedSnap = {
      ...afterSnap,
      databaseUuid: 'uuid-corrupted',
      grossSalesSatang: afterSnap.grossSalesSatang - 100,
      settingsSnapshot: { ...afterSnap.settingsSnapshot, firstTimeSetupCompleted: false },
    };
    const tamperedRes = maintenance.compareUpgradeSnapshots(beforeSnap, tamperedSnap);
    assert.equal(tamperedRes.ok, false);
    assert.ok(tamperedRes.mismatches.length >= 3);
  } finally {
    try {
      if (db && typeof db.close === 'function') db.close();
    } catch {
      // ignore close error
    }
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('6. Release Gate — Update Package safety guards, Rollback protection & unsigned signing BLOCKED check', () => {
  // Clean update package passes
  const cleanRes = maintenance.validateUpdatePackageContents([
    'update-manifest.json',
    'manifest.sig',
    'Application/MiniTax.exe',
    'resources/app.asar',
    'System/updater.cjs',
    'System/maintenanceEngine.cjs',
    'System/schema.sql',
  ]);
  assert.equal(cleanRes.valid, true);

  // Forbidden paths MUST fail
  const dirtyRes = maintenance.validateUpdatePackageContents([
    'Application/MiniTax.exe',
    'Data/minitax.db',
    'config.json',
    'Documents/old.pdf',
    'Tools/Install_MiniTax.bat',
    '../evil.exe',
  ]);
  assert.equal(dirtyRes.valid, false);
  assert.ok(dirtyRes.errors.length >= 5);

  // Rollback compatibility with incompatible schema or post-update transactions
  const incompatible = maintenance.checkRollbackCompatibility({
    previousVersion: '1.0.0',
    previousSchemaVersion: 2,
    currentSchemaVersion: 4,
    hasTransactionsAfterUpdate: false,
  });
  assert.equal(incompatible.compatible, false);
  assert.equal(incompatible.allowAutoDbRestore, false);

  const withNewTx = maintenance.checkRollbackCompatibility({
    previousVersion: '1.1.0',
    previousSchemaVersion: 4,
    currentSchemaVersion: 4,
    hasTransactionsAfterUpdate: true,
  });
  assert.equal(withNewTx.compatible, true);
  assert.equal(withNewTx.allowAutoDbRestore, false);
  assert.ok(withNewTx.messageTh.includes('ห้ามกู้คืนฐานข้อมูลเก่า'));

  // Unsigned production updater CLI must refuse real updates cleanly (exit code 3)
  assert.equal(maintenance.isProductionSigningConfigured(), false);
  const exitCode = updater.runUpdaterCli(['--mode', 'update', '--root', os.tmpdir()]);
  assert.equal(exitCode, 3);
});

test('7. Report Page Optimization — no chart on Reports page, charts kept on Dashboard, smart filter & card/popup/footer consistency', () => {
  const reportsSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'ReportsAndTaxView.tsx'),
    'utf8'
  );
  const dashboardSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'src', 'components', 'DashboardView.tsx'),
    'utf8'
  );

  // Reports page must not include redundant chart components or recharts imports
  assert.equal(reportsSrc.includes('InteractiveChart'), false);
  assert.equal(reportsSrc.includes("from 'recharts'"), false);
  assert.equal(reportsSrc.includes('กราฟสรุปยอดขายและภาษีขาย'), false);

  // Sales table must appear directly after the 4 summary cards and include tfoot totals
  const cardIdx = reportsSrc.indexOf('InteractiveStatCard');
  const tableIdx = reportsSrc.indexOf('<DataTable>');
  const tfootIdx = reportsSrc.indexOf('<tfoot>');
  assert.ok(cardIdx > 0 && tableIdx > cardIdx, 'DataTable must follow summary cards');
  assert.ok(tfootIdx > tableIdx, 'Sales table must include tfoot summary row');
  assert.ok(reportsSrc.includes('ยอดรวมตามตัวกรอง'), 'Footer totals label must exist');

  // Dashboard must still keep all interactive charts
  assert.ok(dashboardSrc.includes('InteractiveChart'));
  assert.ok(dashboardSrc.includes('BarChart'));
  assert.ok(dashboardSrc.includes('PieChart'));

  // Smart filter coverage: doc number, contract number, IMEI, serial, brand, model, customer, price range
  const docs: FinancialDocument[] = [
    makeTestDoc({
      id: 'rpt-1',
      documentNumber: 'TR-2569-000101',
      contractNumber: 'CT-00991',
      buyerSnapshot: { customerType: 'INDIVIDUAL', name: 'คุณสมชาย สายมือถือ', branchType: 'HEAD_OFFICE' },
      totalBeforeVatSatang: 3000000,
      vatAmountSatang: 210000,
      grandTotalSatang: 3210000,
      items: [
        {
          id: 'ri-1',
          category: 'โทรศัพท์มือถือ',
          description: 'iPhone 16 Pro',
          quantity: 1,
          unitPriceSatang: 3210000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [
            {
              id: 'rd-1',
              brand: 'Apple',
              model: 'iPhone 16 Pro',
              imei1: '359999000111222',
              serialNumber: 'SN-APPLE-009',
            },
          ],
          grossBeforeDiscountSatang: 3210000,
          lineTotalAfterItemDiscountSatang: 3210000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 3210000,
          taxBaseSatang: 3000000,
          vatAmountSatang: 210000,
          lineGrandTotalSatang: 3210000,
        },
      ],
    }),
    makeTestDoc({
      id: 'rpt-2-hidden',
      documentNumber: 'TR-2569-000102',
      isDeleted: true,
      buyerSnapshot: { customerType: 'INDIVIDUAL', name: 'คุณสมหญิง ซ่อนเอกสาร', branchType: 'HEAD_OFFICE' },
      totalBeforeVatSatang: 1000000,
      vatAmountSatang: 70000,
      grandTotalSatang: 1070000,
      items: [
        {
          id: 'ri-2',
          category: 'โทรศัพท์มือถือ',
          description: 'Samsung Galaxy A55',
          quantity: 1,
          unitPriceSatang: 1070000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [{ id: 'rd-2', brand: 'Samsung', model: 'Galaxy A55' }],
          grossBeforeDiscountSatang: 1070000,
          lineTotalAfterItemDiscountSatang: 1070000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 1070000,
          taxBaseSatang: 1000000,
          vatAmountSatang: 70000,
          lineGrandTotalSatang: 1070000,
        },
      ],
    }),
    makeTestDoc({
      id: 'rpt-3-cancel',
      documentNumber: 'TR-2569-000103',
      status: 'CANCELLED',
      totalBeforeVatSatang: 500000,
      vatAmountSatang: 35000,
      grandTotalSatang: 535000,
      items: [
        {
          id: 'ri-3',
          category: 'อุปกรณ์เสริม',
          description: 'หัวชาร์จ Samsung 25W',
          quantity: 1,
          unitPriceSatang: 535000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [],
          grossBeforeDiscountSatang: 535000,
          lineTotalAfterItemDiscountSatang: 535000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 535000,
          taxBaseSatang: 500000,
          vatAmountSatang: 35000,
          lineGrandTotalSatang: 535000,
        },
      ],
    }),
    makeTestDoc({
      id: 'rpt-4-cn',
      documentType: 'CN',
      documentNumber: 'CN-2569-000001',
      totalBeforeVatSatang: 200000,
      vatAmountSatang: 14000,
      grandTotalSatang: 214000,
      items: [
        {
          id: 'ri-4',
          category: 'โทรศัพท์มือถือ',
          description: 'ลดหนี้ OPPO Reno12',
          quantity: 1,
          unitPriceSatang: 214000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [{ id: 'rd-4', brand: 'OPPO', model: 'Reno12' }],
          grossBeforeDiscountSatang: 214000,
          lineTotalAfterItemDiscountSatang: 214000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 214000,
          taxBaseSatang: 200000,
          vatAmountSatang: 14000,
          lineGrandTotalSatang: 214000,
        },
      ],
    }),
    makeTestDoc({
      id: 'rpt-5-dn',
      documentType: 'DN',
      documentNumber: 'DN-2569-000001',
      totalBeforeVatSatang: 100000,
      vatAmountSatang: 7000,
      grandTotalSatang: 107000,
      items: [
        {
          id: 'ri-5',
          category: 'โทรศัพท์มือถือ',
          description: 'เพิ่มหนี้ vivo V40',
          quantity: 1,
          unitPriceSatang: 107000,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: 7,
          devices: [{ id: 'rd-5', brand: 'vivo', model: 'V40' }],
          grossBeforeDiscountSatang: 107000,
          lineTotalAfterItemDiscountSatang: 107000,
          allocatedDocDiscountSatang: 0,
          netLineAmountSatang: 107000,
          taxBaseSatang: 100000,
          vatAmountSatang: 7000,
          lineGrandTotalSatang: 107000,
        },
      ],
    }),
  ];

  // Search by contract, IMEI, Serial, doc number
  assert.equal(filterDocumentsSmart(docs, { searchText: 'CT-00991' }).length, 1);
  assert.equal(filterDocumentsSmart(docs, { searchText: '359999000111222' }).length, 1);
  assert.equal(filterDocumentsSmart(docs, { searchText: 'SN-APPLE-009' }).length, 1);
  assert.equal(filterDocumentsSmart(docs, { searchText: 'TR-2569-000101' }).length, 1);
  assert.equal(filterDocumentsSmart(docs, { brand: 'Apple', model: '16 Pro' }).length, 1);
  assert.equal(filterDocumentsSmart(docs, { minAmountBaht: 30000, maxAmountBaht: 35000 }).length, 1);

  // Consistency across cards (aggregateSalesAndVatMetrics), modal (summarizeDocumentSet), and table footer
  const cardMetrics = aggregateSalesAndVatMetrics(docs);
  const modalSummary = summarizeDocumentSet(docs);
  assert.equal(cardMetrics.salesExclVatSatang, modalSummary.salesExclVatSatang);
  assert.equal(cardMetrics.outputVatSatang, modalSummary.outputVatSatang);
  assert.equal(cardMetrics.grossSalesSatang, modalSummary.grossSalesSatang);
  // 3,000,000 + 1,000,000 (hidden ISSUED kept) - 200,000 (CN) + 100,000 (DN) = 3,900,000; cancelled excluded
  assert.equal(cardMetrics.salesExclVatSatang, 3900000);
  assert.equal(cardMetrics.outputVatSatang, 273000);
  assert.equal(cardMetrics.grossSalesSatang, 4173000);
  // Hiding filter changes visible table slice only; unfiltered report retains soft-deleted ISSUED impact
  const hiddenOnly = filterDocumentsSmart(docs, { deletedMode: 'DELETED_ONLY' });
  assert.equal(hiddenOnly.length, 1);
  assert.equal(hiddenOnly[0].id, 'rpt-2-hidden');
});
