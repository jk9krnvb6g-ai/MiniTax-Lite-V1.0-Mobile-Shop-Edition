import { DocumentType, FinancialDocument, PrintLayoutMode, ShopSettings } from '../types/minitax';
import {
  DEFAULT_PRINT_LAYOUT,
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

export const PDF_DEV_BROWSER_LIMITATION_TH =
  'โหมด DEV Browser Preview ไม่สามารถเรียกใช้ Electron PDF Engine เพื่อสร้างไฟล์ PDF ภาษาไทยได้โดยตรง กรุณาใช้ปุ่ม "พิมพ์ / บันทึกเป็น PDF ผ่านเบราว์เซอร์" หรือส่งออกผ่านโปรแกรม MiniTax Desktop';

export class PdfEngineUnavailableError extends Error {
  readonly code = 'PDF_ENGINE_UNAVAILABLE';
  constructor(message = PDF_DEV_BROWSER_LIMITATION_TH) {
    super(message);
    this.name = 'PdfEngineUnavailableError';
  }
}

export class PdfRenderError extends Error {
  readonly code = 'PDF_RENDER_FAILED';
  constructor(message: string) {
    super(message);
    this.name = 'PdfRenderError';
  }
}

interface ElectronPdfBridge {
  saveDocumentPdf?: (payload: {
    docNo: string;
    issueDate: string;
    relativePath: string;
    printLayout: PrintLayoutMode;
    htmlContent: string;
    returnPdfBytes?: boolean;
    overwrite?: boolean;
  }) => Promise<{
    ok: boolean;
    savedPath?: string;
    preservedExisting?: boolean;
    pdfBytesBase64?: string;
    error?: string;
  }>;
  renderHtmlToPdf?: (payload: {
    htmlContent: string;
    defaultFileName?: string;
    relativePath?: string;
    printLayout?: PrintLayoutMode;
    landscape?: boolean;
    pageSize?: 'A4' | 'A5';
    saveAsDialog?: boolean;
    returnPdfBytes?: boolean;
  }) => Promise<{
    ok: boolean;
    savedPath?: string;
    canceled?: boolean;
    pdfBytesBase64?: string;
    error?: string;
  }>;
  saveBinaryFile?: (payload: {
    defaultFileName: string;
    relativePath?: string;
    bytesBase64: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    saveAsDialog?: boolean;
  }) => Promise<{
    ok: boolean;
    savedPath?: string;
    canceled?: boolean;
    error?: string;
  }>;
}

function getElectronPdfBridge(): ElectronPdfBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { minitaxElectronAPI?: ElectronPdfBridge }).minitaxElectronAPI;
  return api || null;
}

export function isDesktopPdfEngineAvailable(): boolean {
  const bridge = getElectronPdfBridge();
  return Boolean(bridge && (bridge.renderHtmlToPdf || bridge.saveDocumentPdf));
}

export function getPdfExportLimitationNoticeTh(): string | null {
  return isDesktopPdfEngineAvailable() ? null : PDF_DEV_BROWSER_LIMITATION_TH;
}

/**
 * Resolve canonical relative archive path for an original document PDF:
 * Documents/{BUDDHIST_YEAR}/{MONTH}/{DOCUMENT_NUMBER}.pdf
 */
export function getCanonicalPdfRelativePath(
  doc: Pick<FinancialDocument, 'issueDate' | 'documentNumber'>
): string {
  const cleanDate = doc.issueDate && doc.issueDate.length >= 7 ? doc.issueDate : '2026-12-01';
  const yearNum = Number(cleanDate.slice(0, 4)) || 2026;
  const buddhistYear = yearNum + 543;
  const month = cleanDate.slice(5, 7) || '12';
  const safeDocNo = (doc.documentNumber || 'DRAFT').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `Documents/${buddhistYear}/${month}/${safeDocNo}.pdf`;
}

export function decodeBase64ToUint8Array(base64: string): Uint8Array {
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

export function encodeUint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function assertValidPdfBytes(bytes: Uint8Array, contextLabel: string): void {
  if (!bytes || bytes.byteLength < 16) {
    throw new PdfRenderError(`ไม่สามารถสร้างไฟล์ PDF (${contextLabel}) ได้สมบูรณ์: ข้อมูลว่างเปล่า`);
  }
  const header = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4]);
  if (header !== '%PDF-') {
    throw new PdfRenderError(`ไม่สามารถสร้างไฟล์ PDF (${contextLabel}) ได้สมบูรณ์: โครงสร้าง PDF ไม่ถูกต้อง`);
  }
}

export function triggerBlobDownloadInBrowser(blob: Blob, fileName: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Render arbitrary UTF-8 Thai HTML to genuine PDF bytes using Electron webContents.printToPDF.
 * Strictly refuses to fall back to any ASCII/Courier generator.
 */
export async function renderHtmlToPdfBytes(params: {
  htmlContent: string;
  contextLabel: string;
  printLayout?: PrintLayoutMode;
  landscape?: boolean;
  pageSize?: 'A4' | 'A5';
  defaultFileName?: string;
  relativePath?: string;
  saveAsDialog?: boolean;
}): Promise<{ bytes: Uint8Array; savedPath?: string; canceled?: boolean }> {
  const bridge = getElectronPdfBridge();
  if (!bridge?.renderHtmlToPdf) {
    throw new PdfEngineUnavailableError();
  }

  const res = await bridge.renderHtmlToPdf({
    htmlContent: params.htmlContent,
    defaultFileName: params.defaultFileName,
    relativePath: params.relativePath,
    printLayout: params.printLayout,
    landscape: params.landscape,
    pageSize: params.pageSize,
    saveAsDialog: params.saveAsDialog,
    returnPdfBytes: true,
  });

  if (res?.canceled) {
    return { bytes: new Uint8Array(), canceled: true };
  }

  if (!res?.ok || !res.pdfBytesBase64) {
    throw new PdfRenderError(
      `ไม่สามารถสร้างไฟล์ PDF (${params.contextLabel}) ได้: ${
        res?.error || 'Electron PDF Engine ไม่ตอบกลับข้อมูล'
      } กรุณาลองใหม่อีกครั้ง`
    );
  }

  const bytes = decodeBase64ToUint8Array(res.pdfBytesBase64);
  assertValidPdfBytes(bytes, params.contextLabel);
  return { bytes, savedPath: res.savedPath };
}

/**
 * Save Original Document Archive PDF cleanly to Documents/{BE_YEAR}/{MONTH}/{DOC_NO}.pdf.
 * NEVER overwrites an existing canonical original PDF.
 */
export async function archiveOriginalDocumentPdf(
  doc: FinancialDocument,
  settings: ShopSettings,
  layoutOverride?: PrintLayoutMode
): Promise<{ ok: boolean; savedPath?: string; preservedExisting?: boolean; bytes?: Uint8Array }> {
  const bridge = getElectronPdfBridge();
  if (!bridge?.saveDocumentPdf) {
    throw new PdfEngineUnavailableError();
  }
  const activeLayout: PrintLayoutMode =
    layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const htmlContent = buildPrintableDocumentHtml({
    document: doc,
    settings,
    copyMode: 'ORIGINAL',
    layout: activeLayout,
  });
  const res = await bridge.saveDocumentPdf({
    docNo: doc.documentNumber,
    issueDate: doc.issueDate,
    relativePath: getCanonicalPdfRelativePath(doc),
    printLayout: activeLayout,
    htmlContent,
    returnPdfBytes: true,
    overwrite: false,
  });
  if (!res?.ok) {
    throw new PdfRenderError(
      `ไม่สามารถจัดเก็บไฟล์ PDF ต้นฉบับ (${doc.documentNumber}) ได้: ${
        res?.error || 'เกิดข้อผิดพลาดในการสร้างไฟล์'
      }`
    );
  }
  const bytes = res.pdfBytesBase64 ? decodeBase64ToUint8Array(res.pdfBytesBase64) : undefined;
  if (bytes) assertValidPdfBytes(bytes, doc.documentNumber);
  return {
    ok: true,
    savedPath: res.savedPath,
    preservedExisting: Boolean(res.preservedExisting),
    bytes,
  };
}

/**
 * Generate real Thai PDF bytes for a single document (copy / historical reprint / export).
 * Uses the exact same unified HTML template as Preview & Printing, and NEVER overwrites the canonical archive.
 */
export async function generateDocumentPdfBytes(
  doc: FinancialDocument,
  settings: ShopSettings,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL',
  layoutOverride?: PrintLayoutMode
): Promise<Uint8Array> {
  const activeLayout: PrintLayoutMode =
    layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const htmlContent = buildPrintableDocumentHtml({
    document: doc,
    settings,
    copyMode,
    layout: activeLayout,
  });

  const bridge = getElectronPdfBridge();
  if (bridge?.renderHtmlToPdf) {
    const rendered = await renderHtmlToPdfBytes({
      htmlContent,
      contextLabel: doc.documentNumber,
      printLayout: activeLayout,
    });
    return rendered.bytes;
  }

  // Fallback ONLY to non-overwriting saveDocumentPdf if running an older preload bridge
  if (bridge?.saveDocumentPdf) {
    const stamp = Date.now();
    const res = await bridge.saveDocumentPdf({
      docNo: doc.documentNumber,
      issueDate: doc.issueDate,
      relativePath: `Reports/Reprints/${(doc.documentNumber || 'DOC').replace(/[^a-zA-Z0-9_-]/g, '_')}_${copyMode}_${stamp}.pdf`,
      printLayout: activeLayout,
      htmlContent,
      returnPdfBytes: true,
      overwrite: true,
    });
    if (res?.ok && res.pdfBytesBase64) {
      const bytes = decodeBase64ToUint8Array(res.pdfBytesBase64);
      assertValidPdfBytes(bytes, doc.documentNumber);
      return bytes;
    }
    throw new PdfRenderError(
      `ไม่สามารถสร้างไฟล์ PDF (${doc.documentNumber}) ได้: ${res?.error || 'ไม่พบข้อมูล PDF'}`
    );
  }

  throw new PdfEngineUnavailableError();
}

/**
 * Generate real Thai combined multi-page PDF bytes for multiple documents using the unified HTML template.
 * NEVER falls back to legacy ASCII Courier PDF generation.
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
  const sheets = planSheetsForDocuments(docs, activeLayout, settings, copyMode);

  const htmlContent = buildBulkPrintableDocumentHtml({
    documents: docs,
    settings,
    copyMode,
    layout: activeLayout,
  });

  const bridge = getElectronPdfBridge();
  if (bridge?.renderHtmlToPdf) {
    const rendered = await renderHtmlToPdfBytes({
      htmlContent,
      contextLabel: `PDF รวม ${docs.length} เอกสาร`,
      printLayout: activeLayout,
    });
    return { bytes: rendered.bytes, sheetCount: sheets.length };
  }

  if (bridge?.saveDocumentPdf) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const res = await bridge.saveDocumentPdf({
      docNo: `BATCH-${docs.length}-DOCS`,
      issueDate: docs[0].issueDate || new Date().toISOString().slice(0, 10),
      relativePath: `Reports/Batch/MiniTax_Batch_${docs.length}_${stamp}.pdf`,
      printLayout: activeLayout,
      htmlContent,
      returnPdfBytes: true,
      overwrite: true,
    });
    if (res?.ok && res.pdfBytesBase64) {
      const bytes = decodeBase64ToUint8Array(res.pdfBytesBase64);
      assertValidPdfBytes(bytes, `PDF รวม ${docs.length} เอกสาร`);
      return { bytes, sheetCount: sheets.length };
    }
    throw new PdfRenderError(
      `ไม่สามารถสร้างไฟล์ PDF รวม (${docs.length} เอกสาร) ได้: ${res?.error || 'ไม่พบข้อมูล PDF'}`
    );
  }

  throw new PdfEngineUnavailableError();
}

/**
 * Download or save (via Electron Save Dialog when requested) a real Thai PDF file for a single document.
 */
export async function downloadDocumentPdfFile(
  doc: FinancialDocument,
  settings: ShopSettings,
  copyMode: 'ORIGINAL' | 'COPY' = 'ORIGINAL',
  layoutOverride?: PrintLayoutMode,
  options?: { saveAsDialog?: boolean }
): Promise<string> {
  const activeLayout = layoutOverride || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const spec = PRINT_LAYOUT_SPECS[activeLayout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const suffix = spec.isDualCopy
    ? 'ต้นฉบับและสำเนา'
    : copyMode === 'ORIGINAL'
    ? 'ต้นฉบับ'
    : 'สำเนา';
  const fileName = `${doc.documentNumber}_${suffix}.pdf`;

  const bridge = getElectronPdfBridge();
  if (bridge?.renderHtmlToPdf && options?.saveAsDialog) {
    const htmlContent = buildPrintableDocumentHtml({
      document: doc,
      settings,
      copyMode,
      layout: activeLayout,
    });
    const res = await renderHtmlToPdfBytes({
      htmlContent,
      contextLabel: doc.documentNumber,
      printLayout: activeLayout,
      defaultFileName: fileName,
      saveAsDialog: true,
    });
    if (res.canceled) return '';
    return res.savedPath || fileName;
  }

  const pdfBytes = await generateDocumentPdfBytes(doc, settings, copyMode, activeLayout);
  if (bridge?.saveBinaryFile && options?.saveAsDialog) {
    const saved = await bridge.saveBinaryFile({
      defaultFileName: fileName,
      bytesBase64: encodeUint8ArrayToBase64(pdfBytes),
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      saveAsDialog: true,
    });
    if (saved.canceled) return '';
    if (!saved.ok) throw new PdfRenderError(saved.error || 'ไม่สามารถบันทึกไฟล์ PDF ได้');
    return saved.savedPath || fileName;
  }

  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownloadInBrowser(blob, fileName);
  return fileName;
}

/**
 * Download a combined multi-page Thai `.pdf` file for multiple selected documents.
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

  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownloadInBrowser(blob, fileName);

  return { fileName, sheetCount, docCount: docs.length };
}
