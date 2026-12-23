import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, X, FileCheck2 } from 'lucide-react';
import {
  FinancialDocument,
  PrintLayoutMode,
  ShopSettings,
} from '../types/minitax';
import {
  DOCUMENT_TYPE_LABELS_TH,
  getPdfExportLimitationNoticeTh,
  isDesktopPdfEngineAvailable,
} from '../utils/documentLabels';
import {
  DEFAULT_PRINT_LAYOUT,
  getPrintPageCssRule,
  normalizeSelectablePrintLayout,
  planSheetsForDocuments,
  PRINT_LAYOUT_OPTIONS,
  PRINT_LAYOUT_SPECS,
} from '../utils/printLayout';
import { PrintableDocumentSheets } from './PrintableDocumentSheet';

import { getElectronBridge } from '../repositories/electronRepository';
import { buildBulkPrintableDocumentHtml } from '../utils/printDocumentHtml';
import { PRINT_FAILED_AFTER_SAVE_MESSAGE } from '../utils/issuanceWorkflow';
import { ToastVariant } from './ToastNotification';

interface A4DocumentPreviewModalProps {
  document?: FinancialDocument;
  documents?: FinancialDocument[];
  settings: ShopSettings;
  initialLayout?: PrintLayoutMode;
  initialCopyMode?: 'ORIGINAL' | 'COPY';
  onClose: () => void;
  onNotifyToast?: (
    toast: { variant: ToastVariant; title: string; description?: string },
    autoCloseMs?: number
  ) => string;
}

const MAX_SCREEN_PREVIEW_SHEETS = 12;

export const A4DocumentPreviewModal: React.FC<A4DocumentPreviewModalProps> = ({
  document: singleDoc,
  documents: bulkDocs,
  settings,
  initialLayout,
  initialCopyMode = 'ORIGINAL',
  onClose,
  onNotifyToast,
}) => {
  const targetDocs =
    bulkDocs && bulkDocs.length > 0 ? bulkDocs : singleDoc ? [singleDoc] : [];
  const isBulk = targetDocs.length > 1;
  const primaryDoc = targetDocs[0];

  const [copyMode, setCopyMode] = useState<'ORIGINAL' | 'COPY'>(initialCopyMode);
  const [printLayout, setPrintLayout] = useState<PrintLayoutMode>(
    initialLayout ||
      (isBulk
        ? 'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
        : normalizeSelectablePrintLayout(settings.printLayout))
  );
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printingNow, setPrintingNow] = useState(false);
  const [printPortalHost, setPrintPortalHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.document === 'undefined') return;
    let host = window.document.getElementById('minitax-print-root');
    if (!host) {
      host = window.document.createElement('div');
      host.id = 'minitax-print-root';
      window.document.body.appendChild(host);
    }
    setPrintPortalHost(host);
    return () => {
      if (host && host.parentNode) {
        host.parentNode.removeChild(host);
      }
    };
  }, []);

  if (!primaryDoc) return null;

  const docMeta = DOCUMENT_TYPE_LABELS_TH[primaryDoc.documentType];
  const layoutSpec =
    PRINT_LAYOUT_SPECS[printLayout] || PRINT_LAYOUT_SPECS[DEFAULT_PRINT_LAYOUT];
  const plannedSheets = planSheetsForDocuments(targetDocs, printLayout, settings, copyMode);
  const sheetCount = plannedSheets.length;
  const hasHalfPageMultiSheetOverflow =
    layoutSpec.isHalfPage &&
    plannedSheets.some(
      (s) =>
        (s.topOrLeftSlot && s.topOrLeftSlot.slice.totalPages > 1) ||
        (s.bottomOrRightSlot && s.bottomOrRightSlot.slice.totalPages > 1)
    );

  const handlePrint = async () => {
    if (printingNow) return;
    setPrintingNow(true);
    try {
      const bridge = getElectronBridge();
      if (bridge?.printDocument) {
        const htmlContent = buildBulkPrintableDocumentHtml({
          documents: targetDocs,
          settings,
          copyMode,
          layout: printLayout,
        });
        const result = await bridge.printDocument({ htmlContent, printLayout });
        if (!result.ok) {
          onNotifyToast?.({
            variant: 'warning',
            title: isBulk
              ? 'ไม่สามารถพิมพ์ชุดเอกสารได้'
              : PRINT_FAILED_AFTER_SAVE_MESSAGE,
            description: result.error,
          });
        }
        return;
      }

      const host = window.document.getElementById('minitax-print-root');
      if (!host || !host.querySelector('.minitax-print-sheet')) {
        onNotifyToast?.({
          variant: 'warning',
          title: 'ไม่สามารถพิมพ์เอกสารได้',
          description: 'เนื้อหาสำหรับพิมพ์ยังไม่พร้อม กรุณาลองกดพิมพ์อีกครั้ง',
        });
        return;
      }

      if (typeof window.print !== 'function') {
        onNotifyToast?.({
          variant: 'warning',
          title: 'ไม่สามารถพิมพ์เอกสารได้',
          description: 'ไม่พบคำสั่งพิมพ์ของเบราว์เซอร์',
        });
        return;
      }

      window.print();
    } catch (err) {
      onNotifyToast?.({
        variant: 'warning',
        title: 'ไม่สามารถพิมพ์เอกสารได้',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setPrintingNow(false);
    }
  };

  const handleDownloadRealPdf = async () => {
    setDownloadingPdf(true);
    try {
      const effectiveSettings = {
        ...settings,
        printLayout,
        paperSize: layoutSpec.pageSize,
        orientation: layoutSpec.orientation,
      };
      if (isBulk) {
        const { downloadBulkCombinedPdfFile } = await import('../utils/pdfEngine');
        const result = await downloadBulkCombinedPdfFile(
          targetDocs,
          effectiveSettings,
          copyMode,
          printLayout
        );
        onNotifyToast?.({
          variant: 'success',
          title: `ส่งออก PDF รวมสำเร็จ (${result.docCount} เอกสาร · ${result.sheetCount} แผ่น)`,
          description: result.fileName,
        });
      } else {
        const { downloadDocumentPdfFile } = await import('../utils/pdfEngine');
        const savedTarget = await downloadDocumentPdfFile(
          primaryDoc,
          effectiveSettings,
          copyMode,
          printLayout,
          { saveAsDialog: isDesktopPdfEngineAvailable() }
        );
        if (!savedTarget) return;
        onNotifyToast?.({
          variant: 'success',
          title: 'สร้างไฟล์ PDF สำเร็จ',
          description: savedTarget,
        });
      }
    } catch (err) {
      onNotifyToast?.({
        variant: 'error',
        title: 'ไม่สามารถสร้างไฟล์ PDF ได้',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <>
      {/* Screen-only Preview Modal (Completely hidden during @media print) */}
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={
          isBulk
            ? `ตัวอย่างพิมพ์ชุดเอกสาร ${targetDocs.length} รายการ`
            : `ตัวอย่างเอกสาร ${primaryDoc.documentNumber}`
        }
      >
        <div className="relative w-full max-w-[1240px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden my-auto">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-3">
              <FileCheck2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isBulk
                    ? `พิมพ์ชุดเอกสาร (${targetDocs.length} เอกสาร)`
                    : `${docMeta.title} — ${primaryDoc.documentNumber}`}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  รูปแบบ: {layoutSpec.labelTh} ({layoutSpec.sheetWidthMm} ×{' '}
                  {layoutSpec.sheetHeightMm} มม.) · {sheetCount} แผ่น · พิมพ์ซ้ำได้ไม่เปลี่ยนเลขที่เดิม
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                id="preview-print-layout-select"
                aria-label="เลือกรูปแบบการพิมพ์"
                value={normalizeSelectablePrintLayout(printLayout)}
                onChange={(e) => setPrintLayout(e.target.value as PrintLayoutMode)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                {PRINT_LAYOUT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.labelTh}
                  </option>
                ))}
              </select>

              {layoutSpec.isDualCopy ? (
                <span className="px-3 py-1.5 text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded-lg">
                  บน: ต้นฉบับ | ล่าง: สำเนา
                </span>
              ) : (
                <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setCopyMode('ORIGINAL')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      copyMode === 'ORIGINAL'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    ต้นฉบับ
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyMode('COPY')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      copyMode === 'COPY'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    สำเนา
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={printingNow}
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                {printingNow ? 'กำลังสั่งพิมพ์...' : `พิมพ์ (${sheetCount} แผ่น)`}
              </button>

              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handleDownloadRealPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {isBulk ? 'PDF รวมไฟล์' : 'PDF'}
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่างตัวอย่างเอกสาร"
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {!isDesktopPdfEngineAvailable() && getPdfExportLimitationNoticeTh() && (
            <div className="px-5 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              {getPdfExportLimitationNoticeTh()}
            </div>
          )}

          {hasHalfPageMultiSheetOverflow && (
            <div className="px-5 py-2 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span>
                เอกสารมีรายการหรือรายละเอียดเครื่องจำนวนมาก ระบบแบ่งพิมพ์อัตโนมัติในโหมดครึ่งหน้าเพื่อไม่ให้ข้อมูลถูกตัดขาด — แนะนำใช้{' '}
                <strong>A4 แนวตั้ง เต็มหน้า</strong> เพื่อให้อ่านสะดวกขึ้น
              </span>
              <button
                type="button"
                onClick={() => setPrintLayout('A4_PORTRAIT')}
                className="px-2.5 py-1 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md transition-colors whitespace-nowrap"
              >
                สลับเป็น A4 แนวตั้ง เต็มหน้า
              </button>
            </div>
          )}

          {sheetCount > MAX_SCREEN_PREVIEW_SHEETS && (
            <div className="px-5 py-2 bg-blue-50 border-b border-blue-200 text-xs font-medium text-blue-900">
              แสดงตัวอย่าง {MAX_SCREEN_PREVIEW_SHEETS} แผ่นแรกจากทั้งหมด {sheetCount} แผ่น เพื่อความรวดเร็ว (เมื่อกดพิมพ์หรือส่งออก PDF จะได้ครบทั้งหมด {sheetCount} แผ่น)
            </div>
          )}

          {/* Interactive Screen Preview Viewport */}
          <div className="p-5 bg-slate-200/70 dark:bg-slate-950 max-h-[80vh] overflow-auto">
            <PrintableDocumentSheets
              documents={targetDocs}
              settings={settings}
              printLayout={printLayout}
              copyMode={copyMode}
              forPrintPortal={false}
              maxScreenPreviewSheets={MAX_SCREEN_PREVIEW_SHEETS}
            />
          </div>
        </div>
      </div>

      {/* Dedicated Print Root Portal (Outside Modal/Scrollbars — Used solely by @media print) */}
      {printPortalHost &&
        createPortal(
          <>
            <style>{getPrintPageCssRule(printLayout)}</style>
            <PrintableDocumentSheets
              documents={targetDocs}
              settings={settings}
              printLayout={printLayout}
              copyMode={copyMode}
              forPrintPortal={true}
            />
          </>,
          printPortalHost
        )}
    </>
  );
};
