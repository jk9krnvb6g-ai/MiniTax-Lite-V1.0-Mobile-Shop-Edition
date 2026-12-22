import { DocumentType, FinancialDocument, PrintLayoutMode, ShopSettings } from '../types/minitax';
import { formatBuddhistDate, formatSatang } from './finance';
import {
  DEFAULT_PRINT_LAYOUT,
  DocumentPageSlice,
  formatDeviceDetailLines,
  PlannedSheet,
  planSheetsForDocuments,
  PRINT_LAYOUT_SPECS,
} from './printLayout';
import { buildBulkPrintableDocumentHtml, buildPrintableDocumentHtml } from './printDocumentHtml';

export const DOCUMENT_TYPE_LABELS_TH: Record<
  DocumentType,
  { title: string; subtitle: string; shortLabel: string }
> = {
  TR: {
    title: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
    subtitle: 'TAX INVOICE / RECEIPT',
    shortLabel: 'ใบกำกับภาษี/ใบเสร็จ',
  },
  TAX: {
    title: 'ใบกำกับภาษีเต็มรูปแบบ',
    subtitle: 'TAX INVOICE',
    shortLabel: 'ใบกำกับภาษีเต็มรูป',
  },
  STAX: {
    title: 'ใบกำกับภาษีอย่างย่อ',
    subtitle: 'ABBREVIATED TAX INVOICE',
    shortLabel: 'ใบกำกับภาษีอย่างย่อ',
  },
  REC: {
    title: 'ใบเสร็จรับเงิน',
    subtitle: 'RECEIPT',
    shortLabel: 'ใบเสร็จรับเงิน',
  },
  CN: {
    title: 'ใบลดหนี้ / ใบกำกับภาษี',
    subtitle: 'CREDIT NOTE / TAX INVOICE',
    shortLabel: 'ใบลดหนี้',
  },
  DN: {
    title: 'ใบเพิ่มหนี้ / ใบกำกับภาษี',
    subtitle: 'DEBIT NOTE / TAX INVOICE',
    shortLabel: 'ใบเพิ่มหนี้',
  },
};

/**
 * Resolve canonical relative archive path for a document PDF:
 * Documents/{BUDDHIST_YEAR}/{MONTH}/{DOCUMENT_NUMBER}.pdf
 */
export function getCanonicalPdfRelativePath(
  doc: Pick<FinancialDocument, 'issueDate' | 'documentNumber'>
): string {
  const cleanDate = doc.issueDate && doc.issueDate.length >= 7 ? doc.issueDate : '2026-11-26';
  const yearNum = Number(cleanDate.slice(0, 4)) || 2026;
  const buddhistYear = yearNum + 543;
  const month = cleanDate.slice(5, 7) || '11';
  const safeDocNo = (doc.documentNumber || 'DRAFT').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `Documents/${buddhistYear}/${month}/${safeDocNo}.pdf`;
}

/**
 * Encode a UTF-8 string as a PDF UTF-16BE hex string (<FEFF...>) so PDF readers render Thai & ASCII metadata cleanly.
 */
function toPdfUtf16Hex(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    hex += code.toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

/**
 * Escape ASCII text for PDF content streams.
 */
function escapePdfAscii(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

interface StyledPdfLine {
  font: 'F1' | 'F2';
  size: number;
  text: string;
  xOffset?: number;
  y?: number;
}

function renderPanelPdfCommands(params: {
  doc: FinancialDocument;
  copyMode: 'ORIGINAL' | 'COPY';
  slice: DocumentPageSlice;
  originXPt: number;
  topYPt: number;
  panelWidthPt: number;
  panelHeightPt: number;
  padMm: { top: number; right: number; bottom: number; left: number };
  compactWidth: boolean;
}): string[] {
  const { doc, copyMode, slice, originXPt, topYPt, panelWidthPt, panelHeightPt, padMm, compactWidth } =
    params;
  const mmToPt = (mm: number) => (mm * 72) / 25.4;
  const leftX = originXPt + mmToPt(padMm.left);
  const rightX = originXPt + panelWidthPt - mmToPt(padMm.right);
  const usableW = rightX - leftX;
  const bottomLimitY = topYPt - panelHeightPt + mmToPt(padMm.bottom);

  const docMeta = DOCUMENT_TYPE_LABELS_TH[doc.documentType];
  const copyLabel =
    doc.status === 'DRAFT' ? 'DRAFT' : copyMode === 'ORIGINAL' ? 'ORIGINAL' : 'COPY';
  const cmds: string[] = [];

  const drawText = (x: number, y: number, font: 'F1' | 'F2', size: number, text: string) => {
    const safe = escapePdfAscii(text.replace(/[^\x20-\x7E]/g, ' ')).trim() || '-';
    cmds.push(`BT /${font} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${safe}) Tj ET`);
  };

  const drawRule = (y: number, width = 0.8) => {
    cmds.push(
      `q ${width} w ${leftX.toFixed(2)} ${y.toFixed(2)} m ${rightX.toFixed(2)} ${y.toFixed(2)} l S Q`
    );
  };

  let curY = topYPt - mmToPt(padMm.top) - 14;

  // Header: 14pt Shop Name (left, wrapped cleanly) + 16pt Document Title (right/next row if narrow)
  const shopAscii =
    (doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName || 'MINITAX SHOP')
      .replace(/[^\x20-\x7E]/g, '')
      .trim() || 'MINITAX LITE SHOP';
  const maxHeaderNameChars = compactWidth ? 26 : 30;
  const shopTitleLines: string[] = [];
  for (let i = 0; i < shopAscii.length; i += maxHeaderNameChars) {
    shopTitleLines.push(shopAscii.slice(i, i + maxHeaderNameChars));
  }
  const titleX = compactWidth ? leftX : leftX + usableW * 0.52;
  const titleY = compactWidth ? curY - shopTitleLines.length * 16 : curY;
  shopTitleLines.forEach((line, i) => {
    drawText(leftX, curY - i * 16, 'F2', 14, line);
  });
  drawText(titleX, titleY, 'F2', 16, `${docMeta.subtitle} (${copyLabel})`);
  curY -= compactWidth ? shopTitleLines.length * 16 + 18 : Math.max(18, shopTitleLines.length * 16);

  // Seller Info (11pt)
  drawText(
    leftX,
    curY,
    'F1',
    11,
    `Seller Tax ID: ${doc.sellerSnapshot.taxId || '-'} (${
      doc.sellerSnapshot.branchType === 'HEAD_OFFICE'
        ? 'Head Office 00000'
        : `Branch ${doc.sellerSnapshot.branchCode}`
    })${doc.sellerSnapshot.phone ? ` | Tel: ${doc.sellerSnapshot.phone}` : ''}`
  );
  curY -= 14;
  drawRule(curY, 1.0);
  curY -= 14;

  // Document & Buyer Info (11pt)
  drawText(
    leftX,
    curY,
    'F2',
    11,
    `Doc No: ${doc.documentNumber}   Date: ${doc.issueDate}   [${doc.status}]${
      slice.totalPages > 1 ? `   Page ${slice.pageIndex + 1}/${slice.totalPages}` : ''
    }`
  );
  curY -= 14;
  if (doc.contractNumber && doc.contractNumber.trim()) {
    drawText(leftX, curY, 'F2', 11, `Contract No: ${doc.contractNumber.trim()}`);
    curY -= 14;
  }
  drawText(
    leftX,
    curY,
    'F1',
    11,
    `Buyer Tax ID: ${doc.buyerSnapshot.taxId || 'Walk-in'}   Payment: ${
      doc.paymentMethod === 'เงินสด' ? 'Cash' : 'Transfer/Card'
    }   Tx: ${doc.transactionId}`
  );
  curY -= 10;
  drawRule(curY, 0.5);
  curY -= 14;

  // Table Header (11pt)
  drawText(leftX, curY, 'F2', 11, '#   Description / Item                     Qty      Unit       Total (THB)');
  curY -= 5;
  drawRule(curY, 0.8);
  curY -= 14;

  // Items (11pt item, 10pt IMEI)
  const footerReservePt = slice.showTotalsAndSignatures ? 112 : 24;
  slice.items.forEach((it, idx) => {
    if (curY - 14 < bottomLimitY + footerReservePt) return;
    const rawDesc = it.description.replace(/[^\x20-\x7E]/g, '').trim() || `Item #${slice.startItemNumber + idx}`;
    const trimmedDesc = rawDesc.slice(0, compactWidth ? 22 : 34).padEnd(compactWidth ? 22 : 34, ' ');
    const lineStr = `${String(slice.startItemNumber + idx).padEnd(3, ' ')} ${trimmedDesc} x${String(
      it.quantity
    ).padEnd(4, ' ')} ${formatSatang(it.unitPriceSatang).padStart(9, ' ')}  ${formatSatang(
      it.lineGrandTotalSatang
    ).padStart(10, ' ')}`;
    drawText(leftX, curY, 'F1', 11, lineStr);
    curY -= 14;

    if (it.devices && it.devices.length > 0) {
      for (const dev of it.devices) {
        const lines = formatDeviceDetailLines(dev);
        for (const devLine of lines) {
          const asciiLine = devLine.replace(/[^\x20-\x7E]/g, '').trim();
          if (asciiLine && curY - 12 >= bottomLimitY + footerReservePt) {
            drawText(leftX + 18, curY, 'F1', 10, asciiLine);
            curY -= 12;
          }
        }
      }
    }
  });

  // Anchor bottom section cleanly near bottom edge of panel
  if (slice.showContinuationNotice) {
    drawRule(bottomLimitY + 20, 0.5);
    drawText(
      leftX,
      bottomLimitY + 6,
      'F1',
      10,
      `Continued on page ${slice.pageIndex + 2}/${slice.totalPages}...`
    );
  }

  if (slice.showTotalsAndSignatures) {
    const totalsTopY = Math.min(curY - 6, bottomLimitY + 98);
    drawRule(totalsTopY, 1.0);
    drawText(
      leftX,
      totalsTopY - 14,
      'F1',
      11,
      `Before VAT: THB ${formatSatang(doc.totalBeforeVatSatang)}   |   VAT (${doc.vatRate}%): THB ${formatSatang(
        doc.vatAmountSatang
      )}`
    );
    drawText(
      leftX,
      totalsTopY - 32,
      'F2',
      14,
      `Grand Total: THB ${formatSatang(doc.grandTotalSatang)}`
    );
    drawText(
      leftX,
      totalsTopY - 46,
      'F1',
      10,
      `Archive: ${getCanonicalPdfRelativePath(doc)}${
        doc.referenceDocumentNumber ? ` | Ref: ${doc.referenceDocumentNumber}` : ''
      }`
    );

    // Signature lines anchored near bottom margin (10-11pt)
    const sigLineY = bottomLimitY + 18;
    const colW = usableW / 3;
    for (let col = 0; col < 3; col++) {
      const sx1 = leftX + col * colW + 8;
      const sx2 = sx1 + colW - 18;
      cmds.push(`q 0.5 w ${sx1.toFixed(2)} ${sigLineY.toFixed(2)} m ${sx2.toFixed(2)} ${sigLineY.toFixed(2)} l S Q`);
    }
    drawText(leftX + 16, bottomLimitY + 5, 'F1', 10.5, 'Receiver / Buyer');
    drawText(leftX + colW + 24, bottomLimitY + 5, 'F1', 10.5, 'Collector');
    drawText(leftX + colW * 2 + 12, bottomLimitY + 5, 'F1', 10.5, 'Authorized Sign');
  }

  return cmds;
}

function decodeBase64ToUint8Array(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(base64, 'base64'));
}

function renderPlannedSheetStream(sheet: PlannedSheet): string {
  const mmToPt = (mm: number) => (mm * 72) / 25.4;
  const pageWidthPt = mmToPt(sheet.spec.sheetWidthMm);
  const pageHeightPt = mmToPt(sheet.spec.sheetHeightMm);
  const halfHeightPt = mmToPt(148.5);
  const halfWidthPt = mmToPt(148.5);
  const compactWidth = sheet.spec.panelWidthMm <= 160;

  const streamCmds: string[] = [];

  if (sheet.kind === 'VERTICAL_SPLIT') {
    if (sheet.topOrLeftSlot) {
      streamCmds.push(
        ...renderPanelPdfCommands({
          doc: sheet.topOrLeftSlot.doc,
          copyMode: sheet.topOrLeftSlot.copyMode,
          slice: sheet.topOrLeftSlot.slice,
          originXPt: 0,
          topYPt: pageHeightPt,
          panelWidthPt: pageWidthPt,
          panelHeightPt: halfHeightPt,
          padMm: sheet.spec.printablePaddingMm,
          compactWidth: false,
        })
      );
    }
    if (sheet.topOrLeftSlot && sheet.bottomOrRightSlot) {
      streamCmds.push(
        `q [3 3] 0 d 0.5 w 0 ${halfHeightPt.toFixed(2)} m ${pageWidthPt.toFixed(2)} ${halfHeightPt.toFixed(2)} l S Q`
      );
    }
    if (sheet.bottomOrRightSlot) {
      streamCmds.push(
        ...renderPanelPdfCommands({
          doc: sheet.bottomOrRightSlot.doc,
          copyMode: sheet.bottomOrRightSlot.copyMode,
          slice: sheet.bottomOrRightSlot.slice,
          originXPt: 0,
          topYPt: halfHeightPt,
          panelWidthPt: pageWidthPt,
          panelHeightPt: halfHeightPt,
          padMm: sheet.spec.printablePaddingMm,
          compactWidth: false,
        })
      );
    }
  } else if (sheet.kind === 'HORIZONTAL_SPLIT') {
    if (sheet.topOrLeftSlot) {
      streamCmds.push(
        ...renderPanelPdfCommands({
          doc: sheet.topOrLeftSlot.doc,
          copyMode: sheet.topOrLeftSlot.copyMode,
          slice: sheet.topOrLeftSlot.slice,
          originXPt: 0,
          topYPt: pageHeightPt,
          panelWidthPt: halfWidthPt,
          panelHeightPt: pageHeightPt,
          padMm: sheet.spec.printablePaddingMm,
          compactWidth: true,
        })
      );
    }
    if (sheet.bottomOrRightSlot) {
      streamCmds.push(
        ...renderPanelPdfCommands({
          doc: sheet.bottomOrRightSlot.doc,
          copyMode: sheet.bottomOrRightSlot.copyMode,
          slice: sheet.bottomOrRightSlot.slice,
          originXPt: halfWidthPt,
          topYPt: pageHeightPt,
          panelWidthPt: halfWidthPt,
          panelHeightPt: pageHeightPt,
          padMm: sheet.spec.printablePaddingMm,
          compactWidth: true,
        })
      );
    }
  } else if (sheet.topOrLeftSlot) {
    streamCmds.push(
      ...renderPanelPdfCommands({
        doc: sheet.topOrLeftSlot.doc,
        copyMode: sheet.topOrLeftSlot.copyMode,
        slice: sheet.topOrLeftSlot.slice,
        originXPt: 0,
        topYPt: pageHeightPt,
        panelWidthPt: pageWidthPt,
        panelHeightPt: pageHeightPt,
        padMm: sheet.spec.printablePaddingMm,
        compactWidth,
      })
    );
  }

  return streamCmds.join('\n');
}

function buildPdfDocumentFromPlannedSheets(params: {
  sheets: PlannedSheet[];
  title: string;
  subject: string;
}): Uint8Array {
  const { sheets, title, subject } = params;
  const spec = sheets[0]?.spec || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const mmToPt = (mm: number) => Number(((mm * 72) / 25.4).toFixed(2));
  const pageWidthPt = mmToPt(spec.sheetWidthMm);
  const pageHeightPt = mmToPt(spec.sheetHeightMm);

  const pageStreamContents = sheets.map((sheet) => renderPlannedSheetStream(sheet));
  const titleHex = toPdfUtf16Hex(title);
  const subjectHex = toPdfUtf16Hex(subject);

  const pageCount = pageStreamContents.length;
  const pageKidsRefs: string[] = [];
  const objects: string[] = ['', '', '', '', ''];
  const infoObjNum = 5;

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = 6 + i * 2;
    const contentObjNum = 7 + i * 2;
    const stream = pageStreamContents[i];
    pageKidsRefs.push(`${pageObjNum} 0 R`);
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt} ${pageHeightPt}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  objects[0] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageKidsRefs.join(' ')}] /Count ${pageCount} >>\nendobj\n`;
  objects[2] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n`;
  objects[3] = `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n`;
  objects[4] = `${infoObjNum} 0 obj\n<< /Title ${titleHex} /Subject ${subjectHex} /Producer (MiniTax Lite V2.0) >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoObjNum} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

/**
 * Generate real `%PDF-1.4` bytes for a single document using the unified sheet planner.
 * Supports all 5 active A4 Portrait modes + legacy archival layouts cleanly.
 */
export async function generateDocumentPdfBytes(
  doc: FinancialDocument,
  settings: ShopSettings,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL',
  layoutOverride?: PrintLayoutMode
): Promise<Uint8Array> {
  const activeLayout: PrintLayoutMode =
    layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;

  const win =
    typeof window !== 'undefined'
      ? (window as unknown as {
          minitaxElectronAPI?: {
            saveDocumentPdf?: (payload: {
              docNo: string;
              issueDate: string;
              relativePath: string;
              printLayout: PrintLayoutMode;
              htmlContent: string;
              returnPdfBytes?: boolean;
            }) => Promise<{ ok: boolean; savedPath?: string; pdfBytesBase64?: string }>;
          };
        })
      : undefined;

  if (win?.minitaxElectronAPI?.saveDocumentPdf) {
    const htmlContent = buildPrintableDocumentHtml({
      document: doc,
      settings,
      copyMode,
      layout: activeLayout,
    });
    const res = await win.minitaxElectronAPI.saveDocumentPdf({
      docNo: doc.documentNumber,
      issueDate: doc.issueDate,
      relativePath: getCanonicalPdfRelativePath(doc),
      printLayout: activeLayout,
      htmlContent,
      returnPdfBytes: true,
    });
    if (res?.ok && res.pdfBytesBase64) {
      return decodeBase64ToUint8Array(res.pdfBytesBase64);
    }
  }

  const docMeta = DOCUMENT_TYPE_LABELS_TH[doc.documentType];
  const spec = PRINT_LAYOUT_SPECS[activeLayout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const sheets = planSheetsForDocuments([doc], activeLayout, settings, copyMode);

  const contractMetaPart =
    doc.contractNumber && doc.contractNumber.trim()
      ? ` | สัญญา: ${doc.contractNumber.trim()}`
      : '';

  return buildPdfDocumentFromPlannedSheets({
    sheets,
    title: `${doc.documentNumber} - ${docMeta.title} (${spec.labelTh})`,
    subject: `${doc.sellerSnapshot.shopName} | ผู้ซื้อ: ${doc.buyerSnapshot.name}${contractMetaPart} | วันที่: ${formatBuddhistDate(
      doc.issueDate
    )} | ยอดรวม ${formatSatang(doc.grandTotalSatang)} บาท (${doc.thaiAmountInWords})`,
  });
}

/**
 * Generate combined multi-page `%PDF-1.4` bytes for multiple documents using the unified sheet planner.
 * Ideal for bulk export ("ส่งออก PDF รวมหลายเอกสาร") and 2-documents-per-sheet printing.
 */
export async function generateBulkDocumentPdfBytes(
  docs: FinancialDocument[],
  settings: ShopSettings,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL',
  layoutOverride?: PrintLayoutMode
): Promise<{ bytes: Uint8Array; sheetCount: number }> {
  if (!docs || docs.length === 0) {
    throw new Error('ไม่มีเอกสารสำหรับสร้างไฟล์ PDF');
  }

  const activeLayout: PrintLayoutMode =
    layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const spec = PRINT_LAYOUT_SPECS[activeLayout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const sheets = planSheetsForDocuments(docs, activeLayout, settings, copyMode);

  const win =
    typeof window !== 'undefined'
      ? (window as unknown as {
          minitaxElectronAPI?: {
            saveDocumentPdf?: (payload: {
              docNo: string;
              issueDate: string;
              relativePath: string;
              printLayout: PrintLayoutMode;
              htmlContent: string;
              returnPdfBytes?: boolean;
            }) => Promise<{ ok: boolean; savedPath?: string; pdfBytesBase64?: string }>;
          };
        })
      : undefined;

  if (win?.minitaxElectronAPI?.saveDocumentPdf) {
    const htmlContent = buildBulkPrintableDocumentHtml({
      documents: docs,
      settings,
      copyMode,
      layout: activeLayout,
    });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const firstDate = docs[0].issueDate || new Date().toISOString().slice(0, 10);
    const buddhistYear = (Number(firstDate.slice(0, 4)) || 2026) + 543;
    const month = firstDate.slice(5, 7) || '11';
    const res = await win.minitaxElectronAPI.saveDocumentPdf({
      docNo: `BATCH-${docs.length}-DOCS`,
      issueDate: firstDate,
      relativePath: `Documents/${buddhistYear}/${month}/MiniTax_Batch_${docs.length}_${stamp}.pdf`,
      printLayout: activeLayout,
      htmlContent,
      returnPdfBytes: true,
    });
    if (res?.ok && res.pdfBytesBase64) {
      return {
        bytes: decodeBase64ToUint8Array(res.pdfBytesBase64),
        sheetCount: sheets.length,
      };
    }
  }

  const firstDoc = docs[0];
  const lastDoc = docs[docs.length - 1];
  const bytes = buildPdfDocumentFromPlannedSheets({
    sheets,
    title: `MiniTax Lite V2.0 Batch PDF (${docs.length} Documents - ${spec.labelTh})`,
    subject: `${docs[0].sellerSnapshot.shopName} | ${firstDoc.documentNumber} - ${lastDoc.documentNumber} (${docs.length} เอกสาร, ${sheets.length} แผ่น)`,
  });

  return { bytes, sheetCount: sheets.length };
}

/**
 * Trigger browser or desktop download of an actual `.pdf` file for a document.
 */
export async function downloadDocumentPdfFile(
  doc: FinancialDocument,
  settings: ShopSettings,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL',
  layoutOverride?: PrintLayoutMode
): Promise<string> {
  const activeLayout = layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const pdfBytes = await generateDocumentPdfBytes(doc, settings, copyMode, activeLayout);
  const spec = PRINT_LAYOUT_SPECS[activeLayout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const suffix = spec.isDualCopy
    ? 'ต้นฉบับและสำเนา'
    : copyMode === 'ORIGINAL'
    ? 'ต้นฉบับ'
    : 'สำเนา';
  const fileName = `${doc.documentNumber}_${suffix}.pdf`;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return fileName;
}

/**
 * Download a combined multi-page `.pdf` file for multiple selected documents.
 */
export async function downloadBulkCombinedPdfFile(
  docs: FinancialDocument[],
  settings: ShopSettings,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL',
  layoutOverride?: PrintLayoutMode
): Promise<{ fileName: string; sheetCount: number; docCount: number }> {
  const activeLayout = layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const { bytes, sheetCount } = await generateBulkDocumentPdfBytes(
    docs,
    settings,
    copyMode,
    activeLayout
  );
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const fileName = `MiniTax_Combined_${docs.length}docs_${stamp}.pdf`;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  return { fileName, sheetCount, docCount: docs.length };
}
