import React, { useEffect } from 'react';
import { AlertTriangle, FileCheck2, Loader2, Printer, X } from 'lucide-react';
import { formatSatang } from '../utils/finance';
import { IssuanceConfirmationSummary } from '../utils/issuanceWorkflow';

interface IssueConfirmationDialogProps {
  open: boolean;
  summary: IssuanceConfirmationSummary;
  openPrintAfter: boolean;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const IssueConfirmationDialog: React.FC<IssueConfirmationDialogProps> = ({
  open,
  summary,
  openPrintAfter,
  isSubmitting,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isSubmitting, onCancel]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="issue-confirm-dialog-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2
              id="issue-confirm-dialog-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              ยืนยันการออกเอกสาร?
            </h2>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            aria-label="ปิดหน้าต่างยืนยัน"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Rows */}
        <div className="p-5 space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-400">
            กรุณาตรวจสอบรายละเอียดให้ถูกต้องก่อนบันทึกและรันเลขที่เอกสารจริง
          </p>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 divide-y divide-slate-200 dark:divide-slate-800">
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">ประเภทเอกสาร</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-right">
                {summary.documentTypeLabel}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">ชื่อลูกค้า</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 text-right break-words max-w-[65%]">
                {summary.buyerName}
              </span>
            </div>

            {summary.contractNumber && (
              <div className="flex items-center justify-between gap-4 px-4 py-2.5">
                <span className="text-slate-500 dark:text-slate-400">เลขที่สัญญา</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 text-right">
                  {summary.contractNumber}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">จำนวนรายการสินค้า</span>
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {summary.itemCount} รายการ
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">ราคาก่อน VAT</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                ฿{formatSatang(summary.beforeVatSatang)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">VAT</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                ฿{formatSatang(summary.vatSatang)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3 bg-blue-50/60 dark:bg-blue-950/30">
              <span className="font-bold text-slate-900 dark:text-white">ยอดชำระทั้งหมด</span>
              <span className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                ฿{formatSatang(summary.grandTotalSatang)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">วิธีและสถานะการชำระเงิน</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                {summary.paymentSummaryText}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50"
          >
            ยกเลิก
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                กำลังดำเนินการบันทึก...
              </>
            ) : openPrintAfter ? (
              <>
                <Printer className="w-4 h-4" />
                ยืนยันออกเอกสารและพิมพ์
              </>
            ) : (
              <>
                <FileCheck2 className="w-4 h-4" />
                ยืนยันออกเอกสาร
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

interface UnsavedExitConfirmationDialogProps {
  open: boolean;
  onStay: () => void;
  onLeaveWithoutSaving: () => void;
}

export const UnsavedExitConfirmationDialog: React.FC<UnsavedExitConfirmationDialogProps> = ({
  open,
  onStay,
  onLeaveWithoutSaving,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onStay();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onStay]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-exit-dialog-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 flex items-center gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
          <h2
            id="unsaved-exit-dialog-title"
            className="text-sm font-bold text-amber-950 dark:text-amber-100"
          >
            มีข้อมูลที่ยังไม่ได้บันทึกในหน้าออกบิล
          </h2>
        </div>

        <div className="p-5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          คุณกำลังกรอกข้อมูลในหน้าออกบิลและยังไม่ได้ออกเอกสารหรือบันทึกร่าง หากเปลี่ยนหน้าตอนนี้ ข้อมูลที่กรอกไว้อาจสูญหาย ต้องการออกจากหน้านี้หรือไม่?
        </div>

        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onStay}
            className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            อยู่หน้าออกบิลต่อ
          </button>
          <button
            type="button"
            onClick={onLeaveWithoutSaving}
            className="px-4 py-2 text-xs font-semibold text-red-700 dark:text-red-300 bg-white dark:bg-slate-900 border border-red-300 dark:border-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
          >
            ออกโดยไม่บันทึก
          </button>
        </div>
      </div>
    </div>
  );
};

import { useState } from 'react';
import { FinancialDocument, PrintLayoutMode, ShopSettings } from '../types/minitax';
import {
  normalizeSelectablePrintLayout,
  planSheetsForDocuments,
  PRINT_LAYOUT_OPTIONS,
  PRINT_LAYOUT_SPECS,
} from '../utils/printLayout';

interface BulkPrintConfirmationDialogProps {
  open: boolean;
  documents: FinancialDocument[];
  settings: ShopSettings;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: (layout: PrintLayoutMode, copyMode: 'ORIGINAL' | 'COPY') => void;
}

export const BulkPrintConfirmationDialog: React.FC<BulkPrintConfirmationDialogProps> = ({
  open,
  documents,
  settings,
  isSubmitting,
  onCancel,
  onConfirm,
}) => {
  const defaultLayout: PrintLayoutMode =
    documents.length >= 2
      ? 'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
      : normalizeSelectablePrintLayout(settings.printLayout);

  const [selectedLayout, setSelectedLayout] = useState<PrintLayoutMode>(defaultLayout);
  const [copyMode, setCopyMode] = useState<'ORIGINAL' | 'COPY'>('ORIGINAL');

  useEffect(() => {
    if (!open) return;
    setSelectedLayout(
      documents.length >= 2
        ? 'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
        : normalizeSelectablePrintLayout(settings.printLayout)
    );
    setCopyMode('ORIGINAL');
  }, [open, documents.length, settings.printLayout]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isSubmitting, onCancel]);

  if (!open || documents.length === 0) return null;

  const spec =
    PRINT_LAYOUT_SPECS[selectedLayout] || PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY;
  const plannedSheets = planSheetsForDocuments(documents, selectedLayout, settings, copyMode);
  const estimatedSheetCount = plannedSheets.length;

  return (
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-print-confirm-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-2.5">
            <Printer className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h2
              id="bulk-print-confirm-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              ยืนยันการพิมพ์เอกสารที่เลือก?
            </h2>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            aria-label="ปิดหน้าต่างยืนยันการพิมพ์"
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 divide-y divide-slate-200 dark:divide-slate-800">
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">จำนวนเอกสารที่เลือก</span>
              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {documents.length} เอกสาร
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-slate-500 dark:text-slate-400">ลำดับเอกสาร</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 text-right">
                {documents.length === 1
                  ? documents[0].documentNumber
                  : `${documents[0].documentNumber} ถึง ${documents[documents.length - 1].documentNumber}`}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5 bg-blue-50/60 dark:bg-blue-950/30">
              <span className="font-bold text-slate-900 dark:text-white">
                จำนวนแผ่นกระดาษ A4 โดยประมาณ
              </span>
              <span
                data-testid="bulk-print-estimated-sheets"
                className="text-base font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400"
              >
                {estimatedSheetCount} แผ่น
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="bulk-print-layout-select"
              className="block font-bold text-slate-800 dark:text-slate-200"
            >
              รูปแบบการพิมพ์ (A4 แนวตั้ง)
            </label>
            <select
              id="bulk-print-layout-select"
              value={selectedLayout}
              onChange={(e) => setSelectedLayout(e.target.value as PrintLayoutMode)}
              className="w-full px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg text-sm font-semibold bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {PRINT_LAYOUT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.labelTh}
                </option>
              ))}
            </select>
            <p className="text-slate-500 dark:text-slate-400">{spec.shortDescTh}</p>
          </div>

          {!spec.isDualCopy && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                ประเภทหัวเอกสาร
              </span>
              <div className="flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setCopyMode('ORIGINAL')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    copyMode === 'ORIGINAL'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  ต้นฉบับ
                </button>
                <button
                  type="button"
                  onClick={() => setCopyMode('COPY')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    copyMode === 'COPY'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  สำเนา
                </button>
              </div>
            </div>
          )}

          <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 leading-relaxed">
            พิมพ์จากข้อมูลเอกสารเดิมที่บันทึกไว้ ไม่สร้างรายการขายหรือรันเลขที่เอกสารใหม่
          </div>
        </div>

        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => onConfirm(selectedLayout, copyMode)}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                กำลังเตรียมพิมพ์...
              </>
            ) : (
              <>
                <Printer className="w-4 h-4" />
                ยืนยันพิมพ์เอกสาร ({estimatedSheetCount} แผ่น)
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

