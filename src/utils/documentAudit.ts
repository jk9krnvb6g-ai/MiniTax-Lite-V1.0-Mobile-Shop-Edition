import {
  AuditLogRecord,
  BulkActionEligibilityReport,
  BulkDocumentOperation,
  DocumentAuditAction,
  DocumentHistoryFilter,
  FinancialDocument,
} from '../types/minitax';

export const CANCEL_REASON_PRESETS = [
  'กรอกข้อมูลผิด',
  'ออกเอกสารซ้ำ',
  'ลูกค้ายกเลิกรายการ',
  'ออกเอกสารทดแทน',
  'อื่น ๆ',
] as const;

export const DEFAULT_LOCAL_OPERATOR = 'ผู้ใช้งานภายในเครื่อง (DESKTOP)';

export const DOCUMENT_HISTORY_FILTER_LABELS: Array<{
  id: DocumentHistoryFilter;
  label: string;
}> = [
  { id: 'ISSUED', label: 'เอกสารปกติ' },
  { id: 'CANCELLED', label: 'เอกสารที่ยกเลิกแล้ว' },
  { id: 'DELETED', label: 'เอกสารที่ลบแล้ว' },
  { id: 'DRAFT', label: 'ฉบับร่าง' },
  { id: 'REPLACED', label: 'ออกใบเต็มแทนแล้ว' },
  { id: 'ALL', label: 'เอกสารทั้งหมด' },
];

export const AUDIT_ACTION_LABELS_TH: Record<string, string> = {
  CREATE: 'สร้างเอกสาร',
  SAVE_DRAFT: 'สร้าง/บันทึกฉบับร่าง',
  ISSUE: 'ออกเอกสารจริง',
  ISSUE_DOCUMENT: 'ออกเอกสารจริง',
  EDIT: 'แก้ไขเอกสาร',
  EDIT_DRAFT: 'แก้ไขฉบับร่าง',
  CANCEL: 'ยกเลิกเอกสาร',
  CANCEL_DOCUMENT: 'ยกเลิกเอกสาร',
  SOFT_DELETE: 'ลบเอกสาร (ซ่อนจากรายการปกติ)',
  RESTORE: 'กู้คืนเอกสาร',
  REPLACE: 'ออกเอกสารทดแทน',
  PRINT: 'พิมพ์เอกสาร',
  EXPORT_PDF: 'ส่งออก PDF',
  HARD_DELETE_DRAFT: 'ลบฉบับร่างถาวร (เวอร์ชันเดิม)',
};

export function normalizeDocumentAuditAction(action: string): DocumentAuditAction | string {
  const upper = String(action || '').toUpperCase();
  if (upper === 'SAVE_DRAFT') return 'CREATE';
  if (upper === 'ISSUE_DOCUMENT') return 'ISSUE';
  if (upper === 'CANCEL_DOCUMENT') return 'CANCEL';
  if (upper === 'EDIT_DRAFT') return 'EDIT';
  return upper;
}

export function getAuditActionLabelTh(action: string): string {
  const key = String(action || '').toUpperCase();
  return AUDIT_ACTION_LABELS_TH[key] || AUDIT_ACTION_LABELS_TH[normalizeDocumentAuditAction(key)] || action;
}

export function getDocumentStatusLabelTh(status: FinancialDocument['status']): string {
  if (status === 'DRAFT') return 'ฉบับร่าง';
  if (status === 'CANCELLED') return 'ยกเลิกแล้ว';
  if (status === 'REPLACED') return 'ออกใบเต็มแทนแล้ว';
  return 'ปกติ';
}

export function matchesDocumentHistoryFilter(
  doc: FinancialDocument,
  filter: DocumentHistoryFilter
): boolean {
  const isDeleted = Boolean(doc.isDeleted);
  if (filter === 'ALL') return true;
  if (filter === 'DELETED') return isDeleted;
  // Soft-deleted documents MUST NOT appear in normal/cancelled/draft/replaced tabs
  if (isDeleted) return false;
  return doc.status === filter;
}

export function computeDocumentStatusCounts(
  documents: FinancialDocument[]
): Record<DocumentHistoryFilter, number> {
  const counts: Record<DocumentHistoryFilter, number> = {
    ISSUED: 0,
    CANCELLED: 0,
    DELETED: 0,
    DRAFT: 0,
    REPLACED: 0,
    ALL: documents.length,
  };
  for (const doc of documents) {
    if (doc.isDeleted) {
      counts.DELETED += 1;
      continue;
    }
    if (doc.status === 'ISSUED') counts.ISSUED += 1;
    else if (doc.status === 'CANCELLED') counts.CANCELLED += 1;
    else if (doc.status === 'DRAFT') counts.DRAFT += 1;
    else if (doc.status === 'REPLACED') counts.REPLACED += 1;
  }
  return counts;
}

export function canCancelDocument(doc: FinancialDocument): {
  allowed: boolean;
  reasonTh?: string;
} {
  if (doc.status === 'DRAFT') {
    return { allowed: false, reasonTh: 'ฉบับร่างไม่สามารถยกเลิกทางภาษีได้ (กรุณาแก้ไขหรือลบฉบับร่าง)' };
  }
  if (doc.status === 'CANCELLED') {
    return { allowed: false, reasonTh: 'เอกสารถูกยกเลิกไปแล้ว' };
  }
  if (doc.status === 'REPLACED') {
    return {
      allowed: false,
      reasonTh: `เอกสารถูกออกใบทดแทนแล้ว${doc.replacedByDocumentNumber ? ` (${doc.replacedByDocumentNumber})` : ''}`,
    };
  }
  return { allowed: true };
}

export function canEditDocument(doc: FinancialDocument): {
  allowed: boolean;
  mode: 'DRAFT' | 'CORRECTION' | 'NONE';
  reasonTh?: string;
} {
  if (doc.isDeleted) {
    return { allowed: false, mode: 'NONE', reasonTh: 'กรุณากู้คืนเอกสารก่อนแก้ไข' };
  }
  if (doc.status === 'DRAFT') {
    return { allowed: true, mode: 'DRAFT' };
  }
  if (doc.status === 'ISSUED') {
    return { allowed: true, mode: 'CORRECTION' };
  }
  if (doc.status === 'CANCELLED') {
    return { allowed: false, mode: 'NONE', reasonTh: 'ไม่สามารถแก้ไขเอกสารที่ยกเลิกแล้ว' };
  }
  return { allowed: false, mode: 'NONE', reasonTh: 'ไม่สามารถแก้ไขเอกสารที่ถูกออกทดแทนแล้ว' };
}

export function evaluateBulkDocumentAction(
  docs: FinancialDocument[],
  operation: BulkDocumentOperation
): BulkActionEligibilityReport {
  const eligibleDocs: FinancialDocument[] = [];
  const ineligible: Array<{ id: string; documentNumber: string; reasonTh: string }> = [];

  for (const doc of docs) {
    if (operation === 'SOFT_DELETE') {
      if (doc.isDeleted) {
        ineligible.push({
          id: doc.id,
          documentNumber: doc.documentNumber,
          reasonTh: 'อยู่ในรายการเอกสารที่ลบแล้ว',
        });
      } else {
        eligibleDocs.push(doc);
      }
      continue;
    }

    if (operation === 'RESTORE') {
      if (!doc.isDeleted) {
        ineligible.push({
          id: doc.id,
          documentNumber: doc.documentNumber,
          reasonTh: 'เอกสารไม่ได้อยู่ในสถานะถูกลบ',
        });
      } else {
        eligibleDocs.push(doc);
      }
      continue;
    }

    // CANCEL
    const check = canCancelDocument(doc);
    if (!check.allowed) {
      ineligible.push({
        id: doc.id,
        documentNumber: doc.documentNumber,
        reasonTh: check.reasonTh || 'ไม่สามารถยกเลิกเอกสารนี้ได้',
      });
    } else {
      eligibleDocs.push(doc);
    }
  }

  return {
    operation,
    totalCount: docs.length,
    eligibleIds: eligibleDocs.map((d) => d.id),
    ineligible,
  };
}

export interface DocumentSnapshotDiffField {
  key: string;
  labelTh: string;
  before: string;
  after: string;
}

export function extractComparableDocumentSummary(doc: {
  buyerSnapshot?: FinancialDocument['buyerSnapshot'];
  contractNumber?: string | null;
  items?: Array<{
    description?: string;
    quantity?: number;
    unitPriceSatang?: number;
    discountSatang?: number;
    devices?: Array<{
      brand?: string;
      model?: string;
      ram?: string;
      storageCapacity?: string;
      color?: string;
      imei1?: string;
      imei2?: string;
      serialNumber?: string;
      warrantyPeriod?: string;
    }>;
  }>;
  documentDiscountSatang?: number;
  grandTotalSatang?: number;
  vatAmountSatang?: number;
  notes?: string;
}): Record<string, unknown> {
  const buyer = doc.buyerSnapshot || ({} as FinancialDocument['buyerSnapshot']);
  return {
    buyerName: buyer.name || '',
    buyerTaxId: buyer.taxId || '',
    buyerPhone: buyer.phone || '',
    buyerAddress: buyer.address || '',
    buyerBranch:
      buyer.branchType === 'BRANCH'
        ? `สาขา ${buyer.branchCode || ''}`.trim()
        : 'สำนักงานใหญ่',
    contractNumber: doc.contractNumber || '',
    itemCount: (doc.items || []).length,
    itemsSummary: (doc.items || [])
      .map((it) => `${it.description || ''} x${it.quantity || 1}`)
      .join(', '),
    documentDiscountSatang: doc.documentDiscountSatang || 0,
    vatAmountSatang: doc.vatAmountSatang || 0,
    grandTotalSatang: doc.grandTotalSatang || 0,
    notes: doc.notes || '',
  };
}

function fmtMoney(satang: number): string {
  return `฿${(satang / 100).toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function buildDocumentSnapshotDiff(
  beforeDoc: Parameters<typeof extractComparableDocumentSummary>[0],
  afterDoc: Parameters<typeof extractComparableDocumentSummary>[0]
): DocumentSnapshotDiffField[] {
  const b = extractComparableDocumentSummary(beforeDoc);
  const a = extractComparableDocumentSummary(afterDoc);
  const fields: Array<{ key: string; labelTh: string; isMoney?: boolean }> = [
    { key: 'buyerName', labelTh: 'ชื่อลูกค้า' },
    { key: 'buyerTaxId', labelTh: 'เลขประจำตัวผู้เสียภาษี' },
    { key: 'buyerPhone', labelTh: 'เบอร์โทรศัพท์' },
    { key: 'buyerAddress', labelTh: 'ที่อยู่' },
    { key: 'buyerBranch', labelTh: 'สาขา' },
    { key: 'contractNumber', labelTh: 'เลขที่สัญญา' },
    { key: 'itemsSummary', labelTh: 'รายการสินค้า' },
    { key: 'documentDiscountSatang', labelTh: 'ส่วนลดท้ายบิล', isMoney: true },
    { key: 'vatAmountSatang', labelTh: 'ภาษีมูลค่าเพิ่ม (VAT)', isMoney: true },
    { key: 'grandTotalSatang', labelTh: 'ยอดรวมสุทธิ', isMoney: true },
    { key: 'notes', labelTh: 'หมายเหตุ' },
  ];

  const diffs: DocumentSnapshotDiffField[] = [];
  for (const f of fields) {
    const bv = f.isMoney ? fmtMoney(Number(b[f.key] || 0)) : String(b[f.key] || '-');
    const av = f.isMoney ? fmtMoney(Number(a[f.key] || 0)) : String(a[f.key] || '-');
    if (bv !== av) {
      diffs.push({ key: f.key, labelTh: f.labelTh, before: bv, after: av });
    }
  }
  return diffs;
}

export function getDocumentAuditTimeline(
  auditLogs: AuditLogRecord[],
  doc: Pick<FinancialDocument, 'id' | 'documentNumber'>
): AuditLogRecord[] {
  return auditLogs
    .filter(
      (log) =>
        log.documentId === doc.id ||
        (log.entityType === 'DOCUMENT' && log.entityId === doc.id) ||
        log.relatedDocumentId === doc.id ||
        (Boolean(doc.documentNumber) && log.documentNumber === doc.documentNumber)
    )
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
}

export function formatAuditValuesPreview(
  values: Record<string, unknown> | null | undefined
): Array<{ labelTh: string; value: string }> {
  if (!values || typeof values !== 'object') return [];
  const labelMap: Record<string, string> = {
    status: 'สถานะทางภาษี',
    isDeleted: 'สถานะการลบ',
    deletedReason: 'เหตุผลการลบ',
    cancellationReason: 'เหตุผลการยกเลิก',
    buyerName: 'ชื่อลูกค้า',
    buyerTaxId: 'เลขผู้เสียภาษี',
    buyerPhone: 'เบอร์โทร',
    buyerAddress: 'ที่อยู่',
    buyerBranch: 'สาขา',
    contractNumber: 'เลขที่สัญญา',
    itemsSummary: 'รายการสินค้า',
    grandTotalSatang: 'ยอดรวมสุทธิ',
    vatAmountSatang: 'VAT',
    documentDiscountSatang: 'ส่วนลดท้ายบิล',
    replacedByDocumentNumber: 'เอกสารทดแทน',
    referenceDocumentNumber: 'อ้างอิงเอกสาร',
    notes: 'หมายเหตุ',
    layout: 'รูปแบบพิมพ์',
    copyMode: 'ชุดเอกสาร',
  };
  const out: Array<{ labelTh: string; value: string }> = [];
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null || v === '') continue;
    const labelTh = labelMap[k] || k;
    let formatted = String(v);
    if (k === 'isDeleted') formatted = v ? 'ลบแล้ว (ซ่อน)' : 'แสดงปกติ';
    else if (k === 'status') formatted = getDocumentStatusLabelTh(v as FinancialDocument['status']);
    else if (k.endsWith('Satang') && typeof v === 'number') formatted = fmtMoney(v);
    else if (typeof v === 'object') formatted = JSON.stringify(v);
    out.push({ labelTh, value: formatted });
  }
  return out;
}
