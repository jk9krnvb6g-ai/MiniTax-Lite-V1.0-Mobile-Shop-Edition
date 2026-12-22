import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  INITIAL_BRAND_SEEDS,
  INITIAL_RAM_SEEDS,
  INITIAL_STORAGE_SEEDS,
  filterAndRankSuggestions,
  findDuplicateCustomers,
  formatRamAndStorage,
} from './masterData';
import { formatDeviceDetailLines } from './printLayout';
import type { Customer, FinancialDocument, MasterSuggestion } from '../types/minitax';

const require = createRequire(import.meta.url);
const mainBackend = require('../../electron/main.cjs');
const maintenanceEngine = require('../../electron/maintenanceEngine.cjs');

function setupMemoryLocalStorage() {
  const backing: Record<string, string> = {};
  const mock = {
    getItem: (k: string) => (Object.prototype.hasOwnProperty.call(backing, k) ? backing[k] : null),
    setItem: (k: string, v: string) => {
      backing[k] = String(v);
    },
    removeItem: (k: string) => {
      delete backing[k];
    },
    clear: () => {
      for (const k of Object.keys(backing)) delete backing[k];
    },
    key: (i: number) => Object.keys(backing)[i] ?? null,
    get length() {
      return Object.keys(backing).length;
    },
  };
  const proxy = new Proxy(mock, {
    ownKeys: () => Reflect.ownKeys(backing),
    getOwnPropertyDescriptor: (_target, prop) => {
      if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(backing, prop)) {
        return { enumerable: true, configurable: true, value: backing[prop] };
      }
      return undefined;
    },
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: proxy,
    configurable: true,
    writable: true,
  });
  return backing;
}

function makeTempPortable() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-hf06-'));
  const dirs = maintenanceEngine.ensurePortableLayout(root);
  return { root, dirs };
}

function makeIssuedPayload(overrides: Partial<FinancialDocument> = {}) {
  return {
    idempotencyKey: `hf06-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    documentType: 'TAX' as const,
    transactionId: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-12-22',
    salesDate: '2026-12-22',
    taxDate: '2026-12-22',
    taxPeriod: '2026-12',
    pricingMode: 'INCLUSIVE' as const,
    vatRate: 7,
    sellerSnapshot: {
      shopName: 'ร้านทดสอบมือถือ',
      legalName: 'ร้านทดสอบมือถือ',
      address: '123 กทม.',
      taxId: '0105560000001',
      branchType: 'HEAD_OFFICE' as const,
      branchCode: '00000',
      phone: '02-123-4567',
      email: '',
    },
    buyerSnapshot: {
      customerId: 'cust-1',
      customerType: 'ORGANIZATION' as const,
      name: 'บริษัท ก ข จำกัด',
      companyName: 'บริษัท ก ข จำกัด',
      taxId: '0105559999991',
      address: '99 ถ.สุขุมวิท',
      branchType: 'HEAD_OFFICE' as const,
      branchCode: '00000',
      phone: '081-234-5678',
    },
    items: [
      {
        id: `it-${Date.now()}`,
        category: 'โทรศัพท์มือถือ' as const,
        description: 'Samsung Galaxy S25 Ultra',
        unit: 'เครื่อง',
        quantity: 1,
        unitPriceSatang: 4590000,
        discountSatang: 0,
        taxTreatment: 'STANDARD' as const,
        vatRate: 7,
        grossBeforeDiscountSatang: 4590000,
        lineTotalAfterItemDiscountSatang: 4590000,
        allocatedDocDiscountSatang: 0,
        netLineAmountSatang: 4590000,
        taxBaseSatang: 4289720,
        vatAmountSatang: 300280,
        lineGrandTotalSatang: 4590000,
        devices: [
          {
            id: `dev-${Date.now()}`,
            brand: 'Samsung',
            model: 'Galaxy S25 Ultra',
            ram: '12GB',
            storageCapacity: '512GB',
            color: 'Titanium Gray',
            warrantyPeriod: 'ประกันศูนย์ 1 ปี',
            imei1: '356938035643809',
            imei2: '356938035643810',
            serialNumber: 'SN-SECRET-99999',
          },
        ],
      },
    ],
    subtotalSatang: 4590000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 4289720,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 4289720,
    totalBeforeVatSatang: 4289720,
    vatAmountSatang: 300280,
    grandTotalSatang: 4590000,
    thaiAmountInWords: 'สี่หมื่นห้าพันเก้าร้อยบาทถ้วน',
    paymentMethod: 'เงินสด' as const,
    paidAmountSatang: 4590000,
    outstandingSatang: 0,
    templateVersion: '1.1.0',
    ...overrides,
  };
}

test('HOTFIX #06: Initial seeds exact counts and RAM/Storage invoice formatting', () => {
  assert.equal(INITIAL_BRAND_SEEDS.length, 20);
  assert.ok(INITIAL_BRAND_SEEDS.includes('Apple'));
  assert.ok(INITIAL_BRAND_SEEDS.includes('Samsung'));
  assert.ok(INITIAL_BRAND_SEEDS.includes('Nothing'));

  assert.equal(INITIAL_RAM_SEEDS.length, 9);
  assert.deepEqual([...INITIAL_RAM_SEEDS], ['2GB', '3GB', '4GB', '6GB', '8GB', '12GB', '16GB', '24GB', '32GB']);

  assert.equal(INITIAL_STORAGE_SEEDS.length, 7);
  assert.deepEqual([...INITIAL_STORAGE_SEEDS], ['32GB', '64GB', '128GB', '256GB', '512GB', '1TB', '2TB']);

  assert.equal(formatRamAndStorage('8GB', '256GB'), '8/256GB');
  assert.equal(formatRamAndStorage('12GB', '512GB'), '12/512GB');
  assert.equal(formatRamAndStorage('12GB', '1TB'), '12GB/1TB');
  assert.equal(formatRamAndStorage('', '256GB'), '256GB');
  assert.equal(formatRamAndStorage(undefined, '1TB'), '1TB');
  assert.equal(formatRamAndStorage('8GB', ''), 'RAM 8GB');
  assert.equal(formatRamAndStorage('', ''), '');
  assert.equal(formatRamAndStorage(null, undefined), '');

  const lines = formatDeviceDetailLines({
    id: 'd1',
    brand: 'Samsung',
    model: 'S25 Ultra',
    ram: '12GB',
    storageCapacity: '512GB',
    color: 'Black',
    warrantyPeriod: 'ประกันศูนย์ 1 ปี',
    imei1: '111111111111111',
    imei2: '222222222222222',
    serialNumber: 'SN-1234',
  });
  assert.equal(lines[0], 'Samsung S25 Ultra 12/512GB Black (ประกันศูนย์ 1 ปี)');
  assert.equal(lines[1], 'IMEI: 111111111111111');
  assert.equal(lines[2], 'IMEI2: 222222222222222');
  assert.equal(lines[3], 'S/N: SN-1234');
  assert.ok(!lines.join(' ').includes('undefined'));
  assert.ok(!lines.join(' ').includes('null'));
});

test('HOTFIX #06: Customer duplicate detection handles hyphens, branches, and missing Tax ID', () => {
  const existing: Customer[] = [
    {
      id: 'c1',
      customerType: 'ORGANIZATION',
      name: 'บริษัท ตัวอย่าง จำกัด',
      companyName: 'บริษัท ตัวอย่าง จำกัด',
      taxId: '0105559999991',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      address: 'กทม.',
      phone: '081-234-5678',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c2',
      customerType: 'INDIVIDUAL',
      name: 'สมชาย ใจดี',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '089-111-2222',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];

  // Hyphenated Tax ID + same head office -> DUPLICATE
  const dup1 = findDuplicateCustomers(existing, {
    taxId: '0-1055-59999-99-1',
    branchType: 'HEAD_OFFICE',
    branchCode: '00000',
  });
  assert.equal(dup1.length, 1);
  assert.equal(dup1[0].id, 'c1');

  // Same Tax ID + DIFFERENT branch -> NOT duplicate
  const diffBranch = findDuplicateCustomers(existing, {
    taxId: '0105559999991',
    branchType: 'BRANCH',
    branchCode: '00001',
  });
  assert.equal(diffBranch.length, 0);

  // No Tax ID + same name & phone -> DUPLICATE
  const noTaxDup = findDuplicateCustomers(existing, {
    name: 'สมชาย ใจดี',
    phone: '0891112222',
  });
  assert.equal(noTaxDup.length, 1);
  assert.equal(noTaxDup[0].id, 'c2');
});

test('HOTFIX #06: Autocomplete prefix-first case-insensitive matching & brand-scoped models', () => {
  const now = '2026-12-22T00:00:00Z';
  const suggestions: MasterSuggestion[] = [
    { id: '1', category: 'BRAND', value: 'Samsung', normalizedValue: 'samsung', usageCount: 2, isSeed: true, createdAt: now, updatedAt: now },
    { id: '2', category: 'BRAND', value: 'Sony', normalizedValue: 'sony', usageCount: 1, isSeed: true, createdAt: now, updatedAt: now },
    { id: '3', category: 'BRAND', value: 'Sharp', normalizedValue: 'sharp', usageCount: 0, isSeed: true, createdAt: now, updatedAt: now },
    { id: '4', category: 'BRAND', value: 'ASUS', normalizedValue: 'asus', usageCount: 5, isSeed: true, createdAt: now, updatedAt: now },
    { id: '5', category: 'MODEL', value: 'Galaxy S25', normalizedValue: 'galaxy s25', parentBrand: 'Samsung', normalizedParentBrand: 'samsung', usageCount: 3, isSeed: false, createdAt: now, updatedAt: now },
    { id: '6', category: 'MODEL', value: 'iPhone 16 Pro', normalizedValue: 'iphone 16 pro', parentBrand: 'Apple', normalizedParentBrand: 'apple', usageCount: 4, isSeed: false, createdAt: now, updatedAt: now },
  ];

  // 's' -> prefix matches Samsung, Sony, Sharp FIRST before ASUS (contains 's')
  const resS = filterAndRankSuggestions(suggestions, 'BRAND', 's');
  assert.deepEqual(
    resS.map((x) => x.value),
    ['Samsung', 'Sony', 'Sharp', 'ASUS']
  );

  // 'Sa' -> Samsung
  const resSa = filterAndRankSuggestions(suggestions, 'BRAND', 'Sa');
  assert.equal(resSa[0].value, 'Samsung');

  // Model scoped to Samsung
  const samsungModels = filterAndRankSuggestions(suggestions, 'MODEL', '', { parentBrand: 'Samsung' });
  assert.deepEqual(
    samsungModels.map((x) => x.value),
    ['Galaxy S25']
  );
});

test('HOTFIX #06 SQLite: v2 -> v3 migration backup, idempotency, seed-once, hard delete, merge, smart learning, draft delete', () => {
  const { root, dirs } = makeTempPortable();
  let db: ReturnType<typeof mainBackend.initSqliteDatabase> | null = null;
  try {
    const BetterSqlite3 = require('better-sqlite3');
    // 1. Seed a legacy v2 SQLite database with existing customer, doc, sequence, UUID
    const v2Db = new BetterSqlite3(dirs.dbFile);
    v2Db.exec(`
      CREATE TABLE app_metadata (database_uuid TEXT PRIMARY KEY, schema_version INTEGER NOT NULL, application_version TEXT NOT NULL, creation_date TEXT NOT NULL, migration_metadata TEXT);
      CREATE TABLE schema_migrations (migration_id TEXT PRIMARY KEY, source_schema_version INTEGER NOT NULL, target_schema_version INTEGER NOT NULL, executed_at TEXT NOT NULL, migration_result TEXT NOT NULL);
      CREATE TABLE settings (id INTEGER PRIMARY KEY, shop_json TEXT NOT NULL, vat_json TEXT NOT NULL, numbering_json TEXT NOT NULL, printing_json TEXT NOT NULL, preferences_json TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE customers (id TEXT PRIMARY KEY, customer_type TEXT NOT NULL, name TEXT NOT NULL, company_name TEXT, tax_id TEXT, address TEXT, branch_type TEXT NOT NULL, branch_code TEXT NOT NULL, phone TEXT, email TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE sales_transactions (id TEXT PRIMARY KEY, sales_date TEXT NOT NULL, primary_document_id TEXT, sale_total_satang INTEGER NOT NULL, paid_total_satang INTEGER NOT NULL, sale_status TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE documents (id TEXT PRIMARY KEY, idempotency_key TEXT, document_type TEXT NOT NULL, document_number TEXT NOT NULL UNIQUE, status TEXT NOT NULL, transaction_id TEXT NOT NULL, counts_as_primary_sale INTEGER NOT NULL, recognizes_output_vat INTEGER NOT NULL, issue_date TEXT NOT NULL, sales_date TEXT NOT NULL, tax_date TEXT NOT NULL, tax_period TEXT NOT NULL, pricing_mode TEXT NOT NULL, vat_rate REAL NOT NULL, seller_snapshot_json TEXT NOT NULL, buyer_snapshot_json TEXT NOT NULL, contract_number TEXT, subtotal_satang INTEGER NOT NULL, item_discount_total_satang INTEGER NOT NULL, document_discount_satang INTEGER NOT NULL, total_discount_satang INTEGER NOT NULL, standard_tax_base_satang INTEGER NOT NULL, zero_rated_base_satang INTEGER NOT NULL, exempt_base_satang INTEGER NOT NULL, taxable_amount_satang INTEGER NOT NULL, total_before_vat_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, grand_total_satang INTEGER NOT NULL, thai_amount_in_words TEXT NOT NULL, payment_method TEXT NOT NULL, paid_amount_satang INTEGER NOT NULL, outstanding_satang INTEGER NOT NULL, reference_document_id TEXT, reference_document_number TEXT, reference_document_date TEXT, adjustment_reason TEXT, original_amount_satang INTEGER, corrected_amount_satang INTEGER, difference_amount_satang INTEGER, cancelled_at TEXT, cancellation_reason TEXT, replaced_by_document_id TEXT, replaced_by_document_number TEXT, notes TEXT, template_version TEXT NOT NULL, archived_pdf_path TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE document_items (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, line_number INTEGER NOT NULL, product_code TEXT, category TEXT NOT NULL, description TEXT NOT NULL, unit TEXT, quantity REAL NOT NULL, unit_price_satang INTEGER NOT NULL, discount_satang INTEGER NOT NULL, tax_treatment TEXT NOT NULL, vat_rate REAL NOT NULL, tax_base_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, line_grand_total_satang INTEGER NOT NULL);
      CREATE TABLE device_identifiers (id TEXT PRIMARY KEY, document_item_id TEXT NOT NULL, imei_1 TEXT, imei_2 TEXT, serial_number TEXT, brand TEXT, model TEXT, storage_capacity TEXT, ram TEXT, color TEXT, condition TEXT, warranty_period TEXT, warranty_expire_date TEXT, notes TEXT);
      CREATE TABLE purchase_vat (id TEXT PRIMARY KEY, invoice_date TEXT NOT NULL, receive_date TEXT NOT NULL, tax_period TEXT NOT NULL, invoice_number TEXT NOT NULL, supplier_name TEXT NOT NULL, supplier_tax_id TEXT NOT NULL, branch_type TEXT NOT NULL, branch_code TEXT NOT NULL, taxable_amount_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, total_amount_satang INTEGER NOT NULL, deductibility_status TEXT NOT NULL, deductible_vat_satang INTEGER NOT NULL, non_deductible_vat_satang INTEGER NOT NULL, adjustment_reference TEXT, notes TEXT, created_at TEXT NOT NULL);
      CREATE TABLE sequences (id TEXT PRIMARY KEY, document_type TEXT NOT NULL, period_key TEXT NOT NULL, prefix TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', current_sequence INTEGER NOT NULL, updated_at TEXT NOT NULL, UNIQUE(document_type, period_key, scope));
      CREATE TABLE audit_logs (id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, timestamp TEXT NOT NULL, operator_info TEXT, details TEXT NOT NULL);
      INSERT INTO app_metadata VALUES ('v2-prod-uuid-001', 2, '1.1.0', '2026-06-01T00:00:00Z', '{}');
    `);
    v2Db.close();

    // 2. Open with v4 backend -> mandatory backup + migrate v2 -> v4 + one-time seed
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });
    assert.equal(maintenanceEngine.MINITAX_SCHEMA_VERSION, 4);
    const meta = db.prepare('SELECT database_uuid, schema_version FROM app_metadata LIMIT 1').get();
    assert.equal(meta.database_uuid, 'v2-prod-uuid-001');
    assert.equal(Number(meta.schema_version), 4);

    const backups = fs.readdirSync(dirs.backup);
    assert.ok(backups.some((f) => f.includes('PreMigration_v2_to_v4')));

    const brands = mainBackend.readMasterSuggestionsFromDb(db, 'BRAND');
    const rams = mainBackend.readMasterSuggestionsFromDb(db, 'RAM');
    const storages = mainBackend.readMasterSuggestionsFromDb(db, 'STORAGE');
    assert.equal(brands.length, 20);
    assert.equal(rams.length, 9);
    assert.equal(storages.length, 7);

    // 3. Hard-delete seed brand 'Nothing' -> reopen DB -> must NOT reappear!
    const nothing = brands.find((b: MasterSuggestion) => b.value === 'Nothing');
    assert.ok(nothing);
    const delSeedRes = mainBackend.deleteMasterSuggestionFromDb(db, nothing.id);
    assert.equal(delSeedRes.ok, true);
    db.close();

    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });
    const brandsAfterRestart = mainBackend.readMasterSuggestionsFromDb(db, 'BRAND');
    assert.equal(brandsAfterRestart.length, 19);
    assert.ok(!brandsAfterRestart.some((b: MasterSuggestion) => b.value === 'Nothing'));

    // 4. Suggestion add, rename duplicate detection, and merge
    const addRes = mainBackend.saveMasterSuggestionToDb(db, { category: 'COLOR', value: 'Desert Titanium' });
    assert.equal(addRes.ok, true);
    const addRes2 = mainBackend.saveMasterSuggestionToDb(db, { category: 'COLOR', value: 'Black Titanium' });
    assert.equal(addRes2.ok, true);
    const dupRename = mainBackend.renameMasterSuggestionInDb(db, addRes2.suggestion.id, 'desert titanium');
    assert.equal(dupRename.ok, false);
    assert.equal(dupRename.messageTh, 'พบข้อมูลซ้ำ');
    assert.equal(dupRename.duplicateWith.id, addRes.suggestion.id);
    const mergeRes = mainBackend.mergeMasterSuggestionsInDb(db, addRes2.suggestion.id, addRes.suggestion.id);
    assert.equal(mergeRes.ok, true);
    assert.equal(mergeRes.messageTh, 'รวมข้อมูลสำเร็จ');
    assert.equal(mainBackend.readMasterSuggestionsFromDb(db, 'COLOR').length, 1);

    // 5. Customer create, issued document preserves snapshot after hard-delete customer, smart learning on ISSUED only
    const cust = mainBackend.saveCustomerToDb(db, {
      id: 'cust-1',
      customerType: 'ORGANIZATION',
      name: 'บริษัท ก ข จำกัด',
      companyName: 'บริษัท ก ข จำกัด',
      taxId: '0105559999991',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '081-234-5678',
    });
    assert.equal(cust.id, 'cust-1');

    // Save DRAFT -> MUST NOT trigger smart learning
    const draft = mainBackend.saveDraftDocumentToDb(db, {
      ...makeIssuedPayload(),
      id: 'draft-1',
      documentNumber: 'DRAFT-000001',
      items: [
        {
          ...makeIssuedPayload().items[0],
          description: 'Draft Only Product Should Not Learn',
          devices: [{ id: 'dev-d', brand: 'GhostBrand', model: 'GhostModel' }],
        },
      ],
    });
    assert.equal(draft.status, 'DRAFT');
    assert.ok(
      !mainBackend.readMasterSuggestionsFromDb(db, 'BRAND').some((b: MasterSuggestion) => b.value === 'GhostBrand')
    );

    // Issue official document -> triggers smart learning (EXCLUDING IMEI1/IMEI2/SN)
    const issued = mainBackend.issueDocumentTransactional(db, makeIssuedPayload(), 'ISSUED');
    assert.equal(issued.status, 'ISSUED');
    const learnedModels = mainBackend.readMasterSuggestionsFromDb(db, 'MODEL');
    assert.ok(learnedModels.some((m: MasterSuggestion) => m.value === 'Galaxy S25 Ultra' && m.parentBrand === 'Samsung'));
    const allSuggestions = mainBackend.readMasterSuggestionsFromDb(db);
    assert.ok(!allSuggestions.some((s: MasterSuggestion) => String(s.value).includes('356938035643809')));
    assert.ok(!allSuggestions.some((s: MasterSuggestion) => String(s.value).includes('SN-SECRET-99999')));

    // Hard-delete customer -> ISSUED document & snapshot MUST stay intact!
    const delCust = mainBackend.deleteCustomerFromDb(db, 'cust-1');
    assert.equal(delCust.ok, true);
    assert.equal(mainBackend.readCustomersFromDb(db).length, 0);
    const docsAfterDelCust = mainBackend.readDocumentsFromDb(db);
    const persistedIssued = docsAfterDelCust.find((d: FinancialDocument) => d.id === issued.id);
    assert.ok(persistedIssued);
    assert.equal(persistedIssued.buyerSnapshot.name, 'บริษัท ก ข จำกัด');

    // Hard-delete DRAFT works; deleting ISSUED strictly throws!
    const delDraft = mainBackend.deleteDraftDocumentFromDb(db, 'draft-1');
    assert.equal(delDraft.ok, true);
    assert.throws(() => mainBackend.deleteDraftDocumentFromDb(db, issued.id));

    // Customer merge preserves issued snapshots
    const cA = mainBackend.saveCustomerToDb(db, {
      customerType: 'INDIVIDUAL',
      name: 'Primary User',
      phone: '081-000-0001',
    });
    const cB = mainBackend.saveCustomerToDb(db, {
      customerType: 'INDIVIDUAL',
      name: 'Duplicate User',
      phone: '081-000-0001',
    });
    const mRes = mainBackend.mergeCustomersInDb(db, cA.id, [cB.id]);
    assert.equal(mRes.ok, true);
    assert.equal(mainBackend.readCustomersFromDb(db).length, 1);
    assert.equal(mainBackend.readCustomersFromDb(db)[0].id, cA.id);
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('HOTFIX #06 DEV Preview (browserRepository): seeds, hard delete, smart learning, backup/restore roundtrip', async () => {
  setupMemoryLocalStorage();
  const { repository } = await import('../repositories/browserRepository');
  repository.clearAllData();

  const brands = repository.getMasterSuggestions('BRAND');
  assert.equal(brands.length, 20);
  const nokia = brands.find((b) => b.value === 'Nokia')!;
  repository.deleteMasterSuggestion(nokia.id);
  assert.equal(repository.getMasterSuggestions('BRAND').length, 19);
  assert.ok(!repository.getMasterSuggestions('BRAND').some((b) => b.value === 'Nokia'));

  // Backup & Restore roundtrip preserves deleted seed state (no resurrection!)
  const backupJson = repository.exportFullJsonState();
  repository.clearAllData();
  assert.equal(repository.getMasterSuggestions('BRAND').length, 20);
  repository.importFullJsonState(backupJson, 'CURRENT');
  assert.equal(repository.getMasterSuggestions('BRAND').length, 19);
  assert.ok(!repository.getMasterSuggestions('BRAND').some((b) => b.value === 'Nokia'));

  // Smart learning on ISSUED only, never IMEI/SN
  const issued = repository.issueDocument(makeIssuedPayload());
  assert.ok(repository.getMasterSuggestions('MODEL').some((m) => m.value === 'Galaxy S25 Ultra'));
  assert.ok(!repository.getMasterSuggestions().some((s) => s.value.includes('SN-SECRET-99999')));
  assert.throws(() => repository.deleteDraftDocument(issued.id));
});
