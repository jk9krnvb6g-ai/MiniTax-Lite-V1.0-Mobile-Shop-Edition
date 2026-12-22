import React from 'react';
import {
  Ban,
  Clock,
  FileDown,
  FilePlus2,
  History,
  Pencil,
  Printer,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import { AuditLogRecord, FinancialDocument } from '../types/minitax';
import { formatBuddhistDate } from '../utils/finance';
import {
  formatAuditValuesPreview,
  getAuditActionLabelTh,
  getDocumentAuditTimeline,
  getDocumentStatusLabelTh,
  normalizeDocumentAuditAction,
} from '../utils/documentAudit';

interface DocumentAuditHistoryModalProps {
  document: FinancialDocument;
  auditLogs: AuditLogRecord[];
  onClose: () => void;
}

function formatThaiTimestamp(iso: string): string {
  if (!iso) return '-';
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 19);
  return `${formatBuddhistDate(datePart, true)}${timePart ? ` เวลา ${timePart} น.` : ''}`;
}

function getActionMeta(action: string): {
  icon: React.ComponentType<{ className?: string }>;
  dotClass: string;
  badgeClass: string;
} {
  const norm = normalizeDocumentAuditAction(action);
  switch (norm) {
    case 'CREATE':
      return {
        icon: FilePlus2,
        dotClass: 'bg-slate-600 text-white',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'ISSUE':
      return {
        icon: CheckCircle2,
        dotClass: 'bg-emerald-600 text-white',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'EDIT':
      return {
        icon: Pencil,
        dotClass: 'bg-[#D97706] text-white',
        badgeClass: 'bg-amber-50 text-[#D97706] border-amber-200',
      };
    case 'REPLACE':
      return {
        icon: RefreshCw,
        dotClass: 'bg-[#7C3AED] text-white',
        badgeClass: 'bg-violet-50 text-[#7C3AED] border-violet-200',
      };
    case 'CANCEL':
      return {
        icon: Ban,
        dotClass: 'bg-[#DC2626] text-white',
        badgeClass: 'bg-red-50 text-[#DC2626] border-red-200',
      };
    case 'SOFT_DELETE':
      return {
        icon: Trash2,
        dotClass: 'bg-[#EA580C] text-white',
        badgeClass: 'bg-orange-50 text-[#EA580C] border-orange-200',
      };
    case 'RESTORE':
      return {
        icon: RotateCcw,
        dotClass: 'bg-[#059669] text-white',
        badgeClass: 'bg-emerald-50 text-[#059669] border-emerald-200',
      };
    case 'PRINT':
      return {
        icon: Printer,
        dotClass: 'bg-[#2563EB] text-white',
        badgeClass: 'bg-blue-50 text-[#2563EB] border-blue-200',
      };
    case 'EXPORT_PDF':
      return {
        icon: FileDown,
        dotClass: 'bg-[#0891B2] text-white',
        badgeClass: 'bg-cyan-50 text-[#0891B2] border-cyan-200',
      };
    default:
      return {
        icon: History,
        dotClass: 'bg-slate-600 text-white',
        badgeClass: 'bg-slate-50 text-[#475569] border-[#E2E8F0]',
      };
  }
}

export const DocumentAuditHistoryModal: React.FC<DocumentAuditHistoryModalProps> = ({
  document,
  auditLogs,
  onClose,
}) => {
  const timeline = getDocumentAuditTimeline(auditLogs, document);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-2xl w-full max-h-[88vh] border border-slate-200 shadow-xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <History className="w-5 h-5 text-blue-600" />
              <h3 className="font-bold text-base text-slate-900">
                ประวัติการเปลี่ยนแปลงเอกสาร {document.documentNumber}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>ลูกค้า: {document.buyerSnapshot.name}</span>
              <span>•</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-slate-800">
                สถานะทางภาษี: {getDocumentStatusLabelTh(document.status)}
              </span>
              {document.isDeleted && (
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-orange-50 border border-orange-200 font-semibold text-orange-800">
                  สถานะการแสดงผล: ลบแล้ว (ซ่อน)
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1"
            aria-label="ปิดหน้าต่างประวัติ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          <div className="flex items-center gap-2 text-xs text-slate-600 bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              ประวัติการเปลี่ยนแปลงนี้ถูกบันทึกแบบอ่านอย่างเดียว เพื่อความโปร่งใสและการตรวจสอบทางภาษี (ไม่สามารถแก้ไขหรือลบได้)
            </span>
          </div>

          {timeline.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
              ยังไม่พบรายการประวัติการเปลี่ยนแปลงสำหรับเอกสารนี้
            </div>
          ) : (
            <div className="relative pl-6 space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {timeline.map((entry) => {
                const meta = getActionMeta(entry.action);
                const Icon = meta.icon;
                const prevRows = formatAuditValuesPreview(entry.previousValues);
                const nextRows = formatAuditValuesPreview(entry.newValues);

                return (
                  <div key={entry.id} className="relative">
                    <div
                      className={`absolute -left-6 top-1 w-6 h-6 rounded-full flex items-center justify-center ring-4 ring-white ${meta.dotClass}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-3.5 shadow-2xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-bold border ${meta.badgeClass}`}
                        >
                          {getAuditActionLabelTh(entry.action)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-mono">
                          <Clock className="w-3 h-3" />
                          {formatThaiTimestamp(entry.timestamp)}
                        </span>
                      </div>

                      {entry.details && (
                        <p className="text-xs text-slate-800 leading-relaxed">{entry.details}</p>
                      )}

                      {entry.reason && (
                        <div className="text-xs bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700">
                          <span className="font-semibold text-slate-900">เหตุผล:</span> {entry.reason}
                        </div>
                      )}

                      {(prevRows.length > 0 || nextRows.length > 0) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {prevRows.length > 0 && (
                            <div className="bg-rose-50/40 border border-rose-200/80 rounded-lg p-2.5 text-[11px] space-y-1">
                              <div className="font-bold text-rose-800">ข้อมูลเดิม</div>
                              {prevRows.map((row) => (
                                <div key={`prev-${entry.id}-${row.labelTh}`} className="flex justify-between gap-2">
                                  <span className="text-slate-600 shrink-0">{row.labelTh}:</span>
                                  <span className="text-slate-900 font-medium text-right break-all">
                                    {row.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          {nextRows.length > 0 && (
                            <div className="bg-emerald-50/40 border border-emerald-200/80 rounded-lg p-2.5 text-[11px] space-y-1">
                              <div className="font-bold text-emerald-800">ข้อมูลใหม่</div>
                              {nextRows.map((row) => (
                                <div key={`next-${entry.id}-${row.labelTh}`} className="flex justify-between gap-2">
                                  <span className="text-slate-600 shrink-0">{row.labelTh}:</span>
                                  <span className="text-slate-900 font-medium text-right break-all">
                                    {row.value}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-100 text-[11px] text-slate-500">
                        <span>ผู้ดำเนินการ: {entry.operatorInfo || 'DESKTOP'}</span>
                        {entry.applicationVersion && <span>เวอร์ชัน: V{entry.applicationVersion}</span>}
                        {entry.relatedDocumentId && (
                          <span className="font-mono">เอกสารที่เกี่ยวข้อง: {entry.relatedDocumentId}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
};
