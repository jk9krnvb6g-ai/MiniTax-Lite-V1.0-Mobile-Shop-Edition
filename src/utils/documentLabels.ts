import { DocumentType } from '../types/minitax';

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

export function isDesktopPdfEngineAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const api = (
    window as unknown as {
      minitaxElectronAPI?: { renderHtmlToPdf?: unknown; saveDocumentPdf?: unknown };
    }
  ).minitaxElectronAPI;
  return Boolean(api && (api.renderHtmlToPdf || api.saveDocumentPdf));
}

export function getPdfExportLimitationNoticeTh(): string | null {
  return isDesktopPdfEngineAvailable() ? null : PDF_DEV_BROWSER_LIMITATION_TH;
}

