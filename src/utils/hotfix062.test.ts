import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import {
  CANCEL_REASON_PRESETS,
  buildDocumentSnapshotDiff,
  canCancelDocument,
  canEditDocument,
  computeDocumentStatusCounts,
  evaluateBulkDocumentAction,
  getDocumentAuditTimeline,
  matchesDocumentHistoryFilter,
} from './documentAudit';
import { aggregateSalesAndVatMetrics } from './finance';
import type { AuditLogRecord, FinancialDocument } from '../types/minitax';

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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'minitax-hf062-'));
  const dirs = maintenanceEngine.ensurePortableLayout(root);
  return { root, dirs };
}

function makeDocPayload(overrides: Record<string, unknown> = {}) {
  return {
    documentType: 'TAX',
    issueDate: '2026-12-15',
    salesDate: '2026-12-15',
    taxDate: '2026-12-15',
    taxPeriod: '2026-12',
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    sellerSnapshot: {
      shopName: 'ร้านทดสอบ มือถือ',
      taxId: '0105555555555',
      address: '99 ถ.สุขุมวิท กทม.',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    buyerSnapshot: {
      customerType: 'ORGANIZATION',
      name: 'บริษัท ตัวอย่าง จำกัด',
      taxId: '0105599999999',
      address: '10 ถ.สีลม กทม.',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '081-111-2222',
    },
    items: [
      {
        id: 'item-1',
        lineNumber: 1,
        category: 'SMARTPHONE',
        description: 'iPhone 16 Pro 256GB',
        unit: 'เครื่อง',
        quantity: 1,
        unitPriceSatang: 3990000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        taxBaseSatang: 3728972,
        vatAmountSatang: 261028,
        lineGrandTotalSatang: 3990000,
        devices: [
          {
            id: 'dev-1',
            brand: 'Apple',
            model: 'iPhone 16 Pro',
            storageCapacity: '256GB',
            imei1: '356938035643801',
          },
        ],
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
    paymentMethod: 'TRANSFER',
    paidAmountSatang: 3990000,
    outstandingSatang: 0,
    templateVersion: '1.1',
    notes: 'หมายเหตุเดิม',
    ...overrides,
  };
}

test('HOTFIX #06.2 Helpers: status filtering, counts, edit/cancel rules, bulk eligibility, and diff', () => {
  const docs: FinancialDocument[] = [
    { ...makeDocPayload(), id: 'd1', documentNumber: 'TAX-001', status: 'ISSUED', isDeleted: false } as unknown as FinancialDocument,
    { ...makeDocPayload(), id: 'd2', documentNumber: 'TAX-002', status: 'ISSUED', isDeleted: true, deletedReason: 'ซ่อนชั่วคราว' } as unknown as FinancialDocument,
    { ...makeDocPayload(), id: 'd3', documentNumber: 'TAX-003', status: 'CANCELLED', isDeleted: false } as unknown as FinancialDocument,
    { ...makeDocPayload(), id: 'd4', documentNumber: 'TAX-004', status: 'CANCELLED', isDeleted: true, deletedReason: 'ซ่อนเอกสารยกเลิก' } as unknown as FinancialDocument,
    { ...makeDocPayload(), id: 'd5', documentNumber: 'DRAFT-001', status: 'DRAFT', isDeleted: false } as unknown as FinancialDocument,
    { ...makeDocPayload(), id: 'd6', documentNumber: 'STAX-001', status: 'REPLACED', isDeleted: false } as unknown as FinancialDocument,
  ];

  // Counts keep deleted documents out of normal/cancelled/draft/replaced tabs
  const counts = computeDocumentStatusCounts(docs);
  assert.deepEqual(counts, {
    ISSUED: 1,
    CANCELLED: 1,
    DELETED: 2,
    DRAFT: 1,
    REPLACED: 1,
    ALL: 6,
  });

  // Tab filters
  assert.deepEqual(docs.filter((d) => matchesDocumentHistoryFilter(d, 'ISSUED')).map((d) => d.id), ['d1']);
  assert.deepEqual(docs.filter((d) => matchesDocumentHistoryFilter(d, 'CANCELLED')).map((d) => d.id), ['d3']);
  assert.deepEqual(docs.filter((d) => matchesDocumentHistoryFilter(d, 'DELETED')).map((d) => d.id), ['d2', 'd4']);
  assert.deepEqual(docs.filter((d) => matchesDocumentHistoryFilter(d, 'ALL')).map((d) => d.id), ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']);

  // Edit & Cancel rules
  assert.deepEqual(canEditDocument(docs[4]), { allowed: true, mode: 'DRAFT' });
  assert.deepEqual(canEditDocument(docs[0]), { allowed: true, mode: 'CORRECTION' });
  assert.equal(canEditDocument(docs[1]).allowed, false);
  assert.equal(canEditDocument(docs[2]).allowed, false);
  assert.equal(canEditDocument(docs[5]).allowed, false);

  assert.equal(canCancelDocument(docs[0]).allowed, true);
  assert.equal(canCancelDocument(docs[4]).allowed, false); // DRAFT
  assert.equal(canCancelDocument(docs[2]).allowed, false); // CANCELLED
  assert.equal(canCancelDocument(docs[5]).allowed, false); // REPLACED

  // Bulk eligibility reports
  const bulkCancelReport = evaluateBulkDocumentAction(docs, 'CANCEL');
  assert.equal(bulkCancelReport.totalCount, 6);
  assert.deepEqual(bulkCancelReport.eligibleIds, ['d1', 'd2']);
  assert.equal(bulkCancelReport.ineligible.length, 4);

  const bulkDeleteReport = evaluateBulkDocumentAction(docs, 'SOFT_DELETE');
  assert.deepEqual(bulkDeleteReport.eligibleIds, ['d1', 'd3', 'd5', 'd6']);
  assert.equal(bulkDeleteReport.ineligible.length, 2);

  const bulkRestoreReport = evaluateBulkDocumentAction(docs, 'RESTORE');
  assert.deepEqual(bulkRestoreReport.eligibleIds, ['d2', 'd4']);
  assert.equal(bulkRestoreReport.ineligible.length, 4);

  // Preset reasons include required Thai items
  assert.ok(CANCEL_REASON_PRESETS.includes('กรอกข้อมูลผิด'));
  assert.ok(CANCEL_REASON_PRESETS.includes('ออกเอกสารซ้ำ'));
  assert.ok(CANCEL_REASON_PRESETS.includes('ลูกค้ายกเลิกรายการ'));
  assert.ok(CANCEL_REASON_PRESETS.includes('ออกเอกสารทดแทน'));
  assert.ok(CANCEL_REASON_PRESETS.includes('อื่น ๆ'));

  // Snapshot diff
  const after = {
    ...makeDocPayload({ notes: 'หมายเหตุใหม่' }),
    buyerSnapshot: { ...makeDocPayload().buyerSnapshot, name: 'บริษัท แก้ไข จำกัด' },
  };
  const diffs = buildDocumentSnapshotDiff(docs[0], after as unknown as FinancialDocument);
  assert.ok(diffs.some((d) => d.key === 'buyerName' && d.after === 'บริษัท แก้ไข จำกัด'));
  assert.ok(diffs.some((d) => d.key === 'notes' && d.after === 'หมายเหตุใหม่'));
});

test('HOTFIX #06.2 SQLite: v3 -> v4 migration backup, draft edit, issued correction, cancel, soft delete, restore, bulk, audit persistence, report integrity', () => {
  const { root, dirs } = makeTempPortable();
  let db: any = null;
  try {
    const BetterSqlite3 = require('better-sqlite3');
    // 1. Seed a legacy v3 DB without soft-delete or structured audit columns
    const v3Db = new BetterSqlite3(dirs.dbFile);
    v3Db.exec(`
      CREATE TABLE app_metadata (database_uuid TEXT PRIMARY KEY, schema_version INTEGER NOT NULL, application_version TEXT NOT NULL, creation_date TEXT NOT NULL, migration_metadata TEXT);
      CREATE TABLE schema_migrations (migration_id TEXT PRIMARY KEY, source_schema_version INTEGER NOT NULL, target_schema_version INTEGER NOT NULL, executed_at TEXT NOT NULL, migration_result TEXT NOT NULL);
      CREATE TABLE settings (id INTEGER PRIMARY KEY, shop_json TEXT NOT NULL, vat_json TEXT NOT NULL, numbering_json TEXT NOT NULL, printing_json TEXT NOT NULL, preferences_json TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE customers (id TEXT PRIMARY KEY, customer_type TEXT NOT NULL, name TEXT NOT NULL, company_name TEXT, tax_id TEXT, address TEXT, branch_type TEXT NOT NULL, branch_code TEXT NOT NULL, phone TEXT, email TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE master_suggestions (id TEXT PRIMARY KEY, category TEXT NOT NULL, value TEXT NOT NULL, normalized_value TEXT NOT NULL, parent_brand TEXT NOT NULL DEFAULT '', normalized_parent_brand TEXT NOT NULL DEFAULT '', default_category TEXT, default_unit_price_satang INTEGER, usage_count INTEGER NOT NULL DEFAULT 0, last_used_at TEXT, is_seed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(category, normalized_parent_brand, normalized_value));
      CREATE TABLE sales_transactions (id TEXT PRIMARY KEY, sales_date TEXT NOT NULL, primary_document_id TEXT, sale_total_satang INTEGER NOT NULL, paid_total_satang INTEGER NOT NULL, sale_status TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE documents (id TEXT PRIMARY KEY, idempotency_key TEXT, document_type TEXT NOT NULL, document_number TEXT NOT NULL UNIQUE, status TEXT NOT NULL, transaction_id TEXT NOT NULL, counts_as_primary_sale INTEGER NOT NULL, recognizes_output_vat INTEGER NOT NULL, issue_date TEXT NOT NULL, sales_date TEXT NOT NULL, tax_date TEXT NOT NULL, tax_period TEXT NOT NULL, pricing_mode TEXT NOT NULL, vat_rate REAL NOT NULL, seller_snapshot_json TEXT NOT NULL, buyer_snapshot_json TEXT NOT NULL, contract_number TEXT, subtotal_satang INTEGER NOT NULL, item_discount_total_satang INTEGER NOT NULL, document_discount_satang INTEGER NOT NULL, total_discount_satang INTEGER NOT NULL, standard_tax_base_satang INTEGER NOT NULL, zero_rated_base_satang INTEGER NOT NULL, exempt_base_satang INTEGER NOT NULL, taxable_amount_satang INTEGER NOT NULL, total_before_vat_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, grand_total_satang INTEGER NOT NULL, thai_amount_in_words TEXT NOT NULL, payment_method TEXT NOT NULL, paid_amount_satang INTEGER NOT NULL, outstanding_satang INTEGER NOT NULL, reference_document_id TEXT, reference_document_number TEXT, reference_document_date TEXT, adjustment_reason TEXT, original_amount_satang INTEGER, corrected_amount_satang INTEGER, difference_amount_satang INTEGER, cancelled_at TEXT, cancellation_reason TEXT, replaced_by_document_id TEXT, replaced_by_document_number TEXT, notes TEXT, template_version TEXT NOT NULL, archived_pdf_path TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE document_items (id TEXT PRIMARY KEY, document_id TEXT NOT NULL, line_number INTEGER NOT NULL, product_code TEXT, category TEXT NOT NULL, description TEXT NOT NULL, unit TEXT, quantity REAL NOT NULL, unit_price_satang INTEGER NOT NULL, discount_satang INTEGER NOT NULL, tax_treatment TEXT NOT NULL, vat_rate REAL NOT NULL, tax_base_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, line_grand_total_satang INTEGER NOT NULL);
      CREATE TABLE device_identifiers (id TEXT PRIMARY KEY, document_item_id TEXT NOT NULL, imei_1 TEXT, imei_2 TEXT, serial_number TEXT, brand TEXT, model TEXT, storage_capacity TEXT, ram TEXT, color TEXT, condition TEXT, warranty_period TEXT, warranty_expire_date TEXT, notes TEXT);
      CREATE TABLE purchase_vat (id TEXT PRIMARY KEY, invoice_date TEXT NOT NULL, receive_date TEXT NOT NULL, tax_period TEXT NOT NULL, invoice_number TEXT NOT NULL, supplier_name TEXT NOT NULL, supplier_tax_id TEXT NOT NULL, branch_type TEXT NOT NULL, branch_code TEXT NOT NULL, taxable_amount_satang INTEGER NOT NULL, vat_amount_satang INTEGER NOT NULL, total_amount_satang INTEGER NOT NULL, deductibility_status TEXT NOT NULL, deductible_vat_satang INTEGER NOT NULL, non_deductible_vat_satang INTEGER NOT NULL, adjustment_reference TEXT, notes TEXT, created_at TEXT NOT NULL);
      CREATE TABLE sequences (id TEXT PRIMARY KEY, document_type TEXT NOT NULL, period_key TEXT NOT NULL, prefix TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', current_sequence INTEGER NOT NULL, updated_at TEXT NOT NULL, UNIQUE(document_type, period_key, scope));
      CREATE TABLE audit_logs (id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, timestamp TEXT NOT NULL, operator_info TEXT, details TEXT NOT NULL);
      INSERT INTO app_metadata VALUES ('v3-prod-uuid-062', 3, '1.1.0', '2026-10-01T00:00:00Z', '{}');
      INSERT INTO audit_logs VALUES ('legacy-log-1', 'ISSUE_DOCUMENT', 'DOCUMENT', 'legacy-doc-1', '2026-10-02T10:00:00Z', 'LOCAL', 'Legacy audit entry');
    `);
    v3Db.close();

    // 2. Migrate v3 -> v4 with mandatory pre-migration backup
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });
    assert.equal(maintenanceEngine.MINITAX_SCHEMA_VERSION, 4);
    const meta = db.prepare('SELECT database_uuid, schema_version FROM app_metadata LIMIT 1').get();
    assert.equal(meta.database_uuid, 'v3-prod-uuid-062');
    assert.equal(Number(meta.schema_version), 4);
    const backups = fs.readdirSync(dirs.backup);
    assert.ok(backups.some((f) => f.includes('PreMigration_v3_to_v4')));

    // Legacy audit log preserved
    const initialLogs: AuditLogRecord[] = mainBackend.readAuditLogsFromDb(db);
    assert.ok(initialLogs.some((l) => l.id === 'legacy-log-1' && l.details === 'Legacy audit entry'));

    // Reopen idempotency
    db.close();
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });
    assert.equal(Number(db.prepare('SELECT schema_version FROM app_metadata LIMIT 1').get().schema_version), 4);

    // 3. Draft direct editing preserves id & DRAFT-... and logs CREATE -> EDIT
    const draft1 = mainBackend.saveDraftDocumentToDb(db, {
      ...makeDocPayload(),
      id: 'draft-edit-1',
      documentNumber: 'DRAFT-000101',
    });
    assert.equal(draft1.id, 'draft-edit-1');
    assert.equal(draft1.documentNumber, 'DRAFT-000101');
    const draft1Updated = mainBackend.saveDraftDocumentToDb(
      db,
      {
        ...makeDocPayload({ notes: 'แก้ไขข้อความหมายเหตุ' }),
        id: 'draft-edit-1',
        documentNumber: 'DRAFT-000101',
        buyerSnapshot: { ...makeDocPayload().buyerSnapshot, name: 'บริษัท ดราฟต์ใหม่ จำกัด' },
      },
      { editReason: 'ลูกค้าขอเปลี่ยนชื่อบริษัท' }
    );
    assert.equal(draft1Updated.id, 'draft-edit-1');
    assert.equal(draft1Updated.documentNumber, 'DRAFT-000101');
    assert.equal(draft1Updated.buyerSnapshot.name, 'บริษัท ดราฟต์ใหม่ จำกัด');

    // 4. Issue official document -> reject direct overwrite via saveDraftDocumentToDb
    const issued1 = mainBackend.issueDocumentTransactional(db, makeDocPayload({ idempotencyKey: 'k-issued-1' }), 'ISSUED');
    assert.equal(issued1.status, 'ISSUED');
    assert.equal(Boolean(issued1.isDeleted), false);
    assert.throws(() =>
      mainBackend.saveDraftDocumentToDb(db, { ...makeDocPayload(), id: issued1.id, documentNumber: issued1.documentNumber })
    );

    // 5. Issued correction -> issue replacement doc, mark original REPLACED & preserve original snapshot
    const replacement = mainBackend.issueDocumentTransactional(
      db,
      makeDocPayload({
        idempotencyKey: 'k-replace-1',
        buyerSnapshot: { ...makeDocPayload().buyerSnapshot, name: 'บริษัท ถูกต้อง จำกัด' },
      }),
      'ISSUED',
      null,
      { replaceOriginalDocumentId: issued1.id, replacementReason: 'ออกฉบับใหม่แก้ไขชื่อผู้ซื้อ' }
    );
    const issued1AfterReplace = mainBackend.readSingleDocumentFromDb(db, issued1.id);
    assert.equal(issued1AfterReplace.status, 'REPLACED');
    assert.equal(issued1AfterReplace.buyerSnapshot.name, 'บริษัท ตัวอย่าง จำกัด'); // Original snapshot untouched!
    assert.equal(issued1AfterReplace.replacedByDocumentId, replacement.id);

    // 6. Financial report integrity: REPLACED not double-counted, DRAFT excluded
    const issued2 = mainBackend.issueDocumentTransactional(db, makeDocPayload({ idempotencyKey: 'k-issued-2' }), 'ISSUED');
    const cn1 = mainBackend.issueDocumentTransactional(
      db,
      makeDocPayload({
        idempotencyKey: 'k-cn-1',
        documentType: 'CN',
        subtotalSatang: 1000000,
        standardTaxBaseSatang: 934579,
        taxableAmountSatang: 934579,
        totalBeforeVatSatang: 934579,
        vatAmountSatang: 65421,
        grandTotalSatang: 1000000,
        referenceDocumentId: issued2.id,
        referenceDocumentNumber: issued2.documentNumber,
        adjustmentReason: 'ลดราคาตามข้อตกลง',
      }),
      'ISSUED'
    );
    const metricsBeforeSoftDelete = aggregateSalesAndVatMetrics(mainBackend.readDocumentsFromDb(db));
    assert.equal(
      metricsBeforeSoftDelete.grossSalesSatang,
      replacement.grandTotalSatang + issued2.grandTotalSatang - cn1.grandTotalSatang
    );

    // 7. Cancel validation & execution (never reuse number, preserve snapshot)
    assert.throws(() => mainBackend.cancelDocumentTransactional(db, draft1.id, 'กรอกข้อมูลผิด'));
    assert.throws(() => mainBackend.cancelDocumentTransactional(db, issued1.id, 'กรอกข้อมูลผิด')); // REPLACED
    const cancelledDoc = mainBackend.cancelDocumentTransactional(db, issued2.id, 'ลูกค้ายกเลิกรายการ', 'เปลี่ยนรุ่น');
    assert.equal(cancelledDoc.status, 'CANCELLED');
    assert.equal(cancelledDoc.documentNumber, issued2.documentNumber);
    assert.equal(cancelledDoc.cancelledBy, 'DESKTOP');
    assert.ok(String(cancelledDoc.cancellationReason).includes('ลูกค้ายกเลิกรายการ'));
    assert.throws(() => mainBackend.cancelDocumentTransactional(db, issued2.id, 'ออกเอกสารซ้ำ')); // Already CANCELLED

    // Verify sequence not reused
    const issued3 = mainBackend.issueDocumentTransactional(db, makeDocPayload({ idempotencyKey: 'k-issued-3' }), 'ISSUED');
    assert.notEqual(issued3.documentNumber, issued2.documentNumber);

    // 8. Soft delete & Restore BOTH ISSUED and CANCELLED docs — NEVER SQL DELETE!
    const countBefore = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
    const deletedIssued = mainBackend.softDeleteDocumentTransactional(db, replacement.id, 'ซ่อนเอกสารชั่วคราว');
    assert.equal(deletedIssued.isDeleted, true);
    assert.equal(deletedIssued.status, 'ISSUED');
    assert.equal(deletedIssued.deletedReason, 'ซ่อนเอกสารชั่วคราว');

    const deletedCancelled = mainBackend.softDeleteDocumentTransactional(db, issued2.id, 'ซ่อนเอกสารยกเลิก');
    assert.equal(deletedCancelled.isDeleted, true);
    assert.equal(deletedCancelled.status, 'CANCELLED');

    const countAfter = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
    assert.equal(countAfter, countBefore, 'Soft delete must NEVER remove rows from SQLite');

    // Financial report integrity: soft-deleted ISSUED MUST still count in sales & VAT!
    const metricsWhileSoftDeleted = aggregateSalesAndVatMetrics(mainBackend.readDocumentsFromDb(db));
    assert.equal(
      metricsWhileSoftDeleted.outputVatSatang,
      replacement.vatAmountSatang + issued3.vatAmountSatang - cn1.vatAmountSatang
    );

    // Restore preserves exact original tax status and does NOT duplicate VAT/sales
    const restoredIssued = mainBackend.restoreDocumentTransactional(db, replacement.id, 'นำกลับมาแสดง');
    assert.equal(restoredIssued.isDeleted, false);
    assert.equal(restoredIssued.status, 'ISSUED');

    const restoredCancelled = mainBackend.restoreDocumentTransactional(db, issued2.id, 'นำกลับมาตรวจสอบ');
    assert.equal(restoredCancelled.isDeleted, false);
    assert.equal(restoredCancelled.status, 'CANCELLED'); // MUST stay CANCELLED!

    const metricsAfterRestore = aggregateSalesAndVatMetrics(mainBackend.readDocumentsFromDb(db));
    assert.equal(metricsAfterRestore.outputVatSatang, metricsWhileSoftDeleted.outputVatSatang);
    assert.equal(metricsAfterRestore.grossSalesSatang, metricsWhileSoftDeleted.grossSalesSatang);

    // 9. Bulk operations with mixed eligible/ineligible
    const bulkDel = mainBackend.bulkSoftDeleteDocumentsTransactional(db, [replacement.id, issued2.id], 'ลบกลุ่มเพื่อเก็บถาวร');
    assert.deepEqual(bulkDel.succeededIds, [replacement.id, issued2.id]);
    const bulkDelAgain = mainBackend.bulkSoftDeleteDocumentsTransactional(db, [replacement.id, issued3.id], 'ลบรอบสอง');
    assert.deepEqual(bulkDelAgain.succeededIds, [issued3.id]);
    assert.equal(bulkDelAgain.ineligible.length, 1);

    const bulkRes = mainBackend.bulkRestoreDocumentsTransactional(db, [replacement.id, issued1.id], 'กู้คืนกลุ่ม');
    assert.deepEqual(bulkRes.succeededIds, [replacement.id]);
    assert.equal(bulkRes.ineligible.length, 1);

    const bulkCan = mainBackend.bulkCancelDocumentsTransactional(db, [draft1.id, issued1.id, issued3.id], 'ออกเอกสารซ้ำ');
    assert.deepEqual(bulkCan.succeededIds, [issued3.id]);
    assert.equal(bulkCan.ineligible.length, 2);

    // 10. PRINT & EXPORT_PDF structured audit events + timeline persistence across DB restart
    mainBackend.recordDocumentAuditEventInDb(db, {
      documentId: replacement.id,
      documentNumber: replacement.documentNumber,
      action: 'PRINT',
      details: 'พิมพ์ใบกำกับภาษี',
      newValues: { layout: 'A4_1' },
    });
    mainBackend.recordDocumentAuditEventInDb(db, {
      documentId: replacement.id,
      documentNumber: replacement.documentNumber,
      action: 'EXPORT_PDF',
      details: 'ส่งออก PDF',
    });

    db.close();
    db = mainBackend.initSqliteDatabase(dirs, { silentDialog: true });

    const persistedLogs: AuditLogRecord[] = mainBackend.readAuditLogsFromDb(db);
    const timeline = getDocumentAuditTimeline(persistedLogs, replacement);
    const actions = timeline.map((t) => t.action);
    assert.ok(actions.includes('ISSUE'));
    assert.ok(actions.includes('SOFT_DELETE'));
    assert.ok(actions.includes('RESTORE'));
    assert.ok(actions.includes('PRINT'));
    assert.ok(actions.includes('EXPORT_PDF'));

    const draftTimeline = getDocumentAuditTimeline(persistedLogs, draft1);
    assert.ok(draftTimeline.some((t) => t.action === 'CREATE'));
    assert.ok(draftTimeline.some((t) => t.action === 'EDIT' && t.reason === 'ลูกค้าขอเปลี่ยนชื่อบริษัท'));

    const origTimeline = getDocumentAuditTimeline(persistedLogs, issued1);
    assert.ok(origTimeline.some((t) => t.action === 'REPLACE' && t.relatedDocumentId === replacement.id));

    // 11. Master data hard delete from HOTFIX #06 remains intact & never cascades to documents
    const cust = mainBackend.saveCustomerToDb(db, {
      customerType: 'INDIVIDUAL',
      name: 'ลูกค้าทดสอบลบถาวร',
      phone: '089-999-9999',
    });
    const delCust = mainBackend.deleteCustomerFromDb(db, cust.id);
    assert.equal(delCust.ok, true);
    assert.equal(mainBackend.readSingleDocumentFromDb(db, replacement.id).buyerSnapshot.name, 'บริษัท ถูกต้อง จำกัด');
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('HOTFIX #06.2 DEV Preview (browserRepository): soft delete, restore, bulk, audit logs, and backup/restore roundtrip', async () => {
  setupMemoryLocalStorage();
  const { repository } = await import('../repositories/browserRepository');
  repository.clearAllData();

  const d1 = repository.issueDocument(makeDocPayload({ idempotencyKey: 'br-1' }) as any);
  const d2 = repository.issueDocument(makeDocPayload({ idempotencyKey: 'br-2' }) as any);

  // Cancel d2 then soft delete both
  const c2 = repository.cancelDocument(d2.id, 'ออกเอกสารซ้ำ', 'ซ้ำกับใบแรก');
  assert.equal(c2.status, 'CANCELLED');

  const del1 = repository.softDeleteDocument(d1.id, 'ซ่อนชั่วคราว');
  assert.equal(del1.isDeleted, true);
  assert.equal(del1.status, 'ISSUED');

  const del2 = repository.softDeleteDocument(d2.id, 'ซ่อนใบยกเลิก');
  assert.equal(del2.isDeleted, true);
  assert.equal(del2.status, 'CANCELLED');

  repository.recordDocumentAuditEvent({
    documentId: d1.id,
    documentNumber: d1.documentNumber,
    action: 'EXPORT_PDF',
    details: 'ส่งออก PDF ในโหมด DEV',
  });

  // Backup & Restore roundtrip preserves soft delete metadata & audit logs
  const backupJson = repository.exportFullJsonState();
  repository.clearAllData();
  assert.equal(repository.getDocuments().length, 0);
  repository.importFullJsonState(backupJson, 'CURRENT');

  const restoredDocs = repository.getDocuments();
  assert.equal(restoredDocs.length, 2);
  const foundD1 = restoredDocs.find((x) => x.id === d1.id)!;
  const foundD2 = restoredDocs.find((x) => x.id === d2.id)!;
  assert.equal(foundD1.isDeleted, true);
  assert.equal(foundD1.deletedReason, 'ซ่อนชั่วคราว');
  assert.equal(foundD2.isDeleted, true);
  assert.equal(foundD2.status, 'CANCELLED');

  const logs = repository.getAuditLogs();
  assert.ok(logs.some((l) => l.documentId === d1.id && l.action === 'EXPORT_PDF'));
  assert.ok(logs.some((l) => l.documentId === d2.id && l.action === 'CANCEL'));

  // Restore preserves CANCELLED status
  const r2 = repository.restoreDocument(d2.id, 'นำกลับมาตรวจสอบ');
  assert.equal(r2.isDeleted, false);
  assert.equal(r2.status, 'CANCELLED');

  // Backward compatibility: older JSON backup without isDeleted / auditLogs
  const legacyParsed = JSON.parse(backupJson);
  delete legacyParsed.auditLogs;
  legacyParsed.documents = legacyParsed.documents.map((doc: any) => {
    const copy = { ...doc };
    delete copy.isDeleted;
    delete copy.deletedAt;
    delete copy.deletedBy;
    delete copy.deletedReason;
    delete copy.cancelledBy;
    return copy;
  });
  repository.clearAllData();
  repository.importFullJsonState(JSON.stringify(legacyParsed), 'CURRENT');
  const legacyDocs = repository.getDocuments();
  assert.equal(legacyDocs.length, 2);
  assert.equal(Boolean(legacyDocs[0].isDeleted), false);
});
