import React, { useMemo, useState } from 'react';
import {
  Search,
  Printer,
  FileSpreadsheet,
  Ban,
  Receipt,
  FileMinus2,
  FileCheck,
  Smartphone,
  History,
  X,
} from 'lucide-react';
import {
  AuditLogRecord,
  DocumentStatus,
  DocumentType,
  FinancialDocument,
  ShopSettings,
} from '../types/minitax';
import { formatBuddhistDate, formatSatang, toBuddhistYear } from '../utils/finance';
import { exportDocumentsToExcel } from '../utils/exportEngine';

interface DocumentHistoryViewProps {
  settings: ShopSettings;
  documents: FinancialDocument[];
  auditLogs: AuditLogRecord[];
  onPreviewDocument: (doc: FinancialDocument, copyMode?: 'ORIGINAL' | 'COPY') => void;
  onCancelDocument: (docId: string, reason: string) => void;
  onCreateRelatedDocument: (
    mode: 'FOLLOW_UP_RECEIPT' | 'CREDIT_NOTE' | 'REPLACE_STAX_WITH_TAX',
    sourceDocument: FinancialDocument
  ) => void;
}

export const DocumentHistoryView: React.FC<DocumentHistoryViewProps> = ({
  settings,
  documents,
  auditLogs,
  onPreviewDocument,
  onCancelDocument,
  onCreateRelatedDocument,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [imeiQuery, setImeiQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<DocumentType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'ALL'>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Cancellation modal state
  const [cancellingDoc, setCancellingDoc] = useState<FinancialDocument | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Audit history modal state
  const [showAuditModal, setShowAuditModal] = useState(false);

  const availableYears = useMemo(() => {
    const s = new Set<string>();
    documents.forEach((d) => s.add(d.issueDate.slice(0, 4)));
    return Array.from(s).sort().reverse();
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const imeiQ = imeiQuery.trim().toLowerCase();

    return documents.filter((doc) => {
      if (typeFilter !== 'ALL' && doc.documentType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
      if (yearFilter !== 'ALL' && !doc.issueDate.startsWith(yearFilter)) return false;

      if (imeiQ) {
        const hasMatchingDevice = doc.items.some((item) =>
          item.devices?.some(
            (dev) =>
              (dev.imei1 && dev.imei1.toLowerCase().includes(imeiQ)) ||
              (dev.imei2 && dev.imei2.toLowerCase().includes(imeiQ)) ||
              (dev.serialNumber && dev.serialNumber.toLowerCase().includes(imeiQ))
          )
        );
        if (!hasMatchingDevice) return false;
      }

      if (q) {
        const matchesHeader =
          doc.documentNumber.toLowerCase().includes(q) ||
          doc.buyerSnapshot.name.toLowerCase().includes(q) ||
          (doc.buyerSnapshot.taxId && doc.buyerSnapshot.taxId.toLowerCase().includes(q)) ||
          (doc.buyerSnapshot.phone && doc.buyerSnapshot.phone.toLowerCase().includes(q)) ||
          doc.transactionId.toLowerCase().includes(q);

        const matchesItems = doc.items.some(
          (it) =>
            it.description.toLowerCase().includes(q) ||
            (it.productCode && it.productCode.toLowerCase().includes(q)) ||
            it.devices?.some(
              (d) =>
                (d.imei1 && d.imei1.toLowerCase().includes(q)) ||
                (d.serialNumber && d.serialNumber.toLowerCase().includes(q)) ||
                (d.brand && d.brand.toLowerCase().includes(q)) ||
                (d.model && d.model.toLowerCase().includes(q))
            )
        );

        if (!matchesHeader && !matchesItems) return false;
      }

      return true;
    });
  }, [documents, searchQuery, imeiQuery, typeFilter, statusFilter, yearFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / pageSize));
  const paginatedDocs = filteredDocuments.slice((page - 1) * pageSize, page * pageSize);

  const handleConfirmCancel = () => {
    if (!cancellingDoc || !cancelReason.trim()) return;
    onCancelDocument(cancellingDoc.id, cancelReason.trim());
    setCancellingDoc(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            ประวัติเอกสารและค้นหาหมายเลขเครื่อง (IMEI / Serial Number)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ค้นหาเอกสารย้อนหลังหลายปี พิมพ์ต้นฉบับ/สำเนา A4 ซ้ำโดยไม่สร้างรายการขายหรือเลขที่เอกสารใหม่ และตรวจสอบความเชื่อมโยงของธุรกรรม
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAuditModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <History className="w-4 h-4" />
            ประวัติการตรวจสอบ (Audit Log)
          </button>

          <button
            type="button"
            onClick={() => exportDocumentsToExcel(settings, filteredDocuments)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            ส่งออก Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-4">
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              ค้นหาเลขที่เอกสาร / ชื่อลูกค้า / เลขผู้เสียภาษี / สินค้า
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="เช่น TR-2569-000001, ชื่อลูกค้า, iPhone..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium text-blue-600 dark:text-blue-400 mb-1">
              ค้นหาด่วนด้วยหมายเลข IMEI / Serial Number
            </label>
            <div className="relative">
              <Smartphone className="w-4 h-4 text-blue-600 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="ระบุเลข IMEI 15 หลัก หรือ S/N"
                value={imeiQuery}
                onChange={(e) => {
                  setImeiQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-3 py-2 font-mono border border-blue-300 dark:border-blue-800 rounded-lg bg-blue-50/40 dark:bg-blue-950/30"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              ประเภทเอกสาร
            </label>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as DocumentType | 'ALL');
                setPage(1);
              }}
              className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="ALL">ทุกประเภท</option>
              <option value="TR">TR (ใบกำกับ/ใบเสร็จ)</option>
              <option value="TAX">TAX (ใบกำกับภาษีเต็มรูป)</option>
              <option value="STAX">STAX (ใบกำกับอย่างย่อ)</option>
              <option value="REC">REC (ใบเสร็จรับเงิน)</option>
              <option value="CN">CN (ใบลดหนี้)</option>
              <option value="DN">DN (ใบเพิ่มหนี้)</option>
            </select>
          </div>

          <div className="md:col-span-1">
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              ปี พ.ศ.
            </label>
            <select
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="ALL">ทุกปี</option>
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {toBuddhistYear(Number(y))}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              สถานะเอกสาร
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as DocumentStatus | 'ALL');
                setPage(1);
              }}
              className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="ALL">ทุกสถานะ</option>
              <option value="ISSUED">ออกแล้ว (ปกติ)</option>
              <option value="DRAFT">ฉบับร่าง (Draft)</option>
              <option value="REPLACED">ออกใบกำกับเต็มรูปแทนแล้ว</option>
              <option value="CANCELLED">ยกเลิกแล้ว</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                <th className="py-2.5 px-3">เลขที่เอกสาร</th>
                <th className="py-2.5 px-2">วันที่</th>
                <th className="py-2.5 px-2">ลูกค้า / เลขผู้เสียภาษี</th>
                <th className="py-2.5 px-2">รายการสินค้า & IMEI / S/N</th>
                <th className="py-2.5 px-2 text-right">ก่อน VAT</th>
                <th className="py-2.5 px-2 text-right">VAT</th>
                <th className="py-2.5 px-2 text-right">ยอดรวม</th>
                <th className="py-2.5 px-2">สถานะ / การชำระ</th>
                <th className="py-2.5 px-3 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {paginatedDocs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    ไม่พบเอกสารที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                paginatedDocs.map((doc) => {
                  const allImeis = doc.items.flatMap((it) =>
                    (it.devices || [])
                      .map((d) => d.imei1 || d.serialNumber)
                      .filter(Boolean)
                  );

                  return (
                    <tr
                      key={doc.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors align-top"
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-blue-600 dark:text-blue-400">
                          {doc.documentNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {doc.documentType}
                          {doc.referenceDocumentNumber
                            ? ` · อ้างอิง ${doc.referenceDocumentNumber}`
                            : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div>{formatBuddhistDate(doc.issueDate)}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          งวด {doc.taxPeriod}
                        </div>
                      </td>

                      <td className="py-2.5 px-2 max-w-[165px]">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {doc.buyerSnapshot.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {doc.buyerSnapshot.taxId || 'ไม่ระบุเลขผู้เสียภาษี'}
                        </div>
                      </td>

                      <td className="py-2.5 px-2 max-w-[195px]">
                        <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {doc.items.map((i) => i.description).join(', ')}
                        </div>
                        {allImeis.length > 0 && (
                          <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400 truncate">
                            IMEI/SN: {allImeis.join(', ')}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatSatang(doc.totalBeforeVatSatang)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatSatang(doc.vatAmountSatang)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono font-bold tabular-nums whitespace-nowrap text-slate-900 dark:text-white">
                        {formatSatang(doc.grandTotalSatang)}
                      </td>

                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="font-medium">
                          {doc.status === 'ISSUED' && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              ออกแล้ว (ปกติ)
                            </span>
                          )}
                          {doc.status === 'DRAFT' && (
                            <span className="text-amber-600">ฉบับร่าง</span>
                          )}
                          {doc.status === 'CANCELLED' && (
                            <span className="text-red-600 font-bold">ยกเลิกแล้ว</span>
                          )}
                          {doc.status === 'REPLACED' && (
                            <span className="text-amber-700">
                              ออกแทนด้วย {doc.replacedByDocumentNumber}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {doc.paymentMethod}
                          {doc.outstandingSatang > 0
                            ? ` (ค้าง ฿${formatSatang(doc.outstandingSatang)})`
                            : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPreviewDocument(doc, 'ORIGINAL')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            พิมพ์ / PDF
                          </button>

                          {doc.status === 'ISSUED' &&
                            doc.documentType === 'TAX' &&
                            doc.outstandingSatang > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onCreateRelatedDocument('FOLLOW_UP_RECEIPT', doc)
                                }
                                title="ออกใบเสร็จรับเงินอ้างอิงใบกำกับภาษีนี้โดยไม่นับยอดขายซ้ำ"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-md"
                              >
                                <Receipt className="w-3.5 h-3.5" />
                                ออกใบเสร็จ
                              </button>
                            )}

                          {doc.status === 'ISSUED' && doc.documentType === 'STAX' && (
                            <button
                              type="button"
                              onClick={() =>
                                onCreateRelatedDocument('REPLACE_STAX_WITH_TAX', doc)
                              }
                              title="ออกใบกำกับภาษีเต็มรูปแบบแทนใบกำกับภาษีอย่างย่อ"
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md"
                            >
                              <FileCheck className="w-3.5 h-3.5" />
                              ออกใบเต็มแทน
                            </button>
                          )}

                          {doc.status === 'ISSUED' &&
                            ['TAX', 'TR'].includes(doc.documentType) && (
                              <button
                                type="button"
                                onClick={() => onCreateRelatedDocument('CREDIT_NOTE', doc)}
                                title="ออกใบลดหนี้อ้างอิงเอกสารนี้"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-md"
                              >
                                <FileMinus2 className="w-3.5 h-3.5" />
                                ลดหนี้
                              </button>
                            )}

                          {doc.status === 'ISSUED' && (
                            <button
                              type="button"
                              onClick={() => setCancellingDoc(doc)}
                              aria-label={`ยกเลิกเอกสาร ${doc.documentNumber}`}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              ยกเลิก
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Repository Pagination Footer */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 text-xs">
          <span className="text-slate-500">
            พบทั้งหมด {filteredDocuments.length} รายการ (หน้า {page} จาก {totalPages})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 disabled:opacity-40"
            >
              ก่อนหน้า
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 disabled:opacity-40"
            >
              ถัดไป
            </button>
          </div>
        </div>
      </div>

      {/* Cancel Document Confirmation Dialog */}
      {cancellingDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ยืนยันการยกเลิกเอกสาร"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              ยืนยันการยกเลิกเอกสาร {cancellingDoc.documentNumber}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              เอกสารที่ยกเลิกจะยังคงถูกเก็บไว้ในฐานข้อมูลและรายงานเอกสารยกเลิกเพื่อการตรวจสอบทางบัญชี และจะไม่นำเลขที่เอกสารนี้กลับมาใช้ซ้ำ
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">
                ระบุสาเหตุการยกเลิกเอกสาร *
              </label>
              <input
                type="text"
                placeholder="เช่น พิมพ์ชื่อที่อยู่ผู้ซื้อผิด ออกใบใหม่แทน"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCancellingDoc(null);
                  setCancelReason('');
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="button"
                disabled={!cancelReason.trim()}
                onClick={handleConfirmCancel}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-40"
              >
                ยืนยันยกเลิกเอกสาร
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Audit Trail Modal */}
      {showAuditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ประวัติการตรวจสอบระบบ (Audit Log)"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">ประวัติการตรวจสอบระบบ (Immutable Audit Trail)</h3>
              <button
                type="button"
                onClick={() => setShowAuditModal(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 max-h-[65vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-4">
                  <div>
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                      [{log.action}]
                    </span>{' '}
                    <span className="text-slate-800 dark:text-slate-200">{log.details}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                    {log.timestamp.slice(0, 19).replace('T', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
