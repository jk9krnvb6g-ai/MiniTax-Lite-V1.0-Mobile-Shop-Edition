import {
  CalculatedDocumentItem,
  DeviceIdentifier,
  FinancialDocument,
  PrintLayoutMode,
  ShopSettings,
} from '../types/minitax';
import { formatRamAndStorage } from './masterData';

export const DEFAULT_PRINT_LAYOUT: PrintLayoutMode = 'A4_PORTRAIT_ORIGINAL_AND_COPY';

export type PrintSplitDirection = 'NONE' | 'VERTICAL_TOP_BOTTOM' | 'HORIZONTAL_LEFT_RIGHT';

export interface PrintLayoutSpec {
  id: PrintLayoutMode;
  labelTh: string;
  shortDescTh: string;
  isRecommended?: boolean;
  isTwoDocsPerSheet?: boolean;
  isLegacyRemovedFromUi?: boolean;
  pageSize: 'A4' | 'A5';
  orientation: 'PORTRAIT' | 'LANDSCAPE';
  sheetWidthMm: number;
  sheetHeightMm: number;
  panelWidthMm: number;
  panelHeightMm: number;
  splitDirection: PrintSplitDirection;
  isHalfPage: boolean;
  isDualCopy: boolean;
  activeSide: 'FULL' | 'TOP' | 'BOTTOM' | 'LEFT' | 'RIGHT' | 'BOTH';
  printablePaddingMm: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

export const PRINT_LAYOUT_SPECS: Record<PrintLayoutMode, PrintLayoutSpec> = {
  A4_PORTRAIT_ORIGINAL_AND_COPY: {
    id: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
    labelTh: 'A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง (แนะนำ)',
    shortDescTh:
      '210 × 297 มม. (ครึ่งบน: ต้นฉบับ 210 × 148.5 มม. · ครึ่งล่าง: สำเนา 210 × 148.5 มม. เลขที่เดียวกัน)',
    isRecommended: true,
    pageSize: 'A4',
    orientation: 'PORTRAIT',
    sheetWidthMm: 210,
    sheetHeightMm: 297,
    panelWidthMm: 210,
    panelHeightMm: 148.5,
    splitDirection: 'VERTICAL_TOP_BOTTOM',
    isHalfPage: true,
    isDualCopy: true,
    activeSide: 'BOTH',
    printablePaddingMm: { top: 5, right: 6.5, bottom: 5, left: 6.5 },
  },
  A4_PORTRAIT_TOP: {
    id: 'A4_PORTRAIT_TOP',
    labelTh: 'A4 แนวตั้ง ครึ่งบน',
    shortDescTh: '210 × 297 มม. (พิมพ์เฉพาะครึ่งบน 210 × 148.5 มม. ครึ่งล่างเว้นว่าง)',
    pageSize: 'A4',
    orientation: 'PORTRAIT',
    sheetWidthMm: 210,
    sheetHeightMm: 297,
    panelWidthMm: 210,
    panelHeightMm: 148.5,
    splitDirection: 'VERTICAL_TOP_BOTTOM',
    isHalfPage: true,
    isDualCopy: false,
    activeSide: 'TOP',
    printablePaddingMm: { top: 5, right: 6.5, bottom: 5, left: 6.5 },
  },
  A4_PORTRAIT_BOTTOM: {
    id: 'A4_PORTRAIT_BOTTOM',
    labelTh: 'A4 แนวตั้ง ครึ่งล่าง',
    shortDescTh: '210 × 297 มม. (พิมพ์เฉพาะครึ่งล่าง 210 × 148.5 มม. ครึ่งบนเว้นว่าง)',
    pageSize: 'A4',
    orientation: 'PORTRAIT',
    sheetWidthMm: 210,
    sheetHeightMm: 297,
    panelWidthMm: 210,
    panelHeightMm: 148.5,
    splitDirection: 'VERTICAL_TOP_BOTTOM',
    isHalfPage: true,
    isDualCopy: false,
    activeSide: 'BOTTOM',
    printablePaddingMm: { top: 5, right: 6.5, bottom: 5, left: 6.5 },
  },
  A4_PORTRAIT: {
    id: 'A4_PORTRAIT',
    labelTh: 'A4 แนวตั้ง เต็มหน้า',
    shortDescTh: '210 × 297 มม. เต็มหน้ากระดาษ',
    pageSize: 'A4',
    orientation: 'PORTRAIT',
    sheetWidthMm: 210,
    sheetHeightMm: 297,
    panelWidthMm: 210,
    panelHeightMm: 297,
    splitDirection: 'NONE',
    isHalfPage: false,
    isDualCopy: false,
    activeSide: 'FULL',
    printablePaddingMm: { top: 8, right: 8, bottom: 8, left: 8 },
  },
  A4_PORTRAIT_TWO_DOCS_PER_SHEET: {
    id: 'A4_PORTRAIT_TWO_DOCS_PER_SHEET',
    labelTh: 'A4 แนวตั้ง 2 เอกสารต่อแผ่น',
    shortDescTh:
      '210 × 297 มม. (ครึ่งบน: เอกสารที่ 1 · ครึ่งล่าง: เอกสารที่ 2 แผ่นละ 2 ใบไม่ปนกัน)',
    isTwoDocsPerSheet: true,
    pageSize: 'A4',
    orientation: 'PORTRAIT',
    sheetWidthMm: 210,
    sheetHeightMm: 297,
    panelWidthMm: 210,
    panelHeightMm: 148.5,
    splitDirection: 'VERTICAL_TOP_BOTTOM',
    isHalfPage: true,
    isDualCopy: false,
    activeSide: 'BOTH',
    printablePaddingMm: { top: 5, right: 6.5, bottom: 5, left: 6.5 },
  },
  // Legacy formats kept internally ONLY for archival PDF rendering compatibility
  A5_LANDSCAPE: {
    id: 'A5_LANDSCAPE',
    labelTh: 'A5 แนวนอน (รูปแบบเดิม)',
    shortDescTh: '210 × 148 มม. (รองรับไฟล์เก่า)',
    isLegacyRemovedFromUi: true,
    pageSize: 'A5',
    orientation: 'LANDSCAPE',
    sheetWidthMm: 210,
    sheetHeightMm: 148,
    panelWidthMm: 210,
    panelHeightMm: 148,
    splitDirection: 'NONE',
    isHalfPage: true,
    isDualCopy: false,
    activeSide: 'FULL',
    printablePaddingMm: { top: 5, right: 6.5, bottom: 5, left: 6.5 },
  },
  A4_LANDSCAPE_LEFT: {
    id: 'A4_LANDSCAPE_LEFT',
    labelTh: 'A4 แนวนอน ครึ่งซ้าย (รูปแบบเดิม)',
    shortDescTh: '297 × 210 มม. (รองรับไฟล์เก่า)',
    isLegacyRemovedFromUi: true,
    pageSize: 'A4',
    orientation: 'LANDSCAPE',
    sheetWidthMm: 297,
    sheetHeightMm: 210,
    panelWidthMm: 148.5,
    panelHeightMm: 210,
    splitDirection: 'HORIZONTAL_LEFT_RIGHT',
    isHalfPage: true,
    isDualCopy: false,
    activeSide: 'LEFT',
    printablePaddingMm: { top: 6, right: 6.5, bottom: 6, left: 6.5 },
  },
  A4_LANDSCAPE_RIGHT: {
    id: 'A4_LANDSCAPE_RIGHT',
    labelTh: 'A4 แนวนอน ครึ่งขวา (รูปแบบเดิม)',
    shortDescTh: '297 × 210 มม. (รองรับไฟล์เก่า)',
    isLegacyRemovedFromUi: true,
    pageSize: 'A4',
    orientation: 'LANDSCAPE',
    sheetWidthMm: 297,
    sheetHeightMm: 210,
    panelWidthMm: 148.5,
    panelHeightMm: 210,
    splitDirection: 'HORIZONTAL_LEFT_RIGHT',
    isHalfPage: true,
    isDualCopy: false,
    activeSide: 'RIGHT',
    printablePaddingMm: { top: 6, right: 6.5, bottom: 6, left: 6.5 },
  },
  A4_LANDSCAPE_ORIGINAL_AND_COPY: {
    id: 'A4_LANDSCAPE_ORIGINAL_AND_COPY',
    labelTh: 'A4 แนวนอน ต้นฉบับและสำเนา (รูปแบบเดิม)',
    shortDescTh: '297 × 210 มม. (รองรับไฟล์เก่า)',
    isLegacyRemovedFromUi: true,
    pageSize: 'A4',
    orientation: 'LANDSCAPE',
    sheetWidthMm: 297,
    sheetHeightMm: 210,
    panelWidthMm: 148.5,
    panelHeightMm: 210,
    splitDirection: 'HORIZONTAL_LEFT_RIGHT',
    isHalfPage: true,
    isDualCopy: true,
    activeSide: 'BOTH',
    printablePaddingMm: { top: 6, right: 6.5, bottom: 6, left: 6.5 },
  },
  A5_PORTRAIT: {
    id: 'A5_PORTRAIT',
    labelTh: 'A5 แนวตั้ง (รูปแบบเดิม)',
    shortDescTh: '148 × 210 มม. (รองรับไฟล์เก่า)',
    isLegacyRemovedFromUi: true,
    pageSize: 'A5',
    orientation: 'PORTRAIT',
    sheetWidthMm: 148,
    sheetHeightMm: 210,
    panelWidthMm: 148,
    panelHeightMm: 210,
    splitDirection: 'NONE',
    isHalfPage: false,
    isDualCopy: false,
    activeSide: 'FULL',
    printablePaddingMm: { top: 6, right: 6.5, bottom: 6, left: 6.5 },
  },
};

/**
 * Only the 5 simplified A4 Portrait options appear in UI selectors (Settings, Preview, Bulk Print).
 */
export const PRINT_LAYOUT_OPTIONS: PrintLayoutSpec[] = [
  PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY,
  PRINT_LAYOUT_SPECS.A4_PORTRAIT_TOP,
  PRINT_LAYOUT_SPECS.A4_PORTRAIT_BOTTOM,
  PRINT_LAYOUT_SPECS.A4_PORTRAIT,
  PRINT_LAYOUT_SPECS.A4_PORTRAIT_TWO_DOCS_PER_SHEET,
];

export const SELECTABLE_PRINT_LAYOUT_IDS = new Set<PrintLayoutMode>(
  PRINT_LAYOUT_OPTIONS.map((opt) => opt.id)
);

export function isValidPrintLayout(val: unknown): val is PrintLayoutMode {
  return typeof val === 'string' && val in PRINT_LAYOUT_SPECS;
}

export function isSelectablePrintLayout(val: unknown): val is PrintLayoutMode {
  return typeof val === 'string' && SELECTABLE_PRINT_LAYOUT_IDS.has(val as PrintLayoutMode);
}

/**
 * Map any removed legacy setting (e.g. A4 Landscape / A5) cleanly to one of the 5 A4 Portrait UI options.
 */
export function normalizeSelectablePrintLayout(layout?: PrintLayoutMode | string): PrintLayoutMode {
  if (isSelectablePrintLayout(layout)) {
    return layout;
  }
  return DEFAULT_PRINT_LAYOUT;
}

/**
 * Preserve existing printing preferences during upgrades without deleting or corrupting settings.
 * New installations always default to A4_PORTRAIT_ORIGINAL_AND_COPY.
 */
export function resolveUpgradePrintLayout(
  savedPartial: Partial<ShopSettings> | null | undefined
): Pick<ShopSettings, 'printLayout' | 'paperSize' | 'orientation'> {
  if (!savedPartial) {
    return {
      printLayout: DEFAULT_PRINT_LAYOUT,
      paperSize: 'A4',
      orientation: 'PORTRAIT',
    };
  }

  if (isValidPrintLayout(savedPartial.printLayout)) {
    const spec = PRINT_LAYOUT_SPECS[savedPartial.printLayout];
    return {
      printLayout: spec.id,
      paperSize: spec.pageSize,
      orientation: spec.orientation,
    };
  }

  if (savedPartial.orientation === 'PORTRAIT') {
    return {
      printLayout: savedPartial.paperSize === 'A5' ? 'A5_PORTRAIT' : 'A4_PORTRAIT',
      paperSize: savedPartial.paperSize === 'A5' ? 'A5' : 'A4',
      orientation: 'PORTRAIT',
    };
  }

  if (savedPartial.orientation === 'LANDSCAPE') {
    return {
      printLayout: savedPartial.paperSize === 'A5' ? 'A5_LANDSCAPE' : 'A4_LANDSCAPE_LEFT',
      paperSize: savedPartial.paperSize === 'A5' ? 'A5' : 'A4',
      orientation: 'LANDSCAPE',
    };
  }

  return {
    printLayout: DEFAULT_PRINT_LAYOUT,
    paperSize: 'A4',
    orientation: 'PORTRAIT',
  };
}

/**
 * Exact physical paper @page CSS rule in millimeters so Preview, Native Print,
 * and Electron printToPDF share identical physical sheet geometry.
 */
export function getPrintPageCssRule(layout: PrintLayoutMode): string {
  const spec = PRINT_LAYOUT_SPECS[layout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  return `@page { size: ${spec.sheetWidthMm}mm ${spec.sheetHeightMm}mm; margin: 0; }`;
}

export interface DocumentPageSlice {
  pageIndex: number;
  totalPages: number;
  items: CalculatedDocumentItem[];
  startItemNumber: number;
  showTotalsAndSignatures: boolean;
  showContinuationNotice: boolean;
}

export interface PlannedSheetSlot {
  doc: FinancialDocument;
  slice: DocumentPageSlice;
  copyMode: 'ORIGINAL' | 'COPY';
}

export interface PlannedSheet {
  sheetIndex: number;
  layout: PrintLayoutMode;
  spec: PrintLayoutSpec;
  kind: 'SINGLE_FULL' | 'VERTICAL_SPLIT' | 'HORIZONTAL_SPLIT';
  topOrLeftSlot: PlannedSheetSlot | null;
  bottomOrRightSlot: PlannedSheetSlot | null;
}

/**
 * Format mobile device metadata into clean discrete lines matching Section 07:
 * - Specs + optional inline (warranty)
 * - IMEI: ...
 * - IMEI2: ...
 * - S/N: ...
 */
export function formatDeviceDetailLines(dev: DeviceIdentifier): string[] {
  const lines: string[] = [];
  const ramStorage = formatRamAndStorage(dev.ram, dev.storageCapacity);
  const specs = [dev.brand, dev.model, ramStorage, dev.color]
    .map((s) => (s ? s.trim() : ''))
    .filter(Boolean)
    .join(' ');
  const warranty = dev.warrantyPeriod ? dev.warrantyPeriod.trim() : '';

  if (specs && warranty) {
    lines.push(`${specs} (${warranty})`);
  } else if (specs) {
    lines.push(specs);
  } else if (warranty) {
    lines.push(`(${warranty})`);
  }

  if (dev.imei1 && dev.imei1.trim()) {
    lines.push(`IMEI: ${dev.imei1.trim()}`);
  }
  if (dev.imei2 && dev.imei2.trim()) {
    lines.push(`IMEI2: ${dev.imei2.trim()}`);
  }
  if (dev.serialNumber && dev.serialNumber.trim()) {
    lines.push(`S/N: ${dev.serialNumber.trim()}`);
  }
  if (dev.notes && dev.notes.trim()) {
    lines.push(dev.notes.trim());
  }
  return lines;
}

function visualCharLength(text: string): number {
  return text.replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
}

function countWrappedLines(text: string | undefined | null, charsPerLine: number): number {
  const raw = (text || '').trim();
  if (!raw) return 0;
  return raw
    .split(/\r?\n/)
    .reduce(
      (sum, segment) => sum + Math.max(1, Math.ceil(visualCharLength(segment.trim()) / charsPerLine)),
      0
    );
}

function estimateItemHeightMm(
  item: CalculatedDocumentItem,
  spec: PrintLayoutSpec,
  showImeiOnDocument: boolean
): number {
  const isNarrowWidth = spec.panelWidthMm <= 160;
  // ~92mm description column (47% of 197mm printable width) fits ~56 visual Thai chars at 11pt
  const descCharsPerLine = isNarrowWidth ? 26 : 56;
  const descLines = Math.max(1, countWrappedLines(item.description, descCharsPerLine));
  const lineHeightMm = spec.isHalfPage ? 4.2 : 4.6;
  const rowBasePaddingMm = spec.isHalfPage ? 1.4 : 2.2;

  let deviceHeightMm = 0;
  if (showImeiOnDocument && item.devices && item.devices.length > 0) {
    // 10pt device/IMEI lines inside ~92mm column (~62 visual chars/line)
    const devCharsPerLine = isNarrowWidth ? 32 : 62;
    item.devices.forEach((dev, idx) => {
      const detailLines = formatDeviceDetailLines(dev);
      detailLines.forEach((lineText) => {
        const wrapped = Math.max(1, Math.ceil(visualCharLength(lineText) / devCharsPerLine));
        deviceHeightMm += wrapped * 3.5;
      });
      if (detailLines.length > 0) {
        deviceHeightMm += idx > 0 ? 0.5 : 0.4;
      }
    });
  }

  return rowBasePaddingMm + descLines * lineHeightMm + deviceHeightMm;
}

function estimateHeaderAndMetaMm(doc: FinancialDocument, spec: PrintLayoutSpec): number {
  const isCompactHeight = spec.panelHeightMm <= 155;
  const isNarrowWidth = spec.panelWidthMm <= 160;

  // Dynamic seller header block (14pt legal/shop name + optional alt shop name + address + tax/phone)
  const sellerMainName = (doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName || '').trim();
  const sellerNameCharsPerLine = isNarrowWidth ? 24 : 44;
  const sellerNameLines = Math.max(1, countWrappedLines(sellerMainName, sellerNameCharsPerLine));
  const hasSeparateShopSubline = Boolean(
    doc.sellerSnapshot.legalName &&
      doc.sellerSnapshot.shopName &&
      doc.sellerSnapshot.shopName !== doc.sellerSnapshot.legalName
  );
  const sellerShopSubLines = hasSeparateShopSubline
    ? countWrappedLines(`(ร้าน: ${doc.sellerSnapshot.shopName})`, isNarrowWidth ? 28 : 52)
    : 0;

  const sellerAddrCharsPerLine = isNarrowWidth ? 32 : 68;
  const sellerAddrLines = Math.max(1, countWrappedLines(doc.sellerSnapshot.address, sellerAddrCharsPerLine));

  const branchText =
    doc.sellerSnapshot.branchType === 'HEAD_OFFICE'
      ? 'สำนักงานใหญ่'
      : `สาขา ${doc.sellerSnapshot.branchCode || '00001'}`;
  const taxPhoneCombined = `เลขผู้เสียภาษี: ${doc.sellerSnapshot.taxId || '-'} (${branchText})${
    doc.sellerSnapshot.phone ? ` · โทร: ${doc.sellerSnapshot.phone}` : ''
  }`;
  const sellerTaxPhoneLines = Math.max(
    1,
    countWrappedLines(taxPhoneCombined, isNarrowWidth ? 32 : 70)
  );

  // Title block minimum height (~18mm for badge + h2 + subtitle)
  const sellerBlockHeightMm =
    sellerNameLines * 4.8 +
    sellerShopSubLines * 3.6 +
    sellerAddrLines * 3.6 +
    sellerTaxPhoneLines * 3.6 +
    2.5;
  let mm = Math.max(isCompactHeight ? 18.5 : 22.0, sellerBlockHeightMm);

  if (doc.status === 'CANCELLED' || doc.status === 'REPLACED') {
    mm += 7.5;
  }

  // Buyer + Document metadata block (11pt across printable width)
  const buyerName = doc.buyerSnapshot.companyName || doc.buyerSnapshot.name || '';
  const buyerAddr = doc.buyerSnapshot.address || '';
  const buyerCharsPerLine = isNarrowWidth ? 26 : 56;
  const buyerNameLines = Math.max(1, countWrappedLines(buyerName, buyerCharsPerLine));
  const buyerAddrLines = buyerAddr ? countWrappedLines(buyerAddr, buyerCharsPerLine) : 0;
  const hasBuyerTaxOrPhone = Boolean(doc.buyerSnapshot.taxId || doc.buyerSnapshot.phone);
  const buyerMetaText = [
    doc.buyerSnapshot.taxId ? `เลขผู้เสียภาษี: ${doc.buyerSnapshot.taxId} (สนญ.)` : '',
    doc.buyerSnapshot.phone ? `โทร: ${doc.buyerSnapshot.phone}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const buyerTaxLines = hasBuyerTaxOrPhone
    ? Math.max(1, countWrappedLines(buyerMetaText, buyerCharsPerLine))
    : 0;
  const leftMetaLines = buyerNameLines + buyerAddrLines + buyerTaxLines;

  const hasContract = Boolean(doc.contractNumber && doc.contractNumber.trim() !== '');
  const rightMetaLines = 3 + (hasContract ? 1 : 0) + (doc.referenceDocumentNumber ? 1 : 0);

  const metaLines = Math.max(leftMetaLines, rightMetaLines);
  mm += Math.max(isCompactHeight ? 16.0 : 20, metaLines * (isCompactHeight ? 4.1 : 4.7) + 2.5);

  if (doc.documentType === 'CN' || doc.documentType === 'DN') {
    mm += 9.5;
  }

  // Table header row (11pt)
  mm += isCompactHeight ? 6.0 : 8.5;
  return mm;
}

function estimateTotalsAndSignaturesMm(
  doc: FinancialDocument,
  spec: PrintLayoutSpec,
  settings: Pick<ShopSettings, 'showSignatureBlocks' | 'templateFooterNote'>
): number {
  const isCompactHeight = spec.panelHeightMm <= 155;
  // Totals block (11pt VAT rows + 14pt Grand Total)
  let mm = isCompactHeight ? 18.5 : 23.5;
  if (doc.totalDiscountSatang > 0) mm += 4.2;
  if (doc.outstandingSatang > 0) mm += 4.2;
  if (doc.notes && doc.notes.trim()) {
    const noteLines = Math.max(
      1,
      countWrappedLines(doc.notes, spec.panelWidthMm <= 160 ? 30 : 54)
    );
    mm += noteLines * 3.8;
  }
  if (settings.showSignatureBlocks) {
    // 10.5pt title + signature space + 10pt date/wrapped company name
    mm += isCompactHeight ? 14.5 : 21;
  }
  return mm;
}

/**
 * Deterministic pagination shared identically across Print Preview, Native Print, and PDF Engine.
 * Guarantees totals, VAT, buyer info, and contract number are never clipped or hidden when content
 * exceeds a half-page slot (210 x 148.5 mm).
 */
export function paginateDocumentForLayout(
  doc: FinancialDocument,
  layout: PrintLayoutMode,
  settings: Pick<ShopSettings, 'showImeiOnDocument' | 'showSignatureBlocks' | 'templateFooterNote'>
): DocumentPageSlice[] {
  const spec = PRINT_LAYOUT_SPECS[layout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const items = doc.items || [];

  const usablePanelHeightMm =
    spec.panelHeightMm - spec.printablePaddingMm.top - spec.printablePaddingMm.bottom;

  // Safety buffer prevents Chromium/Windows Thai font metric differences from spilling past 148.5mm
  const safeHeightMm = usablePanelHeightMm - 3.0;

  const firstPageHeaderMm = estimateHeaderAndMetaMm(doc, spec);
  const continuationHeaderMm = spec.panelHeightMm <= 155 ? 16 : 26;
  const totalsAndSigMm = estimateTotalsAndSignaturesMm(doc, spec, settings);
  const continuationFooterNoticeMm = 6.5;

  if (items.length === 0) {
    return [
      {
        pageIndex: 0,
        totalPages: 1,
        items: [],
        startItemNumber: 1,
        showTotalsAndSignatures: true,
        showContinuationNotice: false,
      },
    ];
  }

  const itemHeights = items.map((item) =>
    estimateItemHeightMm(item, spec, settings.showImeiOnDocument)
  );
  const totalItemsHeightMm = itemHeights.reduce((acc, h) => acc + h, 0);

  if (firstPageHeaderMm + totalItemsHeightMm + totalsAndSigMm <= safeHeightMm) {
    return [
      {
        pageIndex: 0,
        totalPages: 1,
        items,
        startItemNumber: 1,
        showTotalsAndSignatures: true,
        showContinuationNotice: false,
      },
    ];
  }

  const chunks: Array<{ items: CalculatedDocumentItem[]; startItemNumber: number }> = [];
  let cursor = 0;
  while (cursor < items.length) {
    const isFirst = chunks.length === 0;
    const headerBudget = isFirst ? firstPageHeaderMm : continuationHeaderMm;
    const remainingHeightAfterCursor = itemHeights
      .slice(cursor)
      .reduce((acc, h) => acc + h, 0);

    if (headerBudget + remainingHeightAfterCursor + totalsAndSigMm <= safeHeightMm) {
      chunks.push({
        items: items.slice(cursor),
        startItemNumber: cursor + 1,
      });
      cursor = items.length;
      break;
    }

    const maxItemsBodyMm = Math.max(12, safeHeightMm - headerBudget - continuationFooterNoticeMm);
    let usedMm = 0;
    let takeCount = 0;
    while (cursor + takeCount < items.length) {
      const nextH = itemHeights[cursor + takeCount];
      if (takeCount > 0 && usedMm + nextH > maxItemsBodyMm) {
        break;
      }
      usedMm += nextH;
      takeCount += 1;
    }

    if (takeCount === 0) takeCount = 1;
    chunks.push({
      items: items.slice(cursor, cursor + takeCount),
      startItemNumber: cursor + 1,
    });
    cursor += takeCount;
  }

  if (chunks.length > 0) {
    const lastChunk = chunks[chunks.length - 1];
    const lastHeaderMm = chunks.length === 1 ? firstPageHeaderMm : continuationHeaderMm;
    const lastItemsMm = lastChunk.items.reduce(
      (acc, it) => acc + estimateItemHeightMm(it, spec, settings.showImeiOnDocument),
      0
    );
    if (lastHeaderMm + lastItemsMm + totalsAndSigMm > safeHeightMm && lastChunk.items.length > 1) {
      const overflowItem = lastChunk.items.pop()!;
      chunks.push({
        items: [overflowItem],
        startItemNumber: items.length,
      });
    }
  }

  const totalPages = chunks.length;
  return chunks.map((chunk, idx) => ({
    pageIndex: idx,
    totalPages,
    items: chunk.items,
    startItemNumber: chunk.startItemNumber,
    showTotalsAndSignatures: idx === totalPages - 1,
    showContinuationNotice: idx < totalPages - 1,
  }));
}

/**
 * Deterministic A4 sheet planner supporting single documents and multi-document bulk batches.
 * Guarantees:
 * - Preserves exact document order and snapshot integrity (no new docs or sequence changes).
 * - Under A4_PORTRAIT_TWO_DOCS_PER_SHEET: pairs Top=slot[0], Bottom=slot[1] sequentially across sheets;
 *   if a document overflows onto multiple half-pages, each slice consumes one half-page slot without
 *   clipping or overlapping the next document; odd total slots leave the final bottom half blank.
 */
export function planSheetsForDocuments(
  docs: FinancialDocument[],
  layout: PrintLayoutMode,
  settings: Pick<ShopSettings, 'showImeiOnDocument' | 'showSignatureBlocks' | 'templateFooterNote'>,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL'
): PlannedSheet[] {
  const spec = PRINT_LAYOUT_SPECS[layout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  if (!docs || docs.length === 0) return [];

  if (layout === 'A4_PORTRAIT_TWO_DOCS_PER_SHEET') {
    const flattenedSlots: PlannedSheetSlot[] = [];
    for (const doc of docs) {
      const slices = paginateDocumentForLayout(doc, layout, settings);
      for (const slice of slices) {
        flattenedSlots.push({ doc, slice, copyMode });
      }
    }

    const sheets: PlannedSheet[] = [];
    for (let i = 0; i < flattenedSlots.length; i += 2) {
      sheets.push({
        sheetIndex: sheets.length,
        layout,
        spec,
        kind: 'VERTICAL_SPLIT',
        topOrLeftSlot: flattenedSlots[i],
        bottomOrRightSlot: flattenedSlots[i + 1] || null,
      });
    }
    return sheets;
  }

  const sheets: PlannedSheet[] = [];
  for (const doc of docs) {
    const slices = paginateDocumentForLayout(doc, layout, settings);
    for (const slice of slices) {
      if (spec.splitDirection === 'VERTICAL_TOP_BOTTOM') {
        sheets.push({
          sheetIndex: sheets.length,
          layout,
          spec,
          kind: 'VERTICAL_SPLIT',
          topOrLeftSlot:
            spec.activeSide === 'BOTTOM'
              ? null
              : { doc, slice, copyMode: spec.isDualCopy ? 'ORIGINAL' : copyMode },
          bottomOrRightSlot:
            spec.activeSide === 'TOP'
              ? null
              : { doc, slice, copyMode: spec.isDualCopy ? 'COPY' : copyMode },
        });
      } else if (spec.splitDirection === 'HORIZONTAL_LEFT_RIGHT') {
        sheets.push({
          sheetIndex: sheets.length,
          layout,
          spec,
          kind: 'HORIZONTAL_SPLIT',
          topOrLeftSlot:
            spec.activeSide === 'RIGHT'
              ? null
              : { doc, slice, copyMode: spec.isDualCopy ? 'ORIGINAL' : copyMode },
          bottomOrRightSlot:
            spec.activeSide === 'LEFT'
              ? null
              : { doc, slice, copyMode: spec.isDualCopy ? 'COPY' : copyMode },
        });
      } else {
        sheets.push({
          sheetIndex: sheets.length,
          layout,
          spec,
          kind: 'SINGLE_FULL',
          topOrLeftSlot: { doc, slice, copyMode },
          bottomOrRightSlot: null,
        });
      }
    }
  }

  return sheets;
}
