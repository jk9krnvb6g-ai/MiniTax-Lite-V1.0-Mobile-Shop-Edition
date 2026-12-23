import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  BackupManifest,
  FinancialDocument,
  PrintLayoutMode,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatTaxPeriodThai,
  satangToBaht,
} from './finance';
import { MINITAX_APP_VERSION, MINITAX_BUILD_REVISION, sha256Hex } from './maintenance';
import { DOCUMENT_TYPE_LABELS_TH } from './documentLabels';
import {
  decodeBase64ToUint8Array,
  encodeUint8ArrayToBase64,
  generateDocumentPdfBytes,
  getCanonicalPdfRelativePath,
  isDesktopPdfEngineAvailable,
  triggerBlobDownloadInBrowser,
} from './pdfEngine';
import { DEFAULT_PRINT_LAYOUT } from './printLayout';
import {
  aggregateTopCustomers,
  aggregateTopProducts,
  inferItemBrand,
} from './analyticsFilter';
import {
  renderNetVatEstimateReportPdfBytes,
  renderPurchaseVatReportPdfBytes,
  renderSalesSummaryReportPdfBytes,
  renderSalesVatReportPdfBytes,
} from './reportEngine';

/**
 * Neutralize Spreadsheet Formula Injection (CWE-1236) for user-entered text cells.
 */
export function sanitizeExcelTextCell(value: unknown): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (!s) return '';
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: 'FF0F172A' } },
  bottom: { style: 'double', color: { argb: 'FF0F172A' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

function colIndexToLetter(index1Based: number): string {
  let n = index1Based;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function setupStyledSheetHeader(params: {
  ws: ExcelJS.Worksheet;
  title: string;
  settings: ShopSettings;
  periodLabel: string;
  columnHeaders: string[];
  colWidths: number[];
  orientation?: 'landscape' | 'portrait';
}): number {
  const { ws, title, settings, periodLabel, columnHeaders, colWidths, orientation = 'landscape' } = params;
  const colCount = columnHeaders.length;
  const lastCol = colIndexToLetter(colCount);
  const exportedAt = new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  const branchText =
    settings.branchType === 'HEAD_OFFICE'
      ? 'สำนักงานใหญ่ (00000)'
      : `สาขาที่ ${settings.branchCode || '00001'}`;

  colWidths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  const r1 = ws.addRow([sanitizeExcelTextCell(`${title} — ${settings.legalName || settings.shopName}`)]);
  ws.mergeCells(`A1:${lastCol}1`);
  r1.getCell(1).font = { name: 'Tahoma', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  r1.height = 24;

  const r2 = ws.addRow([
    sanitizeExcelTextCell(
      `เลขประจำตัวผู้เสียภาษีอากร: ${settings.taxId || '-'} · ${branchText}${
        settings.phone ? ` · โทร: ${settings.phone}` : ''
      }`
    ),
  ]);
  ws.mergeCells(`A2:${lastCol}2`);
  r2.getCell(1).font = { name: 'Tahoma', size: 9.5, color: { argb: 'FF334155' } };

  const r3 = ws.addRow([
    sanitizeExcelTextCell(`ช่วงเวลา: ${periodLabel} · วันที่ส่งออก: ${exportedAt}`),
  ]);
  ws.mergeCells(`A3:${lastCol}3`);
  r3.getCell(1).font = { name: 'Tahoma', size: 9, color: { argb: 'FF475569' } };

  ws.addRow([]);

  const headerRow = ws.addRow(columnHeaders);
  const headerRowIdx = headerRow.number;
  headerRow.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = headerRow.getCell(c);
    cell.font = { name: 'Tahoma', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = THIN_BORDER;
  }

  ws.views = [{ state: 'frozen', ySplit: headerRowIdx }];
  ws.autoFilter = `A${headerRowIdx}:${lastCol}${headerRowIdx}`;
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `${headerRowIdx}:${headerRowIdx}`,
    margins: { left: 0.35, right: 0.35, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  };
  return headerRowIdx;
}

function applyDataRowStyle(
  row: ExcelJS.Row,
  colCount: number,
  isAlt: boolean,
  options?: {
    textCols?: number[];
    currencyCols?: number[];
    intCols?: number[];
    centerCols?: number[];
  }
) {
  row.height = 20;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Tahoma', size: 9.5, color: { argb: 'FF0F172A' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isAlt ? 'FFF8FAFC' : 'FFFFFFFF' },
    };
    cell.border = THIN_BORDER;
    cell.alignment = {
      vertical: 'middle',
      horizontal: options?.centerCols?.includes(c)
        ? 'center'
        : options?.currencyCols?.includes(c) || options?.intCols?.includes(c)
        ? 'right'
        : 'left',
      wrapText: true,
    };
    if (options?.textCols?.includes(c)) {
      cell.numFmt = '@';
    } else if (options?.currencyCols?.includes(c)) {
      cell.numFmt = '#,##0.00';
    } else if (options?.intCols?.includes(c)) {
      cell.numFmt = '#,##0';
    }
  }
}

function applyTotalRowStyle(row: ExcelJS.Row, colCount: number, currencyCols: number[] = [], intCols: number[] = []) {
  row.height = 23;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Tahoma', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    cell.border = TOTAL_BORDER;
    cell.alignment = {
      vertical: 'middle',
      horizontal: currencyCols.includes(c) || intCols.includes(c) ? 'right' : 'left',
      wrapText: true,
    };
    if (currencyCols.includes(c)) {
      cell.numFmt = '#,##0.00';
    } else if (intCols.includes(c)) {
      cell.numFmt = '#,##0';
    }
  }
}

function finalizePrintArea(ws: ExcelJS.Worksheet, colCount: number) {
  const lastCol = colIndexToLetter(colCount);
  ws.pageSetup.printArea = `A1:${lastCol}${Math.max(1, ws.rowCount)}`;
}

function docStatusLabelTh(doc: FinancialDocument): string {
  const base =
    doc.status === 'ISSUED'
      ? 'ปกติ'
      : doc.status === 'CANCELLED'
      ? 'ยกเลิก'
      : doc.status === 'REPLACED'
      ? 'ออกแทนแล้ว'
      : 'ร่าง';
  return doc.isDeleted ? `${base} (ซ่อน)` : base;
}

/**
 * 1. Dedicated Sales Summary Workbook (6 worksheets separating doc-level and item-level rows!)
 */
export async function generateSalesSummaryWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  wb.created = new Date();

  const nonDraft = documents.filter((d) => d.status !== 'DRAFT');
  const metrics = aggregateSalesAndVatMetrics(nonDraft);

  // Sheet 1: สรุปยอดขาย
  const wsSummary = wb.addWorksheet('สรุปยอดขาย');
  setupStyledSheetHeader({
    ws: wsSummary,
    title: 'สรุปยอดขาย',
    settings,
    periodLabel,
    columnHeaders: ['รายการสรุป', 'จำนวน (ฉบับ/รายการ)', 'จำนวนเงิน (บาท)'],
    colWidths: [42, 22, 22],
    orientation: 'portrait',
  });
  const summaryRows: Array<[string, number, number | string]> = [
    ['ยอดขายรวมภาษีสุทธิ (Gross Sales)', metrics.activeIssuedCount, satangToBaht(metrics.grossSalesSatang)],
    ['มูลค่าสินค้า/บริการก่อน VAT', metrics.activeIssuedCount, satangToBaht(metrics.salesExclVatSatang)],
    ['ภาษีขาย (Output VAT)', nonDraft.filter((d) => d.status === 'ISSUED' && d.recognizesOutputVat).length, satangToBaht(metrics.outputVatSatang)],
    ['ภาษีขายจากใบลดหนี้ (CN หักออก)', nonDraft.filter((d) => d.status === 'ISSUED' && d.documentType === 'CN').length, -satangToBaht(metrics.creditNoteVatSatang)],
    ['ภาษีขายจากใบเพิ่มหนี้ (DN บวกเพิ่ม)', nonDraft.filter((d) => d.status === 'ISSUED' && d.documentType === 'DN').length, satangToBaht(metrics.debitNoteVatSatang)],
    ['เอกสารปกติ (รวมเอกสารปกติที่ซ่อน)', metrics.activeIssuedCount, ''],
    ['เอกสารยกเลิก (ไม่นับในยอดขาย)', metrics.cancelledCount, ''],
    ['เอกสารที่ซ่อน (Soft Delete)', nonDraft.filter((d) => d.isDeleted).length, ''],
    ['เอกสารออกแทนแล้ว (ไม่นับซ้ำ)', nonDraft.filter((d) => d.status === 'REPLACED').length, ''],
  ];
  summaryRows.forEach((vals, idx) => {
    const r = wsSummary.addRow(vals);
    applyDataRowStyle(r, 3, idx % 2 === 1, { intCols: [2], currencyCols: typeof vals[2] === 'number' ? [3] : [] });
  });
  finalizePrintArea(wsSummary, 3);

  // Sheet 2: รายละเอียดเอกสาร (1 row per document — no double counting!)
  const wsDocs = wb.addWorksheet('รายละเอียดเอกสาร');
  const docHeaders = [
    'ลำดับ',
    'วันที่ออก',
    'เลขที่เอกสาร',
    'ประเภท',
    'เลขสัญญา',
    'ชื่อลูกค้า',
    'เลขผู้เสียภาษี',
    'เบอร์โทร',
    'รหัสสาขา',
    'วิธีชำระเงิน',
    'ก่อน VAT (บาท)',
    'VAT (บาท)',
    'ยอดสุทธิ (บาท)',
    'สถานะ',
    'นับเป็นยอดขาย',
  ];
  setupStyledSheetHeader({
    ws: wsDocs,
    title: 'รายละเอียดเอกสารยอดขาย',
    settings,
    periodLabel,
    columnHeaders: docHeaders,
    colWidths: [7, 13, 18, 17, 15, 26, 17, 14, 11, 14, 15, 13, 16, 14, 14],
    orientation: 'landscape',
  });
  nonDraft.forEach((doc, idx) => {
    const isActive = doc.status === 'ISSUED';
    const sign = doc.documentType === 'CN' ? -1 : 1;
    const counts = isActive && (doc.documentType === 'CN' || doc.documentType === 'DN' || doc.countsAsPrimarySale);
    const r = wsDocs.addRow([
      idx + 1,
      formatBuddhistDate(doc.issueDate),
      sanitizeExcelTextCell(doc.documentNumber),
      sanitizeExcelTextCell(DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType),
      sanitizeExcelTextCell(doc.contractNumber || ''),
      sanitizeExcelTextCell(doc.buyerSnapshot.name || ''),
      sanitizeExcelTextCell(doc.buyerSnapshot.taxId || ''),
      sanitizeExcelTextCell(doc.buyerSnapshot.phone || ''),
      sanitizeExcelTextCell(doc.buyerSnapshot.branchType === 'HEAD_OFFICE' ? '00000' : doc.buyerSnapshot.branchCode || ''),
      sanitizeExcelTextCell(doc.paymentMethod),
      counts ? satangToBaht(doc.totalBeforeVatSatang * sign) : 0,
      isActive && doc.recognizesOutputVat ? satangToBaht(doc.vatAmountSatang * sign) : 0,
      counts ? satangToBaht(doc.grandTotalSatang * sign) : 0,
      sanitizeExcelTextCell(docStatusLabelTh(doc)),
      counts ? 'ใช่' : 'ไม่นับ',
    ]);
    applyDataRowStyle(r, docHeaders.length, idx % 2 === 1, {
      centerCols: [1, 2, 9, 14, 15],
      textCols: [3, 5, 7, 8, 9],
      currencyCols: [11, 12, 13],
    });
  });
  const docTotalRow = wsDocs.addRow([
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'รวมสุทธิตามตัวกรอง',
    satangToBaht(metrics.salesExclVatSatang),
    satangToBaht(metrics.outputVatSatang),
    satangToBaht(metrics.grossSalesSatang),
    '',
    '',
  ]);
  applyTotalRowStyle(docTotalRow, docHeaders.length, [11, 12, 13]);
  finalizePrintArea(wsDocs, docHeaders.length);

  // Sheet 3: รายละเอียดสินค้า (Item-level with IMEI/Serial as Text)
  const wsItems = wb.addWorksheet('รายละเอียดสินค้า');
  const itemHeaders = [
    'ลำดับ',
    'วันที่ออก',
    'เลขที่เอกสาร',
    'เลขสัญญา',
    'สินค้า / บริการ',
    'ยี่ห้อ',
    'รุ่น',
    'RAM',
    'ความจุ',
    'สี',
    'IMEI 1',
    'IMEI 2',
    'Serial Number',
    'รับประกัน',
    'จำนวน',
    'ราคา/หน่วย (บาท)',
    'รวมรายการ (บาท)',
    'สถานะเอกสาร',
  ];
  setupStyledSheetHeader({
    ws: wsItems,
    title: 'รายละเอียดสินค้าและหมายเลขเครื่อง (แยกระดับรายการ ไม่รวมซ้ำกับสรุปบิล)',
    settings,
    periodLabel,
    columnHeaders: itemHeaders,
    colWidths: [7, 13, 18, 15, 26, 13, 18, 9, 10, 11, 19, 19, 18, 16, 8, 14, 15, 13],
    orientation: 'landscape',
  });
  let itemIdx = 0;
  let totalItemQty = 0;
  let totalItemAmountSatang = 0;
  nonDraft.forEach((doc) => {
    const isActive = doc.status === 'ISSUED';
    const counts = isActive && (doc.documentType === 'CN' || doc.documentType === 'DN' || doc.countsAsPrimarySale);
    const sign = doc.documentType === 'CN' ? -1 : 1;
    (doc.items || []).forEach((item) => {
      const devices = item.devices && item.devices.length > 0 ? item.devices : [null];
      devices.forEach((dev, dIdx) => {
        itemIdx++;
        const qty = dIdx === 0 ? item.quantity : 0;
        const lineAmt = dIdx === 0 && counts ? item.lineGrandTotalSatang * sign : 0;
        totalItemQty += counts ? qty * sign : 0;
        totalItemAmountSatang += lineAmt;
        const r = wsItems.addRow([
          itemIdx,
          formatBuddhistDate(doc.issueDate),
          sanitizeExcelTextCell(doc.documentNumber),
          sanitizeExcelTextCell(doc.contractNumber || ''),
          sanitizeExcelTextCell(item.description || ''),
          sanitizeExcelTextCell(dev?.brand || inferItemBrand(item)),
          sanitizeExcelTextCell(dev?.model || ''),
          sanitizeExcelTextCell(dev?.ram || ''),
          sanitizeExcelTextCell(dev?.storageCapacity || ''),
          sanitizeExcelTextCell(dev?.color || ''),
          sanitizeExcelTextCell(dev?.imei1 || ''),
          sanitizeExcelTextCell(dev?.imei2 || ''),
          sanitizeExcelTextCell(dev?.serialNumber || ''),
          sanitizeExcelTextCell(dev?.warrantyPeriod || ''),
          dIdx === 0 ? item.quantity : '',
          dIdx === 0 ? satangToBaht(item.unitPriceSatang) : '',
          dIdx === 0 ? satangToBaht(counts ? item.lineGrandTotalSatang * sign : 0) : '',
          sanitizeExcelTextCell(docStatusLabelTh(doc)),
        ]);
        applyDataRowStyle(r, itemHeaders.length, itemIdx % 2 === 0, {
          centerCols: [1, 2, 18],
          textCols: [3, 4, 11, 12, 13],
          intCols: [15],
          currencyCols: [16, 17],
        });
      });
    });
  });
  const itemTotalRow = wsItems.addRow([
    '', '', '', '', '', '', '', '', '', '', '', '', '', 'รวม (เฉพาะเอกสารปกติ)', totalItemQty, '', satangToBaht(totalItemAmountSatang), '',
  ]);
  applyTotalRowStyle(itemTotalRow, itemHeaders.length, [17], [15]);
  finalizePrintArea(wsItems, itemHeaders.length);

  // Sheet 4: สรุปตามลูกค้า
  const wsCust = wb.addWorksheet('สรุปตามลูกค้า');
  setupStyledSheetHeader({
    ws: wsCust,
    title: 'สรุปยอดขายตามลูกค้า',
    settings,
    periodLabel,
    columnHeaders: ['อันดับ', 'ชื่อลูกค้า', 'เบอร์โทร', 'จำนวนบิล', 'ยอดซื้อสุทธิ (บาท)'],
    colWidths: [9, 34, 16, 14, 18],
    orientation: 'portrait',
  });
  const topCustomers = aggregateTopCustomers(nonDraft, 10000);
  topCustomers.forEach((c, idx) => {
    const r = wsCust.addRow([
      idx + 1,
      sanitizeExcelTextCell(c.name),
      sanitizeExcelTextCell(c.phone || ''),
      c.docCount,
      satangToBaht(c.totalSatang),
    ]);
    applyDataRowStyle(r, 5, idx % 2 === 1, { centerCols: [1], textCols: [3], intCols: [4], currencyCols: [5] });
  });
  const custTotal = wsCust.addRow([
    '', 'รวมทั้งสิ้น', '', topCustomers.reduce((s, c) => s + c.docCount, 0), satangToBaht(topCustomers.reduce((s, c) => s + c.totalSatang, 0)),
  ]);
  applyTotalRowStyle(custTotal, 5, [5], [4]);
  finalizePrintArea(wsCust, 5);

  // Sheet 5: สรุปตามสินค้า
  const wsProd = wb.addWorksheet('สรุปตามสินค้า');
  setupStyledSheetHeader({
    ws: wsProd,
    title: 'สรุปยอดขายตามสินค้า',
    settings,
    periodLabel,
    columnHeaders: ['อันดับ', 'สินค้า / บริการ', 'ยี่ห้อ', 'จำนวน (ชิ้น)', 'จำนวนบิล', 'ยอดขายสุทธิ (บาท)'],
    colWidths: [9, 38, 16, 14, 14, 18],
    orientation: 'portrait',
  });
  const topProducts = aggregateTopProducts(nonDraft, 10000);
  topProducts.forEach((p, idx) => {
    const r = wsProd.addRow([
      idx + 1,
      sanitizeExcelTextCell(p.name),
      sanitizeExcelTextCell(p.brand || ''),
      p.qty,
      p.docCount,
      satangToBaht(p.totalSatang),
    ]);
    applyDataRowStyle(r, 6, idx % 2 === 1, { centerCols: [1], intCols: [4, 5], currencyCols: [6] });
  });
  const prodTotal = wsProd.addRow([
    '', 'รวมทั้งสิ้น', '', topProducts.reduce((s, p) => s + p.qty, 0), '', satangToBaht(topProducts.reduce((s, p) => s + p.totalSatang, 0)),
  ]);
  applyTotalRowStyle(prodTotal, 6, [6], [4]);
  finalizePrintArea(wsProd, 6);

  // Sheet 6: เอกสารยกเลิกและรายการปรับปรุง
  const wsAdj = wb.addWorksheet('เอกสารยกเลิกและปรับปรุง');
  const adjHeaders = [
    'ลำดับ',
    'วันที่ออก',
    'เลขที่เอกสาร',
    'ประเภท',
    'สถานะ',
    'ลูกค้า',
    'ยอดเอกสารเดิม (บาท)',
    'VAT (บาท)',
    'อ้างอิงเอกสารเดิม',
    'เหตุผล / หมายเหตุ',
  ];
  setupStyledSheetHeader({
    ws: wsAdj,
    title: 'เอกสารยกเลิก ออกแทนที่ ซ่อน และรายการปรับปรุง (CN/DN)',
    settings,
    periodLabel,
    columnHeaders: adjHeaders,
    colWidths: [7, 13, 18, 17, 16, 24, 17, 13, 18, 32],
    orientation: 'landscape',
  });
  const adjDocs = nonDraft.filter(
    (d) =>
      d.status === 'CANCELLED' ||
      d.status === 'REPLACED' ||
      Boolean(d.isDeleted) ||
      d.documentType === 'CN' ||
      d.documentType === 'DN'
  );
  adjDocs.forEach((doc, idx) => {
    const r = wsAdj.addRow([
      idx + 1,
      formatBuddhistDate(doc.issueDate),
      sanitizeExcelTextCell(doc.documentNumber),
      sanitizeExcelTextCell(DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType),
      sanitizeExcelTextCell(docStatusLabelTh(doc)),
      sanitizeExcelTextCell(doc.buyerSnapshot.name || ''),
      satangToBaht(doc.grandTotalSatang),
      satangToBaht(doc.vatAmountSatang),
      sanitizeExcelTextCell(doc.referenceDocumentNumber || doc.replacedByDocumentNumber || ''),
      sanitizeExcelTextCell(doc.cancellationReason || doc.deletedReason || doc.adjustmentReason || ''),
    ]);
    applyDataRowStyle(r, adjHeaders.length, idx % 2 === 1, {
      centerCols: [1, 2, 5],
      textCols: [3, 9],
      currencyCols: [7, 8],
    });
  });
  finalizePrintArea(wsAdj, adjHeaders.length);

  return await wb.xlsx.writeBuffer();
}

/**
 * 2. Sales VAT Report (รายงานภาษีขาย) as styled ExcelJS Buffer
 */
export async function generateSalesVatWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  wb.created = new Date();

  const ws = wb.addWorksheet('รายงานภาษีขาย');
  const headers = [
    'ลำดับ',
    'วัน/เดือน/ปี',
    'เลขที่ใบกำกับภาษี',
    'ประเภท',
    'เลขที่สัญญา',
    'ชื่อผู้ซื้อสินค้า/ผู้รับบริการ',
    'เลขผู้เสียภาษีผู้ซื้อ',
    'สถานประกอบการ',
    'มูลค่าสินค้า/บริการ (บาท)',
    'ภาษีมูลค่าเพิ่ม (บาท)',
    'ยอดรวมทั้งสิ้น (บาท)',
    'สถานะ',
  ];
  setupStyledSheetHeader({
    ws,
    title: 'รายงานภาษีขาย',
    settings,
    periodLabel,
    columnHeaders: headers,
    colWidths: [7, 13, 18, 17, 15, 28, 17, 14, 17, 15, 17, 14],
    orientation: 'landscape',
  });

  const vatDocs = documents.filter(
    (d) =>
      d.status !== 'DRAFT' &&
      ['TAX', 'STAX', 'TR', 'CN', 'DN'].includes(d.documentType) &&
      d.recognizesOutputVat
  );

  let totalBaseSatang = 0;
  let totalVatSatang = 0;
  let totalGrandSatang = 0;

  vatDocs.forEach((doc, idx) => {
    const sign = doc.documentType === 'CN' ? -1 : 1;
    const isActive = doc.status === 'ISSUED';
    const baseSatang = isActive ? doc.totalBeforeVatSatang * sign : 0;
    const vatSatang = isActive ? doc.vatAmountSatang * sign : 0;
    const grandSatang = isActive ? doc.grandTotalSatang * sign : 0;

    totalBaseSatang += baseSatang;
    totalVatSatang += vatSatang;
    totalGrandSatang += grandSatang;

    const r = ws.addRow([
      idx + 1,
      formatBuddhistDate(doc.taxDate),
      sanitizeExcelTextCell(doc.documentNumber),
      sanitizeExcelTextCell(doc.documentType),
      sanitizeExcelTextCell(doc.contractNumber || ''),
      sanitizeExcelTextCell(
        doc.status === 'CANCELLED' ? `${doc.buyerSnapshot.name} (ยกเลิก)` : doc.buyerSnapshot.name
      ),
      sanitizeExcelTextCell(doc.buyerSnapshot.taxId || ''),
      sanitizeExcelTextCell(
        doc.buyerSnapshot.branchType === 'HEAD_OFFICE' ? '00000' : doc.buyerSnapshot.branchCode || ''
      ),
      satangToBaht(baseSatang),
      satangToBaht(vatSatang),
      satangToBaht(grandSatang),
      sanitizeExcelTextCell(docStatusLabelTh(doc)),
    ]);
    applyDataRowStyle(r, headers.length, idx % 2 === 1, {
      centerCols: [1, 2, 4, 8, 12],
      textCols: [3, 5, 7, 8],
      currencyCols: [9, 10, 11],
    });
  });

  const totRow = ws.addRow([
    '', '', '', '', '', '', '', 'รวมทั้งสิ้น',
    satangToBaht(totalBaseSatang),
    satangToBaht(totalVatSatang),
    satangToBaht(totalGrandSatang),
    '',
  ]);
  applyTotalRowStyle(totRow, headers.length, [9, 10, 11]);
  finalizePrintArea(ws, headers.length);

  return await wb.xlsx.writeBuffer();
}

/**
 * 3. Document Register Workbook (ทะเบียนเอกสารทั้งหมด)
 */
export async function generateDocumentRegisterWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  wb.created = new Date();

  const ws = wb.addWorksheet('ทะเบียนเอกสาร');
  const headers = [
    'ลำดับ',
    'วันที่ออกเอกสาร',
    'เลขที่เอกสาร',
    'ประเภท',
    'เลขที่สัญญา',
    'ลูกค้า',
    'รายการสินค้า / IMEI',
    'วิธีชำระเงิน',
    'ราคาก่อน VAT (บาท)',
    'ภาษีมูลค่าเพิ่ม (บาท)',
    'ยอดรวม (บาท)',
    'สถานะ',
  ];
  setupStyledSheetHeader({
    ws,
    title: 'ทะเบียนเอกสารทั้งหมด',
    settings,
    periodLabel,
    columnHeaders: headers,
    colWidths: [7, 13, 18, 15, 15, 24, 34, 14, 15, 14, 15, 14],
    orientation: 'landscape',
  });

  const nonDraft = documents.filter((d) => d.status !== 'DRAFT');
  nonDraft.forEach((doc, idx) => {
    const itemSummary = doc.items
      .map((it) => {
        const imeis = (it.devices || [])
          .map((dev) => dev.imei1 || dev.serialNumber)
          .filter(Boolean)
          .join('/');
        return imeis ? `${it.description} [IMEI:${imeis}]` : it.description;
      })
      .join(', ');

    const r = ws.addRow([
      idx + 1,
      formatBuddhistDate(doc.issueDate),
      sanitizeExcelTextCell(doc.documentNumber),
      sanitizeExcelTextCell(doc.documentType),
      sanitizeExcelTextCell(doc.contractNumber || ''),
      sanitizeExcelTextCell(doc.buyerSnapshot.name),
      sanitizeExcelTextCell(itemSummary),
      sanitizeExcelTextCell(doc.paymentMethod),
      satangToBaht(doc.totalBeforeVatSatang),
      satangToBaht(doc.vatAmountSatang),
      satangToBaht(doc.grandTotalSatang),
      sanitizeExcelTextCell(docStatusLabelTh(doc)),
    ]);
    applyDataRowStyle(r, headers.length, idx % 2 === 1, {
      centerCols: [1, 2, 4, 12],
      textCols: [3, 5],
      currencyCols: [9, 10, 11],
    });
  });

  const metrics = aggregateSalesAndVatMetrics(nonDraft);
  const totRow = ws.addRow([
    '', '', '', '', '', '', '', 'ยอดปกติสุทธิ',
    satangToBaht(metrics.salesExclVatSatang),
    satangToBaht(metrics.outputVatSatang),
    satangToBaht(metrics.grossSalesSatang),
    '',
  ]);
  applyTotalRowStyle(totRow, headers.length, [9, 10, 11]);
  finalizePrintArea(ws, headers.length);

  return await wb.xlsx.writeBuffer();
}

/**
 * 4. Purchase VAT Report (รายงานภาษีซื้อ)
 */
export async function generatePurchaseVatWorkbookBuffer(
  settings: ShopSettings,
  records: PurchaseVatRecord[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  wb.created = new Date();

  const ws = wb.addWorksheet('รายงานภาษีซื้อ');
  const headers = [
    'ลำดับ',
    'วันที่ใบกำกับภาษี',
    'เลขที่ใบกำกับภาษีซื้อ',
    'ชื่อผู้ขายสินค้า/ผู้ให้บริการ',
    'เลขผู้เสียภาษีผู้ขาย',
    'รหัสสาขา',
    'มูลค่าก่อนภาษี (บาท)',
    'ภาษีซื้อรวม (บาท)',
    'ภาษีซื้อขอคืนได้ (บาท)',
    'ภาษีซื้อต้องห้าม (บาท)',
    'ไฟล์แนบ',
    'หมายเหตุ',
  ];
  setupStyledSheetHeader({
    ws,
    title: 'รายงานภาษีซื้อ',
    settings,
    periodLabel,
    columnHeaders: headers,
    colWidths: [7, 13, 18, 28, 17, 10, 16, 15, 16, 16, 12, 24],
    orientation: 'landscape',
  });

  let sumBase = 0;
  let sumVat = 0;
  let sumDeductible = 0;
  let sumNonDeductible = 0;

  records.forEach((rec, idx) => {
    sumBase += rec.taxableAmountSatang;
    sumVat += rec.vatAmountSatang;
    sumDeductible += rec.deductibleVatSatang;
    sumNonDeductible += rec.nonDeductibleVatSatang;

    const r = ws.addRow([
      idx + 1,
      formatBuddhistDate(rec.invoiceDate),
      sanitizeExcelTextCell(rec.invoiceNumber),
      sanitizeExcelTextCell(rec.supplierName),
      sanitizeExcelTextCell(rec.supplierTaxId || ''),
      sanitizeExcelTextCell(rec.branchType === 'HEAD_OFFICE' ? '00000' : rec.branchCode || ''),
      satangToBaht(rec.taxableAmountSatang),
      satangToBaht(rec.vatAmountSatang),
      satangToBaht(rec.deductibleVatSatang),
      satangToBaht(rec.nonDeductibleVatSatang),
      rec.attachments?.length || 0,
      sanitizeExcelTextCell(rec.notes || ''),
    ]);
    applyDataRowStyle(r, headers.length, idx % 2 === 1, {
      centerCols: [1, 2, 6, 11],
      textCols: [3, 5, 6],
      currencyCols: [7, 8, 9, 10],
      intCols: [11],
    });
  });

  const totRow = ws.addRow([
    '', '', '', '', '', 'รวมทั้งสิ้น',
    satangToBaht(sumBase),
    satangToBaht(sumVat),
    satangToBaht(sumDeductible),
    satangToBaht(sumNonDeductible),
    '', '',
  ]);
  applyTotalRowStyle(totRow, headers.length, [7, 8, 9, 10]);
  finalizePrintArea(ws, headers.length);

  return await wb.xlsx.writeBuffer();
}

/**
 * 5. Cancelled Documents Register (ทะเบียนเอกสารยกเลิก — preserves real original amounts!)
 */
export async function generateCancelledDocsWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  const ws = wb.addWorksheet('ทะเบียนเอกสารยกเลิก');
  const headers = ['ลำดับ', 'วันที่ออก', 'เลขที่เอกสาร', 'ประเภท', 'ลูกค้า', 'ก่อน VAT เดิม', 'VAT เดิม', 'ยอดสุทธิเดิม', 'วันที่ยกเลิก', 'เหตุผลยกเลิก'];
  setupStyledSheetHeader({
    ws,
    title: 'ทะเบียนเอกสารยกเลิก',
    settings,
    periodLabel,
    columnHeaders: headers,
    colWidths: [7, 13, 18, 16, 26, 15, 13, 15, 14, 30],
    orientation: 'landscape',
  });
  const cancelled = documents.filter((d) => d.status === 'CANCELLED');
  cancelled.forEach((doc, idx) => {
    const r = ws.addRow([
      idx + 1,
      formatBuddhistDate(doc.issueDate),
      sanitizeExcelTextCell(doc.documentNumber),
      sanitizeExcelTextCell(DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType),
      sanitizeExcelTextCell(doc.buyerSnapshot.name),
      satangToBaht(doc.totalBeforeVatSatang),
      satangToBaht(doc.vatAmountSatang),
      satangToBaht(doc.grandTotalSatang),
      doc.cancelledAt ? formatBuddhistDate(doc.cancelledAt.slice(0, 10)) : '-',
      sanitizeExcelTextCell(doc.cancellationReason || '-'),
    ]);
    applyDataRowStyle(r, headers.length, idx % 2 === 1, { centerCols: [1, 2, 9], textCols: [3], currencyCols: [6, 7, 8] });
  });
  finalizePrintArea(ws, headers.length);
  return await wb.xlsx.writeBuffer();
}

/**
 * 6. Hidden/Soft-deleted Documents Register (ทะเบียนเอกสารที่ซ่อน)
 */
export async function generateHiddenDocsWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  const ws = wb.addWorksheet('ทะเบียนเอกสารที่ซ่อน');
  const headers = ['ลำดับ', 'วันที่ออก', 'เลขที่เอกสาร', 'ประเภท', 'สถานะจริง', 'ลูกค้า', 'ยอดสุทธิ (บาท)', 'วันที่ซ่อน', 'เหตุผลการซ่อน', 'ผลต่อยอดภาษี'];
  setupStyledSheetHeader({
    ws,
    title: 'ทะเบียนเอกสารที่ซ่อน (Soft Delete)',
    settings,
    periodLabel,
    columnHeaders: headers,
    colWidths: [7, 13, 18, 16, 13, 24, 15, 14, 28, 20],
    orientation: 'landscape',
  });
  const hidden = documents.filter((d) => d.status !== 'DRAFT' && Boolean(d.isDeleted));
  hidden.forEach((doc, idx) => {
    const r = ws.addRow([
      idx + 1,
      formatBuddhistDate(doc.issueDate),
      sanitizeExcelTextCell(doc.documentNumber),
      sanitizeExcelTextCell(DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType),
      sanitizeExcelTextCell(doc.status === 'ISSUED' ? 'ปกติ' : doc.status === 'CANCELLED' ? 'ยกเลิก' : 'ออกแทนแล้ว'),
      sanitizeExcelTextCell(doc.buyerSnapshot.name),
      satangToBaht(doc.grandTotalSatang),
      doc.deletedAt ? formatBuddhistDate(doc.deletedAt.slice(0, 10)) : '-',
      sanitizeExcelTextCell(doc.deletedReason || '-'),
      doc.status === 'ISSUED' ? 'ยังคงนับในยอดภาษี' : 'ไม่นับในยอดภาษี',
    ]);
    applyDataRowStyle(r, headers.length, idx % 2 === 1, { centerCols: [1, 2, 5, 8], textCols: [3], currencyCols: [7] });
  });
  finalizePrintArea(ws, headers.length);
  return await wb.xlsx.writeBuffer();
}

/**
 * 7. Missing Items / Warnings Register (16_รายการเอกสารที่ขาดหาย.xlsx)
 */
export async function generateMissingItemsWorkbookBuffer(
  settings: ShopSettings,
  missingItems: Array<{ category: string; reference: string; detail: string; severity: string }>,
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION})`;
  const ws = wb.addWorksheet('รายการเอกสารที่ขาดหาย');
  const headers = ['ลำดับ', 'หมวดหมู่', 'เลขที่อ้างอิง', 'รายละเอียด', 'ระดับความสำคัญ'];
  setupStyledSheetHeader({
    ws,
    title: 'รายการเอกสารและไฟล์ที่ขาดหาย / สร้างไม่สำเร็จ',
    settings,
    periodLabel,
    columnHeaders: headers,
    colWidths: [8, 24, 24, 52, 16],
    orientation: 'landscape',
  });
  if (missingItems.length === 0) {
    const r = ws.addRow([1, 'ครบถ้วน', '-', 'ไม่พบรายการเอกสารหรือไฟล์หลักฐานที่ขาดหาย', 'ปกติ']);
    applyDataRowStyle(r, headers.length, false, { centerCols: [1, 5] });
  } else {
    missingItems.forEach((m, idx) => {
      const r = ws.addRow([
        idx + 1,
        sanitizeExcelTextCell(m.category),
        sanitizeExcelTextCell(m.reference),
        sanitizeExcelTextCell(m.detail),
        sanitizeExcelTextCell(m.severity),
      ]);
      applyDataRowStyle(r, headers.length, idx % 2 === 1, { centerCols: [1, 5], textCols: [3] });
    });
  }
  finalizePrintArea(ws, headers.length);
  return await wb.xlsx.writeBuffer();
}

/**
 * Download Sales Summary Workbook (.xlsx) directly (6 sheets, NOT Sales VAT workbook!)
 */
export async function exportDocumentsToExcel(
  settings: ShopSettings,
  documents: FinancialDocument[],
  filename = 'MiniTax_รายงานยอดขาย.xlsx',
  periodLabel = 'ข้อมูลตามตัวกรองปัจจุบัน',
  options?: { saveAsDialog?: boolean }
): Promise<{ fileName: string; savedPath?: string; canceled?: boolean }> {
  const buf = await generateSalesSummaryWorkbookBuffer(settings, documents, periodLabel);
  const bytes = new Uint8Array(buf);
  const bridge =
    typeof window !== 'undefined'
      ? (window as unknown as {
          minitaxElectronAPI?: {
            saveBinaryFile?: (p: {
              defaultFileName: string;
              bytesBase64: string;
              filters?: Array<{ name: string; extensions: string[] }>;
              saveAsDialog?: boolean;
            }) => Promise<{ ok: boolean; savedPath?: string; canceled?: boolean; error?: string }>;
          };
        }).minitaxElectronAPI
      : undefined;

  if (bridge?.saveBinaryFile && options?.saveAsDialog) {
    const saved = await bridge.saveBinaryFile({
      defaultFileName: filename,
      bytesBase64: encodeUint8ArrayToBase64(bytes),
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
      saveAsDialog: true,
    });
    if (saved.canceled) return { fileName: filename, canceled: true };
    if (!saved.ok) throw new Error(saved.error || 'ไม่สามารถบันทึกไฟล์ Excel ได้');
    return { fileName: filename, savedPath: saved.savedPath };
  }

  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownloadInBrowser(blob, filename);
  return { fileName: filename };
}

/**
 * Download Purchase VAT Excel (.xlsx) directly
 */
export async function exportPurchaseVatToExcel(
  settings: ShopSettings,
  records: PurchaseVatRecord[],
  filename = 'MiniTax_รายงานภาษีซื้อ.xlsx',
  periodLabel = 'ข้อมูลตามตัวกรองปัจจุบัน'
): Promise<{ fileName: string }> {
  const buf = await generatePurchaseVatWorkbookBuffer(settings, records, periodLabel);
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownloadInBrowser(blob, filename);
  return { fileName: filename };
}

/**
 * Build Complete Accountant Export Package ZIP (in-memory bytes for tests & desktop saving).
 */
export async function buildAccountantExportPackageZipBytes(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodKey?: string;
  customRange?: { startDate: string; endDate: string };
  includeSalesVat?: boolean;
  includePurchaseVat?: boolean;
  includeSalesSummary?: boolean;
  includeDocumentCopies?: boolean;
  includeCancelledDocs?: boolean;
  readAttachmentFn?: (relativePath: string) => Promise<{ ok: boolean; exists: boolean; fileName?: string; bytesBase64?: string }>;
  onProgress?: (progress: { step: string; current: number; total: number }) => void;
}): Promise<{
  zipBytes: Uint8Array;
  fileName: string;
  warnings: string[];
  pdfCount: number;
  attachmentCount: number;
  missingCount: number;
  complete: boolean;
}> {
  const {
    settings,
    documents,
    purchaseVatRecords,
    periodKey = '',
    customRange,
    includeSalesVat = true,
    includePurchaseVat = true,
    includeSalesSummary = true,
    includeDocumentCopies = true,
    includeCancelledDocs = true,
    readAttachmentFn,
    onProgress,
  } = params;

  const zip = new JSZip();
  const warnings: string[] = [];
  const missingItems: Array<{ category: string; reference: string; detail: string; severity: string }> = [];
  const manifestEntries: Array<{ path: string; sha256: string; sizeBytes: number }> = [];

  const addFile = async (relPath: string, data: Uint8Array | ArrayBuffer | string) => {
    const bytes =
      typeof data === 'string'
        ? new TextEncoder().encode(data)
        : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
    zip.file(relPath, bytes);
    manifestEntries.push({
      path: relPath,
      sha256: await sha256Hex(bytes),
      sizeBytes: bytes.byteLength,
    });
  };

  const inPeriodDoc = (d: FinancialDocument) => {
    if (d.status === 'DRAFT') return false;
    if (customRange && (customRange.startDate || customRange.endDate)) {
      return (
        (!customRange.startDate || d.issueDate >= customRange.startDate) &&
        (!customRange.endDate || d.issueDate <= customRange.endDate)
      );
    }
    return periodKey ? d.taxPeriod.startsWith(periodKey) : true;
  };
  const inPeriodPurchase = (p: PurchaseVatRecord) => {
    if (customRange && (customRange.startDate || customRange.endDate)) {
      return (
        (!customRange.startDate || p.invoiceDate >= customRange.startDate) &&
        (!customRange.endDate || p.invoiceDate <= customRange.endDate)
      );
    }
    return periodKey ? p.taxPeriod.startsWith(periodKey) : true;
  };

  const filteredDocs = documents.filter(inPeriodDoc);
  const filteredPurchase = purchaseVatRecords.filter(inPeriodPurchase);

  let bePeriod = 'All';
  let periodLabelThai = 'ทุกช่วงเวลา';
  if (customRange && (customRange.startDate || customRange.endDate)) {
    bePeriod = `${customRange.startDate || 'start'}_${customRange.endDate || 'end'}`;
    periodLabelThai = `${customRange.startDate ? formatBuddhistDate(customRange.startDate) : '...'} ถึง ${
      customRange.endDate ? formatBuddhistDate(customRange.endDate) : '...'
    }`;
  } else if (periodKey.length === 7) {
    const yearNum = Number(periodKey.slice(0, 4)) || 2026;
    bePeriod = `${yearNum + 543}-${periodKey.slice(5, 7)}`;
    periodLabelThai = formatTaxPeriodThai(periodKey);
  } else if (periodKey.length === 4) {
    const yearNum = Number(periodKey) || 2026;
    bePeriod = `${yearNum + 543}`;
    periodLabelThai = `ประจำปี พ.ศ. ${yearNum + 543}`;
  }

  const desktopPdfReady = isDesktopPdfEngineAvailable();
  const totalSteps = 10 + (includeDocumentCopies ? filteredDocs.length : 0);
  let stepCount = 0;
  const tick = (step: string) => {
    stepCount++;
    onProgress?.({ step, current: stepCount, total: totalSteps });
  };

  // 01 & 02: Sales Summary XLSX & PDF
  if (includeSalesSummary) {
    tick('กำลังสร้าง 01_สรุปยอดขาย.xlsx');
    await addFile('01_สรุปยอดขาย.xlsx', await generateSalesSummaryWorkbookBuffer(settings, filteredDocs, periodLabelThai));
    if (desktopPdfReady) {
      tick('กำลังสร้าง 02_สรุปยอดขาย.pdf');
      try {
        await addFile('02_สรุปยอดขาย.pdf', await renderSalesSummaryReportPdfBytes({ settings, documents: filteredDocs, periodLabel: periodLabelThai }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`สร้าง 02_สรุปยอดขาย.pdf ไม่สำเร็จ: ${msg}`);
        missingItems.push({ category: 'รายงาน PDF', reference: '02_สรุปยอดขาย.pdf', detail: msg, severity: 'สูง' });
      }
    } else {
      warnings.push('ยังไม่ได้สร้าง 02_สรุปยอดขาย.pdf เนื่องจากโหมดเบราว์เซอร์ไม่มี Electron PDF Engine');
      missingItems.push({ category: 'รายงาน PDF', reference: '02_สรุปยอดขาย.pdf', detail: 'ต้องส่งออกผ่าน MiniTax Desktop (Electron)', severity: 'สูง' });
    }
  }

  // 03 & 04: Sales VAT XLSX & PDF
  if (includeSalesVat) {
    tick('กำลังสร้าง 03_รายงานภาษีขาย.xlsx');
    await addFile('03_รายงานภาษีขาย.xlsx', await generateSalesVatWorkbookBuffer(settings, filteredDocs, periodLabelThai));
    if (desktopPdfReady) {
      tick('กำลังสร้าง 04_รายงานภาษีขาย.pdf');
      try {
        await addFile('04_รายงานภาษีขาย.pdf', await renderSalesVatReportPdfBytes({ settings, documents: filteredDocs, periodLabel: periodLabelThai }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`สร้าง 04_รายงานภาษีขาย.pdf ไม่สำเร็จ: ${msg}`);
        missingItems.push({ category: 'รายงาน PDF', reference: '04_รายงานภาษีขาย.pdf', detail: msg, severity: 'สูง' });
      }
    } else {
      missingItems.push({ category: 'รายงาน PDF', reference: '04_รายงานภาษีขาย.pdf', detail: 'ต้องส่งออกผ่าน MiniTax Desktop (Electron)', severity: 'สูง' });
    }
  }

  // 05 & 06: Purchase VAT XLSX & PDF
  if (includePurchaseVat) {
    tick('กำลังสร้าง 05_รายงานภาษีซื้อ.xlsx');
    await addFile('05_รายงานภาษีซื้อ.xlsx', await generatePurchaseVatWorkbookBuffer(settings, filteredPurchase, periodLabelThai));
    if (filteredPurchase.length === 0) {
      warnings.push(`ไม่พบรายการบันทึกภาษีซื้อในงวด ${periodLabelThai}`);
    }
    if (desktopPdfReady) {
      tick('กำลังสร้าง 06_รายงานภาษีซื้อ.pdf');
      try {
        await addFile('06_รายงานภาษีซื้อ.pdf', await renderPurchaseVatReportPdfBytes({ settings, records: filteredPurchase, periodLabel: periodLabelThai }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        warnings.push(`สร้าง 06_รายงานภาษีซื้อ.pdf ไม่สำเร็จ: ${msg}`);
        missingItems.push({ category: 'รายงาน PDF', reference: '06_รายงานภาษีซื้อ.pdf', detail: msg, severity: 'สูง' });
      }
    } else {
      missingItems.push({ category: 'รายงาน PDF', reference: '06_รายงานภาษีซื้อ.pdf', detail: 'ต้องส่งออกผ่าน MiniTax Desktop (Electron)', severity: 'สูง' });
    }
  }

  // 07, 08, 09: Registers
  tick('กำลังสร้าง 07_ทะเบียนเอกสาร.xlsx');
  await addFile('07_ทะเบียนเอกสาร.xlsx', await generateDocumentRegisterWorkbookBuffer(settings, filteredDocs, periodLabelThai));

  if (includeCancelledDocs) {
    tick('กำลังสร้าง 08_ทะเบียนเอกสารยกเลิก.xlsx');
    await addFile('08_ทะเบียนเอกสารยกเลิก.xlsx', await generateCancelledDocsWorkbookBuffer(settings, filteredDocs, periodLabelThai));
  }

  tick('กำลังสร้าง 09_ทะเบียนเอกสารที่ซ่อน.xlsx');
  await addFile('09_ทะเบียนเอกสารที่ซ่อน.xlsx', await generateHiddenDocsWorkbookBuffer(settings, filteredDocs, periodLabelThai));

  // 10: Estimated Net VAT Summary PDF
  if (desktopPdfReady) {
    tick('กำลังสร้าง 10_สรุปประมาณการภาษีสุทธิ.pdf');
    try {
      await addFile(
        '10_สรุปประมาณการภาษีสุทธิ.pdf',
        await renderNetVatEstimateReportPdfBytes({
          settings,
          documents: filteredDocs,
          purchaseVatRecords: filteredPurchase,
          periodLabel: periodLabelThai,
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`สร้าง 10_สรุปประมาณการภาษีสุทธิ.pdf ไม่สำเร็จ: ${msg}`);
      missingItems.push({ category: 'รายงาน PDF', reference: '10_สรุปประมาณการภาษีสุทธิ.pdf', detail: msg, severity: 'สูง' });
    }
  } else {
    missingItems.push({ category: 'รายงาน PDF', reference: '10_สรุปประมาณการภาษีสุทธิ.pdf', detail: 'ต้องส่งออกผ่าน MiniTax Desktop (Electron)', severity: 'สูง' });
  }

  // 11–14: Copy PDF folders (never overwrite canonical originals!)
  zip.folder('11_ใบกำกับภาษี');
  zip.folder('12_ใบเสร็จรับเงิน');
  zip.folder('13_ใบลดหนี้');
  zip.folder('14_ใบเพิ่มหนี้');

  let pdfCount = 0;
  if (includeDocumentCopies) {
    if (!desktopPdfReady) {
      warnings.push(
        `ไม่สามารถสร้างไฟล์สำเนา PDF รายฉบับ (${filteredDocs.length} ฉบับ) ในโหมดเบราว์เซอร์ได้ กรุณาส่งออกผ่าน MiniTax Desktop`
      );
      filteredDocs.forEach((doc) => {
        missingItems.push({
          category: 'สำเนาเอกสาร PDF',
          reference: doc.documentNumber,
          detail: 'ต้องส่งออกผ่าน MiniTax Desktop (Electron)',
          severity: 'สูง',
        });
      });
    } else {
      for (const doc of filteredDocs) {
        tick(`กำลังสร้าง PDF ${doc.documentNumber}`);
        try {
          const pdfBytes = await generateDocumentPdfBytes(doc, settings, 'COPY');
          const safeDocNo = (doc.documentNumber || 'DOC').replace(/[^a-zA-Z0-9_-]/g, '_');
          let folderName = '11_ใบกำกับภาษี';
          if (doc.documentType === 'REC') folderName = '12_ใบเสร็จรับเงิน';
          else if (doc.documentType === 'CN') folderName = '13_ใบลดหนี้';
          else if (doc.documentType === 'DN') folderName = '14_ใบเพิ่มหนี้';
          await addFile(`${folderName}/${safeDocNo}.pdf`, pdfBytes);
          pdfCount++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          warnings.push(`สร้าง PDF ${doc.documentNumber} ไม่สำเร็จ: ${msg}`);
          missingItems.push({
            category: 'สำเนาเอกสาร PDF',
            reference: doc.documentNumber,
            detail: msg,
            severity: 'สูง',
          });
        }
      }
    }
  }

  // 15: Real Purchase VAT Attachment Files (PDF/JPG/PNG)
  zip.folder('15_หลักฐานภาษีซื้อ');
  const reader =
    readAttachmentFn ||
    (typeof window !== 'undefined'
      ? (window as unknown as {
          minitaxElectronAPI?: {
            readAttachmentFile?: (relPath: string) => Promise<{
              ok: boolean;
              exists: boolean;
              fileName?: string;
              bytesBase64?: string;
            }>;
          };
        }).minitaxElectronAPI?.readAttachmentFile
      : undefined);

  let attachmentCount = 0;
  for (const p of filteredPurchase) {
    if (!p.attachments || p.attachments.length === 0) {
      missingItems.push({
        category: 'หลักฐานภาษีซื้อ',
        reference: p.invoiceNumber,
        detail: `ผู้ขาย: ${p.supplierName} — ยังไม่ได้แนบไฟล์ใบกำกับภาษีซื้อต้นฉบับ`,
        severity: 'กลาง',
      });
      continue;
    }
    for (const att of p.attachments) {
      const safeFileName = `${p.invoiceNumber}_${att.fileName}`.replace(/[^a-zA-Z0-9ก-๙._-]/g, '_');
      if (reader && att.relativePath) {
        const res = await reader(att.relativePath);
        if (res?.ok && res.exists && res.bytesBase64) {
          await addFile(`15_หลักฐานภาษีซื้อ/${safeFileName}`, decodeBase64ToUint8Array(res.bytesBase64));
          attachmentCount++;
          continue;
        }
      }
      missingItems.push({
        category: 'หลักฐานภาษีซื้อหาย',
        reference: `${p.invoiceNumber} / ${att.fileName}`,
        detail: `ไม่พบไฟล์ต้นฉบับที่ตำแหน่ง ${att.relativePath || att.fileName}`,
        severity: 'สูง',
      });
    }
  }

  if (missingItems.length > 0) {
    warnings.push(`พบรายการไฟล์/หลักฐานที่ขาดหายหรือสร้างไม่สำเร็จ ${missingItems.length} รายการ (ดูรายละเอียดใน 16_รายการเอกสารที่ขาดหาย.xlsx)`);
  }

  // 16: Missing items workbook
  await addFile(
    '16_รายการเอกสารที่ขาดหาย.xlsx',
    await generateMissingItemsWorkbookBuffer(settings, missingItems, periodLabelThai)
  );

  // manifest.json + SHA256SUMS.txt
  const hasHighMissing = missingItems.some((m) => m.severity === 'สูง');
  const complete = !hasHighMissing;
  const manifestObj = {
    packageType: 'ACCOUNTANT_EXPORT_PACKAGE',
    appVersion: MINITAX_APP_VERSION,
    buildRevision: MINITAX_BUILD_REVISION,
    period: bePeriod,
    periodLabelThai,
    generatedAt: new Date().toISOString(),
    shopName: settings.legalName || settings.shopName,
    shopTaxId: settings.taxId,
    documentCount: filteredDocs.length,
    pdfCount,
    purchaseVatCount: filteredPurchase.length,
    attachmentCount,
    missingCount: missingItems.length,
    complete,
    legalNotice:
      'ประมาณการภาษีมูลค่าเพิ่มสุทธิเพื่อส่งให้สำนักงานบัญชีตรวจสอบ ไม่ใช่การยื่นแบบ ภ.พ.30 อัตโนมัติ',
    files: manifestEntries,
  };
  const manifestStr = JSON.stringify(manifestObj, null, 2);
  await addFile('manifest.json', manifestStr);

  const shaLines = manifestEntries.map((f) => `${f.sha256}  ${f.path}`).join('\n') + '\n';
  zip.file('SHA256SUMS.txt', shaLines);

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const fileName = `MiniTax_Accounting_${bePeriod}.zip`;

  return {
    zipBytes,
    fileName,
    warnings,
    pdfCount,
    attachmentCount,
    missingCount: missingItems.length,
    complete,
  };
}

/**
 * One-Click Accountant Export Package (downloads or opens Save Dialog on Electron)
 */
export async function generateAccountantExportPackageZip(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodKey?: string;
  customRange?: { startDate: string; endDate: string };
  includeSalesVat?: boolean;
  includePurchaseVat?: boolean;
  includeSalesSummary?: boolean;
  includeDocumentCopies?: boolean;
  includeCancelledDocs?: boolean;
  saveAsDialog?: boolean;
  onProgress?: (progress: { step: string; current: number; total: number }) => void;
}): Promise<{
  fileName: string;
  savedPath?: string;
  canceled?: boolean;
  warnings: string[];
  pdfCount: number;
  attachmentCount: number;
  missingCount: number;
  complete: boolean;
}> {
  const result = await buildAccountantExportPackageZipBytes(params);
  const bridge =
    typeof window !== 'undefined'
      ? (window as unknown as {
          minitaxElectronAPI?: {
            saveBinaryFile?: (p: {
              defaultFileName: string;
              bytesBase64: string;
              filters?: Array<{ name: string; extensions: string[] }>;
              saveAsDialog?: boolean;
            }) => Promise<{ ok: boolean; savedPath?: string; canceled?: boolean; error?: string }>;
          };
        }).minitaxElectronAPI
      : undefined;

  if (bridge?.saveBinaryFile && params.saveAsDialog) {
    const saved = await bridge.saveBinaryFile({
      defaultFileName: result.fileName,
      bytesBase64: encodeUint8ArrayToBase64(result.zipBytes),
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
      saveAsDialog: true,
    });
    if (saved.canceled) {
      return {
        fileName: result.fileName,
        canceled: true,
        warnings: result.warnings,
        pdfCount: result.pdfCount,
        attachmentCount: result.attachmentCount,
        missingCount: result.missingCount,
        complete: result.complete,
      };
    }
    if (!saved.ok) throw new Error(saved.error || 'ไม่สามารถบันทึกไฟล์ ZIP ได้');
    return {
      fileName: result.fileName,
      savedPath: saved.savedPath,
      warnings: result.warnings,
      pdfCount: result.pdfCount,
      attachmentCount: result.attachmentCount,
      missingCount: result.missingCount,
      complete: result.complete,
    };
  }

  const blob = new Blob([result.zipBytes as unknown as BlobPart], { type: 'application/zip' });
  triggerBlobDownloadInBrowser(blob, result.fileName);

  return {
    fileName: result.fileName,
    warnings: result.warnings,
    pdfCount: result.pdfCount,
    attachmentCount: result.attachmentCount,
    missingCount: result.missingCount,
    complete: result.complete,
  };
}

/**
 * Generate Complete System Backup Archive ZIP with real SHA-256 hashes in manifest.json.
 */
export async function buildSystemBackupZipBytes(params: {
  manifest: BackupManifest;
  fullJsonState: string;
  settings: ShopSettings;
  documents?: FinancialDocument[];
}): Promise<{ zipBytes: Uint8Array; verifiedManifest: BackupManifest }> {
  const zip = new JSZip();
  const manifestFiles: BackupManifest['files'] = [];

  const configStr = JSON.stringify(params.settings, null, 2);
  zip.file('config.json', configStr);
  manifestFiles.push({
    path: 'config.json',
    checksum: await sha256Hex(configStr),
    sizeBytes: new TextEncoder().encode(configStr).byteLength,
  });

  zip.folder('Data')?.file('minitax.db.snapshot.json', params.fullJsonState);
  manifestFiles.push({
    path: 'Data/minitax.db.snapshot.json',
    checksum: await sha256Hex(params.fullJsonState),
    sizeBytes: new TextEncoder().encode(params.fullJsonState).byteLength,
  });

  if (params.documents && params.documents.length > 0 && isDesktopPdfEngineAvailable()) {
    for (const doc of params.documents) {
      if (doc.status === 'DRAFT') continue;
      const relPath = getCanonicalPdfRelativePath(doc);
      try {
        const pdfBytes = await generateDocumentPdfBytes(doc, params.settings, 'ORIGINAL');
        zip.file(relPath, pdfBytes);
        manifestFiles.push({
          path: relPath,
          checksum: await sha256Hex(pdfBytes),
          sizeBytes: pdfBytes.byteLength,
        });
      } catch {
        // Do not include broken/ASCII fallback PDFs in backups
      }
    }
  } else {
    zip
      .folder('Documents')
      ?.file('README.txt', 'โฟลเดอร์จัดเก็บเอกสาร PDF แยกตามปี พ.ศ. และเดือน');
  }

  zip.folder('Attachments')?.file('README.txt', 'โฟลเดอร์จัดเก็บหลักฐานใบกำกับภาษีซื้อ');
  if (params.settings.logoDataUrl) {
    zip.folder('Assets')?.file('shop_logo.txt', params.settings.logoDataUrl);
  } else {
    zip.folder('Assets');
  }
  zip.folder('Reports');

  const verifiedManifest: BackupManifest = {
    ...params.manifest,
    files: manifestFiles,
  };
  zip.file('manifest.json', JSON.stringify(verifiedManifest, null, 2));

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return { zipBytes, verifiedManifest };
}

export async function downloadSystemBackupZip(params: {
  fileName: string;
  manifest: BackupManifest;
  fullJsonState: string;
  settings: ShopSettings;
  documents?: FinancialDocument[];
}): Promise<BackupManifest> {
  const { zipBytes, verifiedManifest } = await buildSystemBackupZipBytes(params);
  const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
  triggerBlobDownloadInBrowser(blob, params.fileName);
  return verifiedManifest;
}

/**
 * Verify and extract a System Backup ZIP or JSON snapshot for safe restoration.
 */
export async function parseAndVerifyBackupFile(
  file: File | { name: string; arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<{
  ok: boolean;
  fileName: string;
  backupDate: string;
  docCount: number;
  verifiedFileCount: number;
  rawJson: string;
  errorTh?: string;
}> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lower.endsWith('.json')) {
    const rawJson = new TextDecoder('utf-8').decode(new Uint8Array(buffer));
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed.settings || !Array.isArray(parsed.documents)) {
        return {
          ok: false,
          fileName: file.name,
          backupDate: '',
          docCount: 0,
          verifiedFileCount: 0,
          rawJson: '',
          errorTh: 'ไฟล์ JSON ไม่มีโครงสร้างฐานข้อมูล MiniTax Lite ที่ถูกต้อง',
        };
      }
      return {
        ok: true,
        fileName: file.name,
        backupDate: parsed.manifest?.exportedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        docCount: parsed.documents.length,
        verifiedFileCount: 1,
        rawJson,
      };
    } catch {
      return {
        ok: false,
        fileName: file.name,
        backupDate: '',
        docCount: 0,
        verifiedFileCount: 0,
        rawJson: '',
        errorTh: 'ไม่สามารถอ่านไฟล์ JSON ได้ รูปแบบไฟล์ไม่ถูกต้อง',
      };
    }
  }

  if (!lower.endsWith('.zip')) {
    return {
      ok: false,
      fileName: file.name,
      backupDate: '',
      docCount: 0,
      verifiedFileCount: 0,
      rawJson: '',
      errorTh: 'กรุณาเลือกไฟล์สำรองข้อมูลนามสกุล .zip หรือ .json',
    };
  }

  try {
    const zip = await JSZip.loadAsync(buffer);
    const manifestEntry = zip.file('manifest.json');
    const snapshotEntry = zip.file('Data/minitax.db.snapshot.json');
    if (!manifestEntry || !snapshotEntry) {
      return {
        ok: false,
        fileName: file.name,
        backupDate: '',
        docCount: 0,
        verifiedFileCount: 0,
        rawJson: '',
        errorTh: 'ไฟล์ Backup ZIP ไม่สมบูรณ์ (ไม่พบ manifest.json หรือ Data/minitax.db.snapshot.json)',
      };
    }

    const manifest = JSON.parse(await manifestEntry.async('string')) as BackupManifest;
    let verifiedCount = 0;
    for (const f of manifest.files || []) {
      const entry = zip.file(f.path);
      if (!entry) {
        return {
          ok: false,
          fileName: file.name,
          backupDate: '',
          docCount: 0,
          verifiedFileCount: verifiedCount,
          rawJson: '',
          errorTh: `ไฟล์สำรองข้อมูลไม่ครบถ้วน: ขาดไฟล์ ${f.path}`,
        };
      }
      if (/^[0-9a-f]{64}$/i.test(f.checksum)) {
        const bytes = await entry.async('uint8array');
        const actual = await sha256Hex(bytes);
        if (actual.toLowerCase() !== f.checksum.toLowerCase()) {
          return {
            ok: false,
            fileName: file.name,
            backupDate: '',
            docCount: 0,
            verifiedFileCount: verifiedCount,
            rawJson: '',
            errorTh: `ไฟล์ ${f.path} ในชุดสำรองข้อมูลเสียหาย (SHA-256 ไม่ตรงกัน)`,
          };
        }
      }
      verifiedCount++;
    }

    const rawJson = await snapshotEntry.async('string');
    const parsed = JSON.parse(rawJson);
    return {
      ok: true,
      fileName: file.name,
      backupDate: manifest.createdAt?.slice(0, 10) || parsed.manifest?.exportedAt?.slice(0, 10) || '',
      docCount: Array.isArray(parsed.documents) ? parsed.documents.length : 0,
      verifiedFileCount: verifiedCount,
      rawJson,
    };
  } catch {
    return {
      ok: false,
      fileName: file.name,
      backupDate: '',
      docCount: 0,
      verifiedFileCount: 0,
      rawJson: '',
      errorTh: 'ไม่สามารถเปิดไฟล์ Backup ZIP ได้ ไฟล์อาจเสียหาย',
    };
  }
}

/**
 * Build a ZIP archive containing individual real Thai PDF files for every selected document.
 */
export async function generateBulkDocumentsPdfZipBlob(params: {
  documents: FinancialDocument[];
  settings: ShopSettings;
  copyMode?: 'ORIGINAL' | 'COPY';
  layout?: PrintLayoutMode;
}): Promise<{ blob: Blob; fileName: string; fileCount: number }> {
  const { documents, settings, copyMode = 'ORIGINAL' } = params;
  if (!documents || documents.length === 0) {
    throw new Error('กรุณาเลือกอย่างน้อย 1 เอกสารสำหรับส่งออก ZIP');
  }

  const activeLayout = params.layout || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const zip = new JSZip();
  const manifestLines: string[] = [
    `MiniTax Lite V2.0 (${MINITAX_BUILD_REVISION}) — PDF Batch Archive`,
    `GeneratedAt: ${new Date().toISOString()}`,
    `TotalDocuments: ${documents.length}`,
    `Layout: ${activeLayout}`,
    '',
  ];

  for (let i = 0; i < documents.length; i++) {
    const doc = documents[i];
    const pdfBytes = await generateDocumentPdfBytes(doc, settings, copyMode, activeLayout);
    const safeDocNo = (doc.documentNumber || `DOC-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    const orderPrefix = String(i + 1).padStart(3, '0');
    const pdfName = `${orderPrefix}_${safeDocNo}.pdf`;
    zip.file(pdfName, pdfBytes);
    manifestLines.push(
      `${orderPrefix}. ${doc.documentNumber} | ${doc.issueDate} | ${doc.buyerSnapshot.name}`
    );

    if ((i + 1) % 15 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  zip.file('manifest.txt', manifestLines.join('\n'));
  const blob = await zip.generateAsync({ type: 'blob' });
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const fileName = `MiniTax_PDF_Batch_${documents.length}docs_${stamp}.zip`;

  return { blob, fileName, fileCount: documents.length };
}

export async function exportBulkDocumentsPdfZip(params: {
  documents: FinancialDocument[];
  settings: ShopSettings;
  copyMode?: 'ORIGINAL' | 'COPY';
  layout?: PrintLayoutMode;
}): Promise<{ fileName: string; fileCount: number }> {
  const { blob, fileName, fileCount } = await generateBulkDocumentsPdfZipBlob(params);
  triggerBlobDownloadInBrowser(blob, fileName);
  return { fileName, fileCount };
}
