import {
  CalculatedDocumentItem,
  FinancialDocument,
  PrintLayoutMode,
  ShopSettings,
} from '../types/minitax';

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

function estimateItemHeightMm(
  item: CalculatedDocumentItem,
  spec: PrintLayoutSpec,
  showImeiOnDocument: boolean
): number {
  const isNarrowWidth = spec.panelWidthMm <= 160;
  // ~95mm description column (48% of 197mm printable width) fits ~52 Thai chars at 11pt
  const descCharsPerLine = isNarrowWidth ? 26 : 52;
  const descLines = Math.max(
    1,
    Math.ceil((item.description || '').trim().length / descCharsPerLine)
  );
  const lineHeightMm = spec.isHalfPage ? 4.4 : 4.8;
  const rowBasePaddingMm = spec.isHalfPage ? 1.4 : 2.2;

  let deviceHeightMm = 0;
  if (showImeiOnDocument && item.devices && item.devices.length > 0) {
    // 10pt IMEI/detail line inside ~95mm column (~58 chars/line)
    const devCharsPerLine = isNarrowWidth ? 32 : 58;
    item.devices.forEach((dev) => {
      const devLineText = [
        dev.brand,
        dev.model,
        dev.storageCapacity,
        dev.color,
        dev.imei1 ? `IMEI:${dev.imei1}` : '',
        dev.imei2 ? `IMEI2:${dev.imei2}` : '',
        dev.serialNumber ? `S/N:${dev.serialNumber}` : '',
        dev.warrantyPeriod ? `(${dev.warrantyPeriod})` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const wrappedDevLines = Math.max(1, Math.ceil(devLineText.length / devCharsPerLine));
      deviceHeightMm += wrappedDevLines * 3.7 + 0.3;
    });
  }

  return rowBasePaddingMm + descLines * lineHeightMm + deviceHeightMm;
}

function estimateHeaderAndMetaMm(doc: FinancialDocument, spec: PrintLayoutSpec): number {
  const isCompactHeight = spec.panelHeightMm <= 155;
  const isNarrowWidth = spec.panelWidthMm <= 160;

  // Shop header (14pt name + 11pt address + 11pt tax/phone; right title 16pt)
  let mm = isCompactHeight ? 18.5 : 23;
  const sellerAddrCharsPerLine = isNarrowWidth ? 30 : 58;
  const sellerAddrLines = Math.max(
    1,
    Math.ceil((doc.sellerSnapshot.address || '').trim().length / sellerAddrCharsPerLine)
  );
  if (sellerAddrLines > 1) {
    mm += (sellerAddrLines - 1) * 4.0;
  }

  if (doc.status === 'CANCELLED' || doc.status === 'REPLACED') {
    mm += 7.5;
  }

  // Buyer + Document metadata block (11pt across 197mm full printable width)
  const buyerName = doc.buyerSnapshot.companyName || doc.buyerSnapshot.name || '';
  const buyerAddr = doc.buyerSnapshot.address || '';
  const buyerCharsPerLine = isNarrowWidth ? 26 : 56;
  const buyerNameLines = Math.max(1, Math.ceil(buyerName.length / buyerCharsPerLine));
  const buyerAddrLines = buyerAddr ? Math.ceil(buyerAddr.length / buyerCharsPerLine) : 0;
  const hasBuyerTaxOrPhone = Boolean(doc.buyerSnapshot.taxId || doc.buyerSnapshot.phone);
  const leftMetaLines = buyerNameLines + buyerAddrLines + (hasBuyerTaxOrPhone ? 1 : 0);

  const hasContract = Boolean(doc.contractNumber && doc.contractNumber.trim() !== '');
  const rightMetaLines = 3 + (hasContract ? 1 : 0) + (doc.referenceDocumentNumber ? 1 : 0);

  const metaLines = Math.max(leftMetaLines, rightMetaLines);
  mm += Math.max(isCompactHeight ? 16.5 : 20, metaLines * (isCompactHeight ? 4.3 : 4.8) + 2.5);

  if (doc.documentType === 'CN' || doc.documentType === 'DN') {
    mm += 9.5;
  }

  // Table header row (11pt)
  mm += isCompactHeight ? 6.8 : 8.2;
  return mm;
}

function estimateTotalsAndSignaturesMm(
  doc: FinancialDocument,
  spec: PrintLayoutSpec,
  settings: Pick<ShopSettings, 'showSignatureBlocks' | 'templateFooterNote'>
): number {
  const isCompactHeight = spec.panelHeightMm <= 155;
  // Totals block (11pt VAT rows + 14pt Grand Total)
  let mm = isCompactHeight ? 18.5 : 23;
  if (doc.totalDiscountSatang > 0) mm += 4.3;
  if (doc.outstandingSatang > 0) mm += 4.3;
  if (doc.notes && doc.notes.trim()) {
    const noteLines = Math.max(
      1,
      Math.ceil(doc.notes.trim().length / (spec.panelWidthMm <= 160 ? 28 : 50))
    );
    mm += noteLines * 4.0;
  }
  if (settings.templateFooterNote && settings.templateFooterNote.trim()) {
    const footLines = Math.max(
      1,
      Math.ceil(settings.templateFooterNote.trim().length / (spec.panelWidthMm <= 160 ? 32 : 56))
    );
    mm += footLines * 3.6;
  }
  if (settings.showSignatureBlocks) {
    // 10.5pt title + signature space + 10pt date
    mm += isCompactHeight ? 13.5 : 20;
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
