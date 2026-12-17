import {
  CalculatedDocumentItem,
  CalculatedDocumentTotals,
  DocumentItemInput,
  DocumentType,
  FinancialDocument,
  NumberingMode,
  PricingMode,
  SequenceRecord,
  ShopSettings,
  UpdateManifest,
} from '../types/minitax';

/**
 * Convert Baht decimal number or string to integer Satang safely.
 */
export function bahtToSatang(baht: number | string): number {
  const num = typeof baht === 'string' ? Number(baht.replace(/,/g, '').trim()) : baht;
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

/**
 * Convert integer Satang to Baht number with 2 decimal precision.
 */
export function satangToBaht(satang: number): number {
  if (!Number.isFinite(satang)) return 0;
  return Math.round(satang) / 100;
}

/**
 * Format integer Satang as localized THB currency string (e.g. 19,900.00).
 */
export function formatSatang(satang: number, includeSymbol = false): string {
  const value = satangToBaht(satang);
  const formatted = value.toLocaleString('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return includeSymbol ? `฿${formatted}` : formatted;
}

const THAI_NUMBERS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const THAI_POSITIONS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

function convertIntegerUnderMillionToThai(num: number): string {
  if (num === 0) return '';
  const digits = String(num).split('').map(Number);
  const len = digits.length;
  let result = '';

  for (let i = 0; i < len; i++) {
    const d = digits[i];
    const pos = len - i - 1;
    if (d === 0) continue;

    if (pos === 1 && d === 1) {
      result += 'สิบ';
    } else if (pos === 1 && d === 2) {
      result += 'ยี่สิบ';
    } else if (pos === 0 && d === 1 && len > 1) {
      // Check if any higher digit is non-zero
      const hasHigherNonZero = digits.slice(0, i).some((x) => x > 0);
      result += hasHigherNonZero ? 'เอ็ด' : 'หนึ่ง';
    } else {
      result += THAI_NUMBERS[d] + THAI_POSITIONS[pos];
    }
  }
  return result;
}

function convertWholeIntegerToThai(num: number): string {
  if (num === 0) return THAI_NUMBERS[0];
  let remaining = Math.floor(Math.abs(num));
  const groups: number[] = [];

  while (remaining > 0) {
    groups.push(remaining % 1_000_000);
    remaining = Math.floor(remaining / 1_000_000);
  }

  let text = '';
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g > 0) {
      let groupText = convertIntegerUnderMillionToThai(g);
      // If a lower million group has value === 1 and higher group exists, e.g. 1,000,001 -> หนึ่งล้านเอ็ด
      if (i < groups.length - 1 && g === 1) {
        groupText = 'เอ็ด';
      }
      text += groupText;
    }
    if (i > 0) {
      text += 'ล้าน';
    }
  }
  return text;
}

/**
 * Convert integer Satang to official Thai Baht text (ตัวอักษรจำนวนเงินภาษาไทย).
 */
export function satangToThaiBahtText(totalSatang: number): string {
  if (!Number.isFinite(totalSatang)) return 'ศูนย์บาทถ้วน';
  const rounded = Math.round(totalSatang);
  if (rounded === 0) return 'ศูนย์บาทถ้วน';

  const isNegative = rounded < 0;
  const absSatang = Math.abs(rounded);
  const bahtPart = Math.floor(absSatang / 100);
  const satangPart = absSatang % 100;

  let result = isNegative ? 'ลบ' : '';

  if (bahtPart > 0) {
    result += convertWholeIntegerToThai(bahtPart) + 'บาท';
  }

  if (satangPart === 0) {
    result += 'ถ้วน';
  } else {
    result += convertIntegerUnderMillionToThai(satangPart) + 'สตางค์';
  }

  return result;
}

/**
 * Calculate line items, discounts, tax base, VAT, and grand total using deterministic integer satang rules.
 *
 * Tax-Inclusive rule:
 *   Tax base = round(NetLineGross * 100 / (100 + vatRate))
 *   VAT = NetLineGross - Tax base
 *
 * Tax-Exclusive rule:
 *   Tax base = NetLineAmount
 *   VAT = round(Tax base * vatRate / 100)
 *   Gross = Tax base + VAT
 */
export function calculateDocumentTotals(
  items: DocumentItemInput[],
  pricingMode: PricingMode,
  documentDiscountSatang = 0
): CalculatedDocumentTotals {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      items: [],
      subtotalSatang: 0,
      itemDiscountTotalSatang: 0,
      documentDiscountSatang: 0,
      totalDiscountSatang: 0,
      standardTaxBaseSatang: 0,
      standardVatSatang: 0,
      zeroRatedBaseSatang: 0,
      exemptBaseSatang: 0,
      taxableAmountSatang: 0,
      totalBeforeVatSatang: 0,
      vatAmountSatang: 0,
      grandTotalSatang: 0,
      thaiAmountInWords: 'ศูนย์บาทถ้วน',
    };
  }

  // First pass: calculate line totals after item discounts
  const preliminary = items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const unitPrice = Math.max(0, Math.round(item.unitPriceSatang || 0));
    const grossBeforeDiscount = Math.round(qty * unitPrice);
    const itemDiscount = Math.min(
      grossBeforeDiscount,
      Math.max(0, Math.round(item.discountSatang || 0))
    );
    const afterItemDiscount = grossBeforeDiscount - itemDiscount;
    return {
      item,
      qty,
      unitPrice,
      grossBeforeDiscount,
      itemDiscount,
      afterItemDiscount,
    };
  });

  const subtotalSatang = preliminary.reduce((acc, row) => acc + row.grossBeforeDiscount, 0);
  const itemDiscountTotalSatang = preliminary.reduce((acc, row) => acc + row.itemDiscount, 0);
  const totalAfterItemDiscounts = preliminary.reduce((acc, row) => acc + row.afterItemDiscount, 0);

  const clampedDocDiscount = Math.min(
    totalAfterItemDiscounts,
    Math.max(0, Math.round(documentDiscountSatang || 0))
  );

  // Allocate document-level discount proportionally across lines, with remainder on the last non-zero line
  let remainingDocDiscount = clampedDocDiscount;
  const nonZeroIndices = preliminary
    .map((r, idx) => (r.afterItemDiscount > 0 ? idx : -1))
    .filter((idx) => idx !== -1);
  const lastNonZeroIdx = nonZeroIndices.length > 0 ? nonZeroIndices[nonZeroIndices.length - 1] : -1;

  const calculatedItems: CalculatedDocumentItem[] = preliminary.map((row, idx) => {
    let allocatedDocDiscount = 0;
    if (clampedDocDiscount > 0 && totalAfterItemDiscounts > 0 && row.afterItemDiscount > 0) {
      if (idx === lastNonZeroIdx) {
        allocatedDocDiscount = remainingDocDiscount;
      } else {
        allocatedDocDiscount = Math.min(
          remainingDocDiscount,
          Math.round((row.afterItemDiscount * clampedDocDiscount) / totalAfterItemDiscounts)
        );
        remainingDocDiscount -= allocatedDocDiscount;
      }
    }

    const netLineAmountSatang = Math.max(0, row.afterItemDiscount - allocatedDocDiscount);
    const effectiveVatRate =
      row.item.taxTreatment === 'STANDARD' ? Math.max(0, Number(row.item.vatRate) || 0) : 0;

    let taxBaseSatang = 0;
    let vatAmountSatang = 0;
    let lineGrandTotalSatang = 0;

    if (row.item.taxTreatment !== 'STANDARD' || effectiveVatRate === 0) {
      taxBaseSatang = netLineAmountSatang;
      vatAmountSatang = 0;
      lineGrandTotalSatang = netLineAmountSatang;
    } else if (pricingMode === 'INCLUSIVE') {
      // Tax base = Gross / (1 + VAT rate)
      taxBaseSatang = Math.round((netLineAmountSatang * 100) / (100 + effectiveVatRate));
      vatAmountSatang = netLineAmountSatang - taxBaseSatang;
      lineGrandTotalSatang = netLineAmountSatang;
    } else {
      // EXCLUSIVE
      taxBaseSatang = netLineAmountSatang;
      vatAmountSatang = Math.round((taxBaseSatang * effectiveVatRate) / 100);
      lineGrandTotalSatang = taxBaseSatang + vatAmountSatang;
    }

    return {
      ...row.item,
      quantity: row.qty,
      unitPriceSatang: row.unitPrice,
      discountSatang: row.itemDiscount,
      vatRate: effectiveVatRate,
      grossBeforeDiscountSatang: row.grossBeforeDiscount,
      lineTotalAfterItemDiscountSatang: row.afterItemDiscount,
      allocatedDocDiscountSatang: allocatedDocDiscount,
      netLineAmountSatang,
      taxBaseSatang,
      vatAmountSatang,
      lineGrandTotalSatang,
    };
  });

  let standardTaxBaseSatang = 0;
  let standardVatSatang = 0;
  let zeroRatedBaseSatang = 0;
  let exemptBaseSatang = 0;

  for (const line of calculatedItems) {
    if (line.taxTreatment === 'STANDARD') {
      standardTaxBaseSatang += line.taxBaseSatang;
      standardVatSatang += line.vatAmountSatang;
    } else if (line.taxTreatment === 'ZERO_RATED') {
      zeroRatedBaseSatang += line.taxBaseSatang;
    } else {
      exemptBaseSatang += line.taxBaseSatang;
    }
  }

  const taxableAmountSatang = standardTaxBaseSatang + zeroRatedBaseSatang;
  const totalBeforeVatSatang = standardTaxBaseSatang + zeroRatedBaseSatang + exemptBaseSatang;
  const vatAmountSatang = standardVatSatang;
  const grandTotalSatang = totalBeforeVatSatang + vatAmountSatang;
  const totalDiscountSatang = itemDiscountTotalSatang + clampedDocDiscount;

  return {
    items: calculatedItems,
    subtotalSatang,
    itemDiscountTotalSatang,
    documentDiscountSatang: clampedDocDiscount,
    totalDiscountSatang,
    standardTaxBaseSatang,
    standardVatSatang,
    zeroRatedBaseSatang,
    exemptBaseSatang,
    taxableAmountSatang,
    totalBeforeVatSatang,
    vatAmountSatang,
    grandTotalSatang,
    thaiAmountInWords: satangToThaiBahtText(grandTotalSatang),
  };
}

/**
 * Buddhist Era Date helpers (ISO YYYY-MM-DD -> พ.ศ.)
 */
export function toBuddhistYear(gregorianYear: number): number {
  return gregorianYear + 543;
}

export function fromBuddhistYear(buddhistYear: number): number {
  return buddhistYear - 543;
}

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export function formatBuddhistDate(isoDate: string, fullMonth = false): string {
  if (!isoDate) return '-';
  const parts = isoDate.slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11 || !Number.isFinite(day)) {
    return isoDate;
  }
  const beYear = toBuddhistYear(year);
  const monthName = fullMonth ? THAI_MONTHS_FULL[monthIdx] : THAI_MONTHS_SHORT[monthIdx];
  return `${day} ${monthName} ${beYear}`;
}

export function formatTaxPeriodThai(taxPeriod: string): string {
  if (!taxPeriod || !taxPeriod.includes('-')) return taxPeriod || '-';
  const [yStr, mStr] = taxPeriod.split('-');
  const year = Number(yStr);
  const mIdx = Number(mStr) - 1;
  if (!Number.isFinite(year) || mIdx < 0 || mIdx > 11) return taxPeriod;
  return `${THAI_MONTHS_FULL[mIdx]} ${toBuddhistYear(year)}`;
}

/**
 * Determine numbering period key according to mode and issue date.
 */
export function getNumberingPeriodKey(issueDate: string, mode: NumberingMode): string {
  const cleanDate = issueDate && issueDate.length >= 10 ? issueDate.slice(0, 10) : '2026-11-26';
  const [yStr, mStr] = cleanDate.split('-');
  const beYear = toBuddhistYear(Number(yStr) || 2026);
  if (mode === 'CONTINUOUS') return 'ALL';
  if (mode === 'MONTHLY') return `${beYear}-${mStr || '01'}`;
  return `${beYear}`;
}

/**
 * Format official document number, e.g. TAX-2569-000001 or POS01-TAX-2569-000001
 */
export function formatOfficialDocumentNumber(params: {
  prefix: string;
  periodKey: string;
  sequenceNumber: number;
  digitLength: number;
  scope?: string;
}): string {
  const padded = String(Math.max(1, params.sequenceNumber)).padStart(
    Math.max(4, params.digitLength || 6),
    '0'
  );
  const cleanScope = (params.scope || '').trim();
  const prefixPart = cleanScope ? `${cleanScope}-${params.prefix}` : params.prefix;
  if (params.periodKey === 'ALL') {
    return `${prefixPart}-${padded}`;
  }
  return `${prefixPart}-${params.periodKey}-${padded}`;
}

/**
 * Detect auto-generated system footer notes from V1.0 / V1.1 templates that must not appear on invoices.
 */
export function isAutoGeneratedSystemFooter(note?: string | null): boolean {
  if (!note) return false;
  const trimmed = String(note).trim();
  if (!trimmed) return false;
  if (
    trimmed.includes('เอกสารนี้จัดทำโดยระบบ MiniTax Lite') ||
    trimmed.includes('กรุณาตรวจสอบสินค้าและหมายเลขเครื่อง (IMEI / Serial) ก่อนออกจากร้าน')
  ) {
    return true;
  }
  return false;
}

/**
 * Sanitize phone number input to allow ONLY ASCII digits (0-9) and hyphen (-), preserving leading zeros.
 */
export function sanitizePhoneInput(raw: string): string {
  return String(raw ?? '').replace(/[^0-9-]/g, '');
}

/**
 * Validate phone number format (optional field: empty is valid; non-empty allows only ASCII 0-9 and - with at least one digit).
 */
export function isValidPhoneFormat(phone?: string): boolean {
  if (!phone) return true;
  return /^[0-9-]+$/.test(phone) && /[0-9]/.test(phone);
}

/**
 * Sanitize Thai Tax ID input to allow ONLY ASCII digits (0-9) and hyphen (-),
 * blocking entry beyond 13 numeric digits while keeping leading zeros and hyphen positions.
 */
export function sanitizeTaxIdInput(raw: string): string {
  const allowed = String(raw ?? '').replace(/[^0-9-]/g, '');
  let digitCount = 0;
  let result = '';
  for (const ch of allowed) {
    if (digitCount >= 13) break;
    if (ch === '-') {
      result += ch;
    } else {
      digitCount += 1;
      result += ch;
    }
  }
  return result;
}

/**
 * Normalize Thai Tax ID to exact numeric digits string (preserving leading zeros).
 */
export function normalizeTaxIdDigits(taxId?: string): string {
  return String(taxId ?? '').replace(/-/g, '');
}

/**
 * Validate Thai 13-digit Tax ID format: allows ONLY ASCII 0-9 and '-', with exactly 13 numeric digits.
 */
export function isValidThaiTaxIdFormat(taxId?: string): boolean {
  if (!taxId) return false;
  if (!/^[0-9-]+$/.test(taxId)) return false;
  const digitsOnly = normalizeTaxIdDigits(taxId);
  return /^\d{13}$/.test(digitsOnly);
}

/**
 * Detect whether a final bill discount string contains disallowed characters (letters, -, ., e/E, spaces, symbols).
 */
export function hasDisallowedWholeBahtChars(raw: string): boolean {
  if (raw === '') return false;
  return !/^\d+$/.test(raw);
}

/**
 * Sanitize whole-Baht final bill discount input to allow ONLY ASCII digits (0-9).
 * Strips redundant leading zeros when length > 1 while preserving '0'.
 */
export function sanitizeWholeBahtDiscountInput(raw: string): string {
  const digitsOnly = String(raw ?? '').replace(/[^0-9]/g, '');
  if (digitsOnly === '') return '';
  return digitsOnly.replace(/^0+(?=\d)/, '');
}

/**
 * Validate final bill discount (whole Baht, non-negative, finite, <= discountable subtotal).
 */
export function validateFinalBillDiscount(params: {
  rawInput?: string;
  discountSatang?: number;
  maxDiscountableSatang: number;
}): { valid: boolean; error?: string; discountSatang: number } {
  const maxSatang = Number.isFinite(params.maxDiscountableSatang)
    ? Math.max(0, Math.round(params.maxDiscountableSatang))
    : 0;

  let resolvedSatang = 0;

  if (params.rawInput !== undefined) {
    const raw = String(params.rawInput);
    if (raw !== '' && !/^\d+$/.test(raw)) {
      return {
        valid: false,
        error:
          'ส่วนลดท้ายบิลต้องเป็นตัวเลขจำนวนเต็มบาท (0–9) เท่านั้น ไม่อนุญาตเครื่องหมายลบ จุดทศนิยม ช่องว่าง หรือ e/E',
        discountSatang: 0,
      };
    }
    if (raw !== '') {
      const bahtNum = Number(raw);
      if (!Number.isFinite(bahtNum) || !Number.isSafeInteger(bahtNum) || bahtNum < 0) {
        return {
          valid: false,
          error: 'ค่าส่วนลดท้ายบิลไม่ถูกต้อง กรุณาระบุจำนวนเต็มบาทที่อยู่ในช่วงที่รองรับ',
          discountSatang: 0,
        };
      }
      const computedSatang = bahtNum * 100;
      if (!Number.isFinite(computedSatang) || !Number.isSafeInteger(computedSatang)) {
        return {
          valid: false,
          error: 'ค่าส่วนลดท้ายบิลสูงเกินขีดจำกัดการคำนวณที่ปลอดภัย',
          discountSatang: 0,
        };
      }
      resolvedSatang = computedSatang;
    }
  } else if (params.discountSatang !== undefined) {
    resolvedSatang = params.discountSatang;
  }

  if (!Number.isFinite(resolvedSatang) || !Number.isInteger(resolvedSatang)) {
    return {
      valid: false,
      error: 'ค่าส่วนลดท้ายบิลไม่ถูกต้อง (ไม่อนุญาตค่าที่ไม่ใช่ตัวเลขหรือทศนิยมสตางค์)',
      discountSatang: 0,
    };
  }
  if (resolvedSatang < 0) {
    return {
      valid: false,
      error: 'ส่วนลดท้ายบิลต้องไม่ติดลบ',
      discountSatang: 0,
    };
  }
  if (resolvedSatang % 100 !== 0) {
    return {
      valid: false,
      error: 'ส่วนลดท้ายบิลต้องเป็นจำนวนเต็มบาทเท่านั้น (ไม่มีทศนิยม)',
      discountSatang: 0,
    };
  }
  if (resolvedSatang > maxSatang) {
    return {
      valid: false,
      error: `ส่วนลดท้ายบิลต้องไม่เกินยอดรวมหลังหักส่วนลดรายการ (${formatSatang(maxSatang, true)})`,
      discountSatang: resolvedSatang,
    };
  }

  return { valid: true, discountSatang: resolvedSatang };
}

export interface DocumentValidationInput {
  documentType: DocumentType;
  settings: ShopSettings;
  buyerName: string;
  buyerAddress?: string;
  buyerTaxId?: string;
  buyerPhone?: string;
  items: DocumentItemInput[];
  documentDiscountBahtStr?: string;
  documentDiscountSatang?: number;
  discountableSubtotalSatang?: number;
  paymentMethod: string;
  paidAmountSatang: number;
  grandTotalSatang: number;
  referenceDocumentNumber?: string;
  adjustmentReason?: string;
}

export interface ValidationFieldIssue {
  fieldId: string;
  fieldLabelTh: string;
  message: string;
}

/**
 * Smart conditional validation per Thai Revenue Code Sections 86/4, 86/6, 86/9, 86/10.
 * Returns both human-readable errors and structured DOM field metadata so the UI can focus and scroll to the exact field.
 */
export function validateDocumentForIssuance(input: DocumentValidationInput): {
  valid: boolean;
  errors: string[];
  fieldIssues: ValidationFieldIssue[];
} {
  const fieldIssues: ValidationFieldIssue[] = [];
  const pushIssue = (fieldId: string, fieldLabelTh: string, message: string) => {
    fieldIssues.push({ fieldId, fieldLabelTh, message });
  };
  const { documentType, settings } = input;

  const isVatDoc = ['TAX', 'STAX', 'TR', 'CN', 'DN'].includes(documentType);

  if (isVatDoc && !settings.isVatRegistered) {
    pushIssue(
      'doc-type-select',
      'ประเภทเอกสาร',
      'กิจการยังไม่ได้ยืนยันการจดทะเบียนภาษีมูลค่าเพิ่ม (VAT) จึงไม่สามารถออกใบกำกับภาษี ใบลดหนี้ หรือใบเพิ่มหนี้ได้ (สามารถออกใบเสร็จรับเงิน REC ได้เท่านั้น)'
    );
  }

  if (documentType === 'STAX' && !settings.canIssueAbbreviatedTaxInvoice) {
    pushIssue(
      'doc-type-select',
      'ประเภทเอกสาร',
      'กิจการไม่ได้เปิดสิทธิ์การออกใบกำกับภาษีอย่างย่อ (STAX) กรุณาตรวจสอบสิทธิ์ตามมาตรา 86/6 ในเมนูตั้งค่า'
    );
  }

  // Full Tax Invoice (TAX, TR) or CN/DN requires buyer name, address, and 13-digit Tax ID per Section 86/4
  // Validate buyer & reference fields in top-to-bottom form order so focus jumps to the highest incomplete control first
  if (documentType === 'CN' || documentType === 'DN') {
    if (!input.referenceDocumentNumber || !input.referenceDocumentNumber.trim()) {
      pushIssue(
        'reference-doc-number-input',
        'อ้างอิงเลขที่เอกสารเดิม',
        'ใบลดหนี้ (CN) และใบเพิ่มหนี้ (DN) ต้องอ้างอิงเลขที่ใบกำกับภาษีเดิม'
      );
    }
    if (!input.adjustmentReason || !input.adjustmentReason.trim()) {
      pushIssue(
        'adjustment-reason-input',
        documentType === 'CN' ? 'สาเหตุการออกใบลดหนี้' : 'สาเหตุการออกใบเพิ่มหนี้',
        'กรุณาระบุสาเหตุการออกใบลดหนี้หรือใบเพิ่มหนี้ตามที่กฎหมายกำหนด'
      );
    }
  }

  if (input.buyerPhone !== undefined && input.buyerPhone !== '' && !isValidPhoneFormat(input.buyerPhone)) {
    pushIssue(
      'customer-phone-input',
      'เบอร์โทรศัพท์ลูกค้า',
      'เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-) เท่านั้น'
    );
  }

  if (['TAX', 'TR', 'CN', 'DN'].includes(documentType)) {
    if (!input.buyerName || !input.buyerName.trim()) {
      pushIssue(
        'customer-name-input',
        'ชื่อลูกค้า / บริษัท',
        'ใบกำกับภาษีเต็มรูปแบบ / ใบลดหนี้ / ใบเพิ่มหนี้ ต้องระบุชื่อผู้ซื้อสินค้าหรือผู้รับบริการ'
      );
    }
    if (!input.buyerAddress || !input.buyerAddress.trim()) {
      pushIssue(
        'customer-address-input',
        'ที่อยู่ลูกค้า',
        'ใบกำกับภาษีเต็มรูปแบบ / ใบลดหนี้ / ใบเพิ่มหนี้ ต้องระบุที่อยู่ของผู้ซื้อสินค้าหรือผู้รับบริการ'
      );
    }
    if (!isValidThaiTaxIdFormat(input.buyerTaxId)) {
      pushIssue(
        'customer-taxid-input',
        'เลขประจำตัวผู้เสียภาษี (13 หลัก)',
        'ใบกำกับภาษีเต็มรูปแบบ / ใบลดหนี้ / ใบเพิ่มหนี้ ต้องระบุเลขประจำตัวผู้เสียภาษีอากรของผู้ซื้อให้ครบ 13 หลัก'
      );
    }
  } else if (input.buyerTaxId !== undefined && input.buyerTaxId !== '' && !isValidThaiTaxIdFormat(input.buyerTaxId)) {
    pushIssue(
      'customer-taxid-input',
      'เลขประจำตัวผู้เสียภาษี (13 หลัก)',
      'เลขประจำตัวผู้เสียภาษีอากรต้องเป็นตัวเลขครบ 13 หลัก (หรือเว้นว่างหากไม่ระบุ)'
    );
  }

  if (!input.items || input.items.length === 0) {
    pushIssue(
      'add-item-btn',
      'รายการสินค้า / บริการ',
      'กรุณาระบุรายการสินค้าหรือบริการอย่างน้อย 1 รายการ'
    );
  } else {
    input.items.forEach((item, index) => {
      if (!item.description || !item.description.trim()) {
        pushIssue(
          `item-desc-${index}`,
          `ชื่อสินค้า / บริการ (รายการที่ ${index + 1})`,
          `รายการที่ ${index + 1}: กรุณาระบุชื่อสินค้าหรือบริการ`
        );
      }
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        pushIssue(
          `item-qty-${index}`,
          `จำนวน (รายการที่ ${index + 1})`,
          `รายการที่ ${index + 1}: จำนวนต้องมากกว่า 0`
        );
      }
      if (!Number.isFinite(item.unitPriceSatang) || item.unitPriceSatang < 0) {
        pushIssue(
          `item-price-${index}`,
          `ราคาต่อหน่วย (รายการที่ ${index + 1})`,
          `รายการที่ ${index + 1}: ราคาต่อหน่วยต้องไม่ติดลบ`
        );
      }
      if (item.discountSatang < 0 || item.discountSatang > item.quantity * item.unitPriceSatang) {
        pushIssue(
          `item-price-${index}`,
          `ราคาต่อหน่วย / ส่วนลด (รายการที่ ${index + 1})`,
          `รายการที่ ${index + 1}: ส่วนลดต้องไม่ติดลบและไม่เกินยอดรวมของรายการ`
        );
      }
    });
  }

  if (input.documentDiscountBahtStr !== undefined || input.documentDiscountSatang !== undefined) {
    const computedDiscountable =
      input.discountableSubtotalSatang !== undefined
        ? input.discountableSubtotalSatang
        : (input.items || []).reduce((acc, item) => {
            const qty = Math.max(0, Number(item.quantity) || 0);
            const unitPrice = Math.max(0, Math.round(item.unitPriceSatang || 0));
            const gross = Math.round(qty * unitPrice);
            const itemDisc = Math.min(gross, Math.max(0, Math.round(item.discountSatang || 0)));
            return acc + (gross - itemDisc);
          }, 0);

    const discountValidation = validateFinalBillDiscount({
      rawInput: input.documentDiscountBahtStr,
      discountSatang: input.documentDiscountSatang,
      maxDiscountableSatang: computedDiscountable,
    });
    if (!discountValidation.valid && discountValidation.error) {
      pushIssue('document-discount-input', 'ส่วนลดท้ายบิล (บาท)', discountValidation.error);
    }
  }

  // Receipt (REC or TR) must represent actual payment
  if (documentType === 'REC' || documentType === 'TR') {
    if (input.paymentMethod === 'ยังไม่ระบุ' || input.paymentMethod === 'ขายเชื่อ') {
      pushIssue(
        'payment-method-section',
        'วิธีชำระเงิน',
        'ใบเสร็จรับเงินต้องระบุช่องทางการรับชำระเงินจริง (ไม่สามารถเลือก "ยังไม่ระบุ" หรือ "ขายเชื่อ" ได้)'
      );
    }
    if (input.paidAmountSatang <= 0 && input.grandTotalSatang > 0) {
      pushIssue(
        'payment-method-section',
        'ยอดรับชำระเงิน',
        'ใบเสร็จรับเงินต้องมียอดรับชำระเงินจริงมากกว่า 0.00 บาท'
      );
    }
  }

  return {
    valid: fieldIssues.length === 0,
    errors: fieldIssues.map((f) => f.message),
    fieldIssues,
  };
}

/**
 * Aggregate financial metrics across documents WITHOUT double-counting related sales.
 *
 * Rules from Section 28 (Accounting and Tax Accuracy):
 * - If an invoice (TAX) and a later receipt (REC) share the same `transactionId`, the sale is counted ONCE (`countsAsPrimarySale === true`).
 * - A receipt issued later for an existing invoice does not generate additional output VAT (`recognizesOutputVat === false`).
 * - An abbreviated invoice (STAX) replaced by a full invoice (TAX) has status === 'REPLACED' and is excluded from active sales/VAT totals so it is not double-counted.
 * - Cancelled documents (`status === 'CANCELLED'`) are excluded from active sales totals, while preserved in cancelled document reports.
 * - Credit notes (CN) reduce sales & output VAT; Debit notes (DN) increase sales & output VAT.
 */
export function aggregateSalesAndVatMetrics(documents: FinancialDocument[]) {
  let grossSalesSatang = 0;
  let salesExclVatSatang = 0;
  let outputVatSatang = 0;
  let creditNoteVatSatang = 0;
  let debitNoteVatSatang = 0;
  let paymentsReceivedSatang = 0;
  let outstandingSatang = 0;
  let activeIssuedCount = 0;
  let cancelledCount = 0;
  let creditNoteCount = 0;
  let debitNoteCount = 0;

  // Track paid/outstanding per unique transactionId so invoice + follow-up receipt don't double count payments
  const transactionPaymentMap = new Map<
    string,
    { saleTotalSatang: number; paidSatang: number }
  >();

  for (const doc of documents) {
    if (doc.status === 'DRAFT') continue;
    if (doc.status === 'CANCELLED') {
      cancelledCount++;
      continue;
    }
    if (doc.status === 'REPLACED') {
      continue;
    }

    activeIssuedCount++;

    if (doc.documentType === 'CN') {
      creditNoteCount++;
      grossSalesSatang -= doc.grandTotalSatang;
      salesExclVatSatang -= doc.totalBeforeVatSatang;
      if (doc.recognizesOutputVat) {
        outputVatSatang -= doc.vatAmountSatang;
        creditNoteVatSatang += doc.vatAmountSatang;
      }
      continue;
    }

    if (doc.documentType === 'DN') {
      debitNoteCount++;
      grossSalesSatang += doc.grandTotalSatang;
      salesExclVatSatang += doc.totalBeforeVatSatang;
      if (doc.recognizesOutputVat) {
        outputVatSatang += doc.vatAmountSatang;
        debitNoteVatSatang += doc.vatAmountSatang;
      }
      continue;
    }

    if (doc.countsAsPrimarySale) {
      grossSalesSatang += doc.grandTotalSatang;
      salesExclVatSatang += doc.totalBeforeVatSatang;
    }

    if (doc.recognizesOutputVat) {
      outputVatSatang += doc.vatAmountSatang;
    }

    const tx = transactionPaymentMap.get(doc.transactionId) || {
      saleTotalSatang: 0,
      paidSatang: 0,
    };
    if (doc.countsAsPrimarySale) {
      tx.saleTotalSatang = doc.grandTotalSatang;
    }
    if (doc.documentType === 'REC' && !doc.countsAsPrimarySale) {
      // Follow-up receipt adds payment toward the transaction
      tx.paidSatang = Math.min(
        tx.saleTotalSatang || doc.grandTotalSatang,
        tx.paidSatang + doc.paidAmountSatang
      );
    } else {
      tx.paidSatang = Math.max(tx.paidSatang, doc.paidAmountSatang);
    }
    transactionPaymentMap.set(doc.transactionId, tx);
  }

  for (const tx of transactionPaymentMap.values()) {
    paymentsReceivedSatang += tx.paidSatang;
    outstandingSatang += Math.max(0, tx.saleTotalSatang - tx.paidSatang);
  }

  const primarySalesCount = documents.filter(
    (d) =>
      d.status === 'ISSUED' &&
      d.countsAsPrimarySale &&
      !['CN', 'DN'].includes(d.documentType)
  ).length;

  const averageTransactionSatang =
    primarySalesCount > 0 ? Math.round(grossSalesSatang / primarySalesCount) : 0;

  return {
    grossSalesSatang,
    salesExclVatSatang,
    outputVatSatang,
    creditNoteVatSatang,
    debitNoteVatSatang,
    paymentsReceivedSatang,
    outstandingSatang,
    activeIssuedCount,
    primarySalesCount,
    cancelledCount,
    creditNoteCount,
    debitNoteCount,
    averageTransactionSatang,
  };
}

/**
 * Semantic Version Comparison (-1 if a < b, 0 if a == b, 1 if a > b)
 */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

/**
 * Deterministic hash/signature helper for offline package verification & manifest integrity.
 */
export function computeDeterministicChecksum(content: string): string {
  let h1 = 0xdeadbeef ^ content.length;
  let h2 = 0x41c6ce57 ^ content.length;
  for (let i = 0, ch; i < content.length; i++) {
    ch = content.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `sha256-sim-${hex1}${hex2}`;
}

export const TRUSTED_RELEASE_PUBLIC_KEY_ID = 'MINITAX-PROD-PUBKEY-ED25519-V1';

export function computeExpectedManifestSignature(manifest: UpdateManifest): string {
  const canonicalPayload = JSON.stringify({
    id: manifest.applicationIdentifier,
    target: manifest.targetApplicationVersion,
    minSource: manifest.minimumSupportedSourceVersion,
    os: manifest.supportedOs,
    arch: manifest.supportedArchitecture,
    reqSchema: manifest.requiredDatabaseSchemaVersion,
    targetSchema: manifest.targetDatabaseSchemaVersion,
    files: manifest.authorizedFilePaths,
    checksums: manifest.fileChecksums,
    keyId: TRUSTED_RELEASE_PUBLIC_KEY_ID,
  });
  return `SIG-ED25519-${computeDeterministicChecksum(canonicalPayload)}`;
}

/**
 * Verify an Offline Update Package against all security rules in Section 42.
 */
export function verifyOfflineUpdatePackage(params: {
  currentAppVersion: string;
  currentSchemaVersion: number;
  manifest: UpdateManifest;
  signature: string;
  actualFileChecksums: Record<string, string>;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const { currentAppVersion, currentSchemaVersion, manifest, signature, actualFileChecksums } =
    params;

  if (!signature || !signature.trim()) {
    errors.push('ลายเซ็นไฟล์อัปเดตไม่ถูกต้อง: ไม่พบไฟล์ลายเซ็นดิจิทัล (manifest.sig)');
  } else {
    const expectedSig = computeExpectedManifestSignature(manifest);
    if (signature.trim() !== expectedSig) {
      errors.push('ลายเซ็นไฟล์อัปเดตไม่ถูกต้อง: แพ็กเกจถูกแก้ไขหรือไม่ได้ลงนามด้วยกุญแจที่เชื่อถือได้');
    }
  }

  if (manifest.applicationIdentifier !== 'com.minitax.lite.mobileshop') {
    errors.push('รหัสโปรแกรมในไฟล์อัปเดตไม่ตรงกับ MiniTax Lite — Mobile Shop Edition');
  }

  if (manifest.supportedOs !== 'win32-x64' || manifest.supportedArchitecture !== 'x64') {
    errors.push('ไฟล์อัปเดตนี้ไม่รองรับระบบปฏิบัติการ Windows x64');
  }

  // Reject unsafe downgrades
  if (compareSemver(manifest.targetApplicationVersion, currentAppVersion) < 0) {
    errors.push(
      `ไม่อนุญาตให้ลดเวอร์ชันโปรแกรม (Downgrade) จาก ${currentAppVersion} ไปยัง ${manifest.targetApplicationVersion}`
    );
  }

  // Check minimum supported source version
  if (compareSemver(currentAppVersion, manifest.minimumSupportedSourceVersion) < 0) {
    errors.push(
      `เวอร์ชันปัจจุบัน (${currentAppVersion}) ต่ำกว่าเวอร์ชันขั้นต่ำที่รองรับ (${manifest.minimumSupportedSourceVersion})`
    );
  }

  // Schema compatibility
  if (currentSchemaVersion < manifest.requiredDatabaseSchemaVersion) {
    errors.push(
      `ฐานข้อมูลปัจจุบัน (Schema v${currentSchemaVersion}) ต่ำกว่าที่แพ็กเกจกำหนด (v${manifest.requiredDatabaseSchemaVersion})`
    );
  }
  if (manifest.targetDatabaseSchemaVersion < currentSchemaVersion) {
    errors.push('แพ็กเกจอัปเดตมีเวอร์ชันโครงสร้างฐานข้อมูลต่ำกว่าฐานข้อมูลปัจจุบัน');
  }

  // Check authorized file paths (never allow overwriting UserData, Backup, Recovery, or path traversal)
  for (const filePath of manifest.authorizedFilePaths) {
    const normalized = filePath.replace(/\\/g, '/');
    if (
      normalized.includes('..') ||
      normalized.startsWith('/') ||
      normalized.startsWith('UserData/') ||
      normalized.startsWith('Backup/') ||
      normalized.startsWith('Recovery/') ||
      (!normalized.startsWith('Application/') && !normalized.startsWith('Updater/'))
    ) {
      errors.push(`พบเส้นทางไฟล์ที่ไม่ได้รับอนุญาตในแพ็กเกจอัปเดต: ${filePath}`);
    }
  }

  // Verify checksums of included files
  for (const filePath of manifest.authorizedFilePaths) {
    const expectedChecksum = manifest.fileChecksums[filePath];
    const actualChecksum = actualFileChecksums[filePath];
    if (!expectedChecksum || !actualChecksum || expectedChecksum !== actualChecksum) {
      errors.push(`ค่าตรวจสอบความสมบูรณ์ (Checksum) ของไฟล์ ${filePath} ไม่ตรงกับที่ระบุใน Manifest`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Reconcile sequence records against existing documents so restored backups never reuse issued numbers.
 */
export function reconcileSequencesWithDocuments(
  sequences: SequenceRecord[],
  documents: FinancialDocument[]
): SequenceRecord[] {
  const updated = sequences.map((seq) => ({ ...seq }));

  for (const doc of documents) {
    if (doc.status === 'DRAFT' || !doc.documentNumber) continue;
    // Extract trailing sequence digits e.g. TAX-2569-000014 -> 14
    const match = doc.documentNumber.match(/-(\d+)$/);
    if (!match) continue;
    const num = parseInt(match[1], 10);
    if (!Number.isFinite(num)) continue;

    const existingSeq = updated.find((s) => s.documentType === doc.documentType);
    if (existingSeq && num > existingSeq.currentSequence) {
      existingSeq.currentSequence = num;
      existingSeq.updatedAt = new Date().toISOString();
    }
  }

  return updated;
}
