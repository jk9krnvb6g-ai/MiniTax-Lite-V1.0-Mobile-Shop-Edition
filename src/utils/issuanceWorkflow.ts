import { DocumentType, FinancialDocument, PaymentMethod, ShopSettings } from '../types/minitax';
import { formatSatang } from './finance';

export const DOCUMENT_TYPE_LABELS_FOR_CONFIRM_TH: Record<DocumentType, string> = {
  TR: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
  TAX: 'ใบกำกับภาษีเต็มรูปแบบ',
  STAX: 'ใบกำกับภาษีอย่างย่อ',
  REC: 'ใบเสร็จรับเงิน',
  CN: 'ใบลดหนี้ / ใบกำกับภาษี',
  DN: 'ใบเพิ่มหนี้ / ใบกำกับภาษี',
};

export interface IssuanceConfirmationSummary {
  documentTypeLabel: string;
  buyerName: string;
  contractNumber: string | null;
  itemCount: number;
  beforeVatSatang: number;
  vatSatang: number;
  grandTotalSatang: number;
  paymentSummaryText: string;
}

export function buildIssuanceConfirmationSummary(input: {
  documentType: DocumentType;
  buyerName: string;
  contractNumber?: string | null;
  itemCount: number;
  beforeVatSatang: number;
  vatSatang: number;
  grandTotalSatang: number;
  paymentMethod: PaymentMethod;
  paidAmountSatang: number;
}): IssuanceConfirmationSummary {
  const trimmedBuyer = input.buyerName.trim();
  const displayBuyer =
    trimmedBuyer || (input.documentType === 'STAX' ? 'ลูกค้าทั่วไป (หน้าร้าน)' : '-');
  const trimmedContract =
    typeof input.contractNumber === 'string' && input.contractNumber.trim() !== ''
      ? input.contractNumber.trim()
      : null;

  let paymentStatusLabel = 'ชำระครบแล้ว';
  if (input.grandTotalSatang > 0) {
    if (input.paidAmountSatang <= 0) {
      paymentStatusLabel = 'ยังไม่ชำระ / ขายเชื่อ';
    } else if (input.paidAmountSatang < input.grandTotalSatang) {
      paymentStatusLabel = `ชำระบางส่วน ฿${formatSatang(
        input.paidAmountSatang
      )} (ค้างชำระ ฿${formatSatang(input.grandTotalSatang - input.paidAmountSatang)})`;
    }
  }

  return {
    documentTypeLabel: DOCUMENT_TYPE_LABELS_FOR_CONFIRM_TH[input.documentType],
    buyerName: displayBuyer,
    contractNumber: trimmedContract,
    itemCount: input.itemCount,
    beforeVatSatang: input.beforeVatSatang,
    vatSatang: input.vatSatang,
    grandTotalSatang: input.grandTotalSatang,
    paymentSummaryText: `${input.paymentMethod} · ${paymentStatusLabel}`,
  };
}

export type IssuancePipelineStage =
  | 'SAVING'
  | 'VERIFYING'
  | 'GENERATING_PDF'
  | 'PRINTING';

export function getTodayLocalIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function deepFreezeSnapshot<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      deepFreezeSnapshot(value[i]);
    }
  } else {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreezeSnapshot((value as Record<string, unknown>)[key]);
    }
  }
  return Object.freeze(value);
}

/**
 * Create a deeply cloned, immutable FinancialDocument snapshot so subsequent
 * form resets can never clear or mutate Print Preview, PDF generation, or Reprint actions.
 */
export function createImmutableDocumentSnapshot(doc: FinancialDocument): FinancialDocument {
  const cloned = JSON.parse(JSON.stringify(doc)) as FinancialDocument;
  return deepFreezeSnapshot(cloned);
}

export interface CleanIssuanceFormState {
  documentType: DocumentType;
  issueDate: string;
  pricingMode: ShopSettings['defaultPricingMode'];
  customerSearchText: string;
  showCustomerSuggestions: boolean;
  selectedCustomerId: string;
  customerType: 'INDIVIDUAL' | 'ORGANIZATION';
  buyerName: string;
  buyerTaxId: string;
  buyerAddress: string;
  buyerBranchType: 'HEAD_OFFICE' | 'BRANCH';
  buyerBranchCode: string;
  buyerPhone: string;
  contractNumber: string;
  saveCustomerToMaster: boolean;
  showOptionalStaxCustomer: boolean;
  referenceDocId: string;
  referenceDocNumber: string;
  referenceDocDate: string;
  adjustmentReason: string;
  isFollowUpReceiptForExistingSale: boolean;
  documentDiscountBahtStr: string;
  paymentMethod: PaymentMethod;
  isUnpaidOrPartial: boolean;
  customPaidBahtStr: string;
  showAdvancedPaymentAndVat: boolean;
  notes: string;
  defaultItem: {
    id: string;
    category: 'โทรศัพท์มือถือ';
    description: string;
    unit: string;
    quantity: number;
    unitPriceSatang: number;
    discountSatang: number;
    taxTreatment: 'STANDARD' | 'EXEMPT';
    vatRate: number;
    devices: [];
  };
  idempotencyKey: string;
}

/**
 * Build a clean initial/reset issuance form state while preserving shop settings,
 * VAT calculation mode (pricingMode), and eligible selected document type.
 */
export function createCleanIssuanceFormState(params: {
  settings: Pick<ShopSettings, 'isVatRegistered' | 'defaultVatRate' | 'defaultPricingMode'>;
  preservedDocumentType?: DocumentType;
  preservedPricingMode?: ShopSettings['defaultPricingMode'];
  now?: Date;
}): CleanIssuanceFormState {
  const { settings, preservedDocumentType, preservedPricingMode, now = new Date() } = params;
  const fallbackDocType: DocumentType = settings.isVatRegistered ? 'TR' : 'REC';
  const nextDocType: DocumentType =
    preservedDocumentType && ['TR', 'TAX', 'STAX', 'REC'].includes(preservedDocumentType)
      ? preservedDocumentType === 'REC' || settings.isVatRegistered
        ? preservedDocumentType
        : 'REC'
      : fallbackDocType;

  const stamp = `${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    documentType: nextDocType,
    issueDate: getTodayLocalIsoDate(now),
    pricingMode: preservedPricingMode || settings.defaultPricingMode,
    customerSearchText: '',
    showCustomerSuggestions: false,
    selectedCustomerId: '',
    customerType: 'INDIVIDUAL',
    buyerName: '',
    buyerTaxId: '',
    buyerAddress: '',
    buyerBranchType: 'HEAD_OFFICE',
    buyerBranchCode: '00000',
    buyerPhone: '',
    contractNumber: '',
    saveCustomerToMaster: false,
    showOptionalStaxCustomer: false,
    referenceDocId: '',
    referenceDocNumber: '',
    referenceDocDate: '',
    adjustmentReason: '',
    isFollowUpReceiptForExistingSale: false,
    documentDiscountBahtStr: '0',
    paymentMethod: 'เงินสด',
    isUnpaidOrPartial: false,
    customPaidBahtStr: '',
    showAdvancedPaymentAndVat: false,
    notes: '',
    defaultItem: {
      id: `item-${stamp}`,
      category: 'โทรศัพท์มือถือ',
      description: '',
      unit: 'เครื่อง',
      quantity: 1,
      unitPriceSatang: 0,
      discountSatang: 0,
      taxTreatment: settings.isVatRegistered ? 'STANDARD' : 'EXEMPT',
      vatRate: settings.isVatRegistered ? settings.defaultVatRate : 0,
      devices: [],
    },
    idempotencyKey: `idem-${stamp}`,
  };
}

export function buildIssuanceSuccessNotification(
  doc: FinancialDocument,
  mode: 'SAVED' | 'SAVED_AND_PRINTED'
): { title: string; description: string } {
  const actionLabel =
    mode === 'SAVED_AND_PRINTED'
      ? 'ออกเอกสารและเตรียมพิมพ์สำเร็จ'
      : 'ออกเอกสารสำเร็จ';
  return {
    title: `${actionLabel} · เลขที่ ${doc.documentNumber}`,
    description: `ออกเอกสารสำเร็จ เลขที่ ${doc.documentNumber} (ยอดรวม ฿${formatSatang(
      doc.grandTotalSatang
    )}) — พร้อมออกเอกสารรายการถัดไป`,
  };
}

export interface SaveAndPrintPipelineResult {
  status: 'SAVED' | 'SAVED_AND_PRINTED' | 'SAVED_PRINT_FAILED';
  document: FinancialDocument;
  pdfBytes?: Uint8Array;
  warningMessage?: string;
  printErrorDetail?: string;
}

export const PRINT_FAILED_AFTER_SAVE_MESSAGE =
  'บันทึกเอกสารสำเร็จแล้ว แต่ไม่สามารถพิมพ์ได้ กรุณาลองพิมพ์อีกครั้ง';

/**
 * Orchestrates the exact issuance workflow:
 * Save -> Verify persisted -> Snapshot immutable doc -> (optionally) Generate PDF -> Print.
 * Guarantees that if Save succeeds and Print/PDF fails, the error is surfaced honestly
 * while returning the immutable saved document snapshot so the user can reprint without issuing a duplicate number.
 */
export async function executeSaveAndPrintPipeline(params: {
  shouldPrint: boolean;
  saveDocument: () => Promise<FinancialDocument> | FinancialDocument;
  verifySaved: (saved: FinancialDocument) => Promise<boolean> | boolean;
  generatePdf?: (saved: FinancialDocument) => Promise<Uint8Array>;
  invokePrint?: (saved: FinancialDocument) => Promise<{ ok: boolean; error?: string }>;
  onStageChange?: (stage: IssuancePipelineStage) => void;
}): Promise<SaveAndPrintPipelineResult> {
  params.onStageChange?.('SAVING');
  const rawSavedDoc = await params.saveDocument();
  if (!rawSavedDoc || !rawSavedDoc.id || !rawSavedDoc.documentNumber) {
    throw new Error('ระบบไม่ได้รับเลขที่เอกสารที่บันทึกจากฐานข้อมูล');
  }

  params.onStageChange?.('VERIFYING');
  const isVerified = await params.verifySaved(rawSavedDoc);
  if (!isVerified) {
    throw new Error(
      `ไม่สามารถยืนยันการบันทึกเอกสารเลขที่ ${rawSavedDoc.documentNumber} ในฐานข้อมูลได้`
    );
  }

  const savedSnapshot = createImmutableDocumentSnapshot(rawSavedDoc);

  if (!params.shouldPrint) {
    return {
      status: 'SAVED',
      document: savedSnapshot,
    };
  }

  try {
    let pdfBytes: Uint8Array | undefined;
    if (params.generatePdf) {
      params.onStageChange?.('GENERATING_PDF');
      pdfBytes = await params.generatePdf(savedSnapshot);
      if (!(pdfBytes instanceof Uint8Array) || pdfBytes.byteLength < 100) {
        throw new Error('ข้อมูลไฟล์ PDF ไม่สมบูรณ์');
      }
    }

    if (params.invokePrint) {
      params.onStageChange?.('PRINTING');
      const printOutcome = await params.invokePrint(savedSnapshot);
      if (!printOutcome.ok) {
        throw new Error(printOutcome.error || 'ไม่สามารถส่งคำสั่งพิมพ์ไปยังเครื่องพิมพ์ได้');
      }
    }

    return {
      status: 'SAVED_AND_PRINTED',
      document: savedSnapshot,
      pdfBytes,
    };
  } catch (err) {
    return {
      status: 'SAVED_PRINT_FAILED',
      document: savedSnapshot,
      warningMessage: PRINT_FAILED_AFTER_SAVE_MESSAGE,
      printErrorDetail: err instanceof Error ? err.message : String(err),
    };
  }
}
