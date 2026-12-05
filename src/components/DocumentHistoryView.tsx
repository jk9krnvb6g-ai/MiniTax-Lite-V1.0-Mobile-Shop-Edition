import React, { useMemo, useState } from 'react';
import {
  Search,
  Eye,
  Printer,
  FileDown,
  MoreHorizontal,
  Ban,
  FileMinus,
  FilePlus,
  Receipt,
  FileCheck2,
  Link2,
  X,
  AlertTriangle,
  Filter,
  Archive,
  CheckSquare,
  Square,
  Loader2,
} from 'lucide-react';
import {
  FinancialDocument,
  DocumentType,
  DocumentStatus,
  PrintLayoutMode,
  ShopSettings,
} from '../types/minitax';
import { formatBuddhistDate, formatSatang } from '../utils/finance';
import {
  DOCUMENT_TYPE_LABELS_TH,
  downloadBulkCombinedPdfFile,
  downloadDocumentPdfFile,
} from '../utils/pdfEngine';
import { exportBulkDocumentsPdfZip } from '../utils/exportEngine';
import { BulkPrintConfirmationDialog } from './ConfirmationDialog';
import { RelatedDocumentMode } from './DocumentIssuanceView';
import { ToastVariant } from './ToastNotification';
import { normalizeSelectablePrintLayout } from '../utils/printLayout';

interface DocumentHistoryViewProps {
  documents: FinancialDocument[];
  settings: ShopSettings;
  onViewDocument: (doc: FinancialDocument) => void;
  onBulkPrintDocuments: (
    docs: FinancialDocument[],
    layout: PrintLayoutMode,
    copyMode: 'ORIGINAL' | 'COPY'
  ) => Promise<void>;
  onCreateRelatedDocument: (refDoc: FinancialDocument, mode: RelatedDocumentMode) => void;
  onCancelDocument: (docId: string, reason: string) => void;
  onNotifyToast?: (
    toast: { variant: ToastVariant; title: string; description?: string },
    autoCloseMs?: number
  ) => string;
}

const THAI_MONTHS: { value: string; label: string }[] = [
  { value: '01', label: 'มกราคม (01)' },
  { value: '02', label: 'กุมภาพันธ์ (02)' },
  { value: '03', label: 'มีนาคม (03)' },
  { value: '04', label: 'เมษายน (04)' },
  { value: '05', label: 'พฤษภาคม (05)' },
  { value: '06', label: 'มิถุนายน (06)' },
  { value: '07', label: 'กรกฎาคม (07)' },
  { value: '08', label: 'สิงหาคม (08)' },
  { value: '09', label: 'กันยายน (09)' },
  { value: '10', label: 'ตุลาคม (10)' },
  { value: '11', label: 'พฤศจิกายน (11)' },
  { value: '12', label: 'ธันวาคม (12)' },
];

export const DocumentHistoryView: React.FC<DocumentHistoryViewProps> = ({
  documents,
  settings,
  onViewDocument,
  onBulkPrintDocuments,
  onCreateRelatedDocument,
  onCancelDocument,
  onNotifyToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Filters: Date range, Month, Year, Type, Status
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<DocumentType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'ALL'>('ALL');

  // Bulk selection state (stores doc ids in deterministic order)
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showBulkPrintConfirm, setShowBulkPrintConfirm] = useState(false);
  const [bulkBusyAction, setBulkBusyAction] = useState<'PRINT' | 'PDF' | 'ZIP' | null>(null);

  // Additional actions dropdown state
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<FinancialDocument | null>(null);
  const [cancelReason, setCancelReason] = useState('พิมพ์ข้อมูลผิดพลาด / ออกเอกสารฉบับใหม่ทดแทน');

  // Related documents modal state
  const [relatedTarget, setRelatedTarget] = useState<FinancialDocument | null>(null);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    years.add(new Date().toISOString().slice(0, 4));
    documents.forEach((doc) => {
      if (doc.status !== 'DRAFT' && doc.issueDate && doc.issueDate.length >= 4) {
        years.add(doc.issueDate.slice(0, 4));
      }
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents
      .filter((doc) => {
        if (doc.status === 'DRAFT') return false;
        if (typeFilter !== 'ALL' && doc.documentType !== typeFilter) return false;
        if (statusFilter !== 'ALL' && doc.status !== statusFilter) return false;
        if (selectedYear !== 'ALL' && !doc.issueDate.startsWith(`${selectedYear}-`)) return false;
        if (selectedMonth !== 'ALL' && doc.issueDate.slice(5, 7) !== selectedMonth) return false;
        if (startDate && doc.issueDate < startDate) return false;
        if (endDate && doc.issueDate > endDate) return false;

        if (!q) return true;
        const matchDocNo = doc.documentNumber.toLowerCase().includes(q);
        const matchContractNumber = (doc.contractNumber || '').toLowerCase().includes(q);
        const matchRefDocNo = (doc.referenceDocumentNumber || '').toLowerCase().includes(q);
        const matchCustomerName = doc.buyerSnapshot.name.toLowerCase().includes(q);
        const matchPhone = (doc.buyerSnapshot.phone || '').toLowerCase().includes(q);
        const matchTaxId = (doc.buyerSnapshot.taxId || '').toLowerCase().includes(q);
        const matchItemOrImei = doc.items.some((item) => {
          if (item.description.toLowerCase().includes(q)) return true;
          return (item.devices || []).some(
            (dev) =>
              (dev.imei1 || '').toLowerCase().includes(q) ||
              (dev.imei2 || '').toLowerCase().includes(q) ||
              (dev.serialNumber || '').toLowerCase().includes(q)
          );
        });

        return (
          matchDocNo ||
          matchContractNumber ||
          matchRefDocNo ||
          matchCustomerName ||
          matchPhone ||
          matchTaxId ||
          matchItemOrImei
        );
      })
      .sort((a, b) => {
        if (a.issueDate !== b.issueDate) return b.issueDate.localeCompare(a.issueDate);
        if (a.createdAt !== b.createdAt) return b.createdAt.localeCompare(a.createdAt);
        return b.documentNumber.localeCompare(a.documentNumber);
      });
  }, [
    documents,
    searchQuery,
    typeFilter,
    statusFilter,
    selectedYear,
    selectedMonth,
    startDate,
    endDate,
  ]);

  const docsById = useMemo(() => {
    const map = new Map<string, FinancialDocument>();
    documents.forEach((doc) => {
      if (doc.status !== 'DRAFT') {
        map.set(doc.id, doc);
      }
    });
    return map;
  }, [documents]);

  const selectedIdSet = useMemo(() => new Set(selectedDocIds), [selectedDocIds]);

  const selectedDocuments = useMemo(() => {
    return selectedDocIds
      .map((id) => docsById.get(id))
      .filter((doc): doc is FinancialDocument => Boolean(doc));
  }, [selectedDocIds, docsById]);

  const filteredSelectedCount = useMemo(
    () => filteredDocuments.filter((doc) => selectedIdSet.has(doc.id)).length,
    [filteredDocuments, selectedIdSet]
  );

  const isAllFilteredSelected =
    filteredDocuments.length > 0 && filteredSelectedCount === filteredDocuments.length;

  const toggleSelectDocument = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    if (isAllFilteredSelected) {
      const filteredSet = new Set(filteredDocuments.map((d) => d.id));
      setSelectedDocIds((prev) => prev.filter((id) => !filteredSet.has(id)));
      return;
    }

    // Order newly batch-selected docs sequentially (000001 -> 000002 -> ...) for clean sheet order
    const ascendingFiltered = [...filteredDocuments].sort((a, b) => {
      if (a.issueDate !== b.issueDate) return a.issueDate.localeCompare(b.issueDate);
      if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
      return a.documentNumber.localeCompare(b.documentNumber);
    });

    setSelectedDocIds((prev) => {
      const existing = new Set(prev);
      const added = ascendingFiltered
        .map((d) => d.id)
        .filter((id) => !existing.has(id));
      return [...prev, ...added];
    });
  };

  const handleClearSelection = () => {
    setSelectedDocIds([]);
  };

  const handleExportCombinedPdf = async () => {
    if (selectedDocuments.length === 0 || bulkBusyAction) return;
    setBulkBusyAction('PDF');
    try {
      const layout: PrintLayoutMode =
        selectedDocuments.length >= 2
          ? 'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
          : normalizeSelectablePrintLayout(settings.printLayout);
      const res = await downloadBulkCombinedPdfFile(
        selectedDocuments,
        settings,
        'ORIGINAL',
        layout
      );
      onNotifyToast?.({
        variant: 'success',
        title: `ส่งออก PDF รวมหลายเอกสารสำเร็จ (${res.docCount} เอกสาร · ${res.sheetCount} แผ่น)`,
        description: res.fileName,
      });
    } catch (err) {
      onNotifyToast?.({
        variant: 'error',
        title: 'ไม่สามารถส่งออก PDF รวมไฟล์ได้',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBulkBusyAction(null);
    }
  };

  const handleExportZipPdf = async () => {
    if (selectedDocuments.length === 0 || bulkBusyAction) return;
    setBulkBusyAction('ZIP');
    try {
      const res = await exportBulkDocumentsPdfZip({
        documents: selectedDocuments,
        settings,
        copyMode: 'ORIGINAL',
        layout: normalizeSelectablePrintLayout(settings.printLayout),
      });
      onNotifyToast?.({
        variant: 'success',
        title: `ส่งออกไฟล์ PDF แยกไฟล์ (ZIP) สำเร็จ (${res.fileCount} ไฟล์)`,
        description: res.fileName,
      });
    } catch (err) {
      onNotifyToast?.({
        variant: 'error',
        title: 'ไม่สามารถสร้างไฟล์ ZIP ได้',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBulkBusyAction(null);
    }
  };

  const getRelatedDocs = (doc: FinancialDocument): FinancialDocument[] => {
    return documents.filter(
      (d) =>
        d.id !== doc.id &&
        d.status !== 'DRAFT' &&
        (d.referenceDocumentId === doc.id ||
          d.referenceDocumentNumber === doc.documentNumber ||
          (doc.referenceDocumentId && d.id === doc.referenceDocumentId) ||
          (doc.referenceDocumentNumber && d.documentNumber === doc.referenceDocumentNumber) ||
          (d.transactionId && d.transactionId === doc.transactionId))
    );
  };

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) return;
    onCancelDocument(cancelTarget.id, cancelReason.trim());
    setCancelTarget(null);
  };

  const resetFilters = () => {
    setStartDate('');
    setEndDate('');
    setSelectedMonth('ALL');
    setSelectedYear('ALL');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
  };

  const hasActiveFilters =
    startDate !== '' ||
    endDate !== '' ||
    selectedMonth !== 'ALL' ||
    selectedYear !== 'ALL' ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ALL';

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ประวัติเอกสาร</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            ค้นหา เปิดดู พิมพ์หลายเอกสารพร้อมกัน หรือจัดการเอกสารย้อนหลัง ({filteredDocuments.length}{' '}
            รายการ)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowFilters(!showFilters)}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold border transition-colors ${
            showFilters || hasActiveFilters
              ? 'bg-blue-50 border-blue-200 text-blue-700'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Filter className="w-4 h-4" />
          ตัวกรองเพิ่มเติม
          {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-blue-600" />}
        </button>
      </div>

      {/* Main Search Box + Month / Year / Date Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเลขบิล เลขที่สัญญา ชื่อลูกค้า เบอร์โทร หรือ IMEI"
            className="w-full pl-11 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-lg text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-blue-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-slate-600"
              title="ล้างคำค้นหา"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {(showFilters || hasActiveFilters) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="history-filter-month" className="block text-xs font-medium text-slate-600 mb-1">
                เดือนที่ออกเอกสาร
              </label>
              <select
                id="history-filter-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="ALL">ทุกเดือน</option>
                {THAI_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="history-filter-year" className="block text-xs font-medium text-slate-600 mb-1">
                ปี (พ.ศ.)
              </label>
              <select
                id="history-filter-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="ALL">ทุกปี</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    พ.ศ. {Number(yr) + 543} ({yr})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="history-filter-start" className="block text-xs font-medium text-slate-600 mb-1">
                ตั้งแต่วันที่
              </label>
              <input
                id="history-filter-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            <div>
              <label htmlFor="history-filter-end" className="block text-xs font-medium text-slate-600 mb-1">
                ถึงวันที่
              </label>
              <input
                id="history-filter-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>

            <div>
              <label htmlFor="history-filter-type" className="block text-xs font-medium text-slate-600 mb-1">
                ประเภทเอกสาร
              </label>
              <select
                id="history-filter-type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as DocumentType | 'ALL')}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="ALL">ทุกประเภทเอกสาร</option>
                {(Object.keys(DOCUMENT_TYPE_LABELS_TH) as DocumentType[]).map((code) => (
                  <option key={code} value={code}>
                    {DOCUMENT_TYPE_LABELS_TH[code].title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="history-filter-status" className="block text-xs font-medium text-slate-600 mb-1">
                สถานะเอกสาร
              </label>
              <select
                id="history-filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as DocumentStatus | 'ALL')}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="ALL">ทุกสถานะ</option>
                <option value="ISSUED">ปกติ</option>
                <option value="CANCELLED">ยกเลิกแล้ว</option>
                <option value="REPLACED">ออกใบเต็มแทนแล้ว</option>
              </select>
            </div>

            <div className="sm:col-span-2 flex items-end justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-1.5 border border-slate-200 hover:bg-slate-50 text-slate-600 rounded-lg text-xs font-medium"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Selection & Actions Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleToggleSelectAllFiltered}
            disabled={filteredDocuments.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 disabled:opacity-40"
          >
            {isAllFilteredSelected ? (
              <CheckSquare className="w-4 h-4 text-blue-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-500" />
            )}
            {isAllFilteredSelected
              ? 'ยกเลิกเลือกทั้งหมดในรายการค้นหา'
              : `เลือกทั้งหมดตามผลการค้นหา (${filteredDocuments.length})`}
          </button>

          {selectedDocuments.length > 0 && (
            <>
              <span
                data-testid="selected-doc-count"
                className="inline-flex items-center px-3 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold"
              >
                เลือกอยู่ {selectedDocuments.length} เอกสาร
              </span>
              <button
                type="button"
                onClick={handleClearSelection}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
              >
                ล้างการเลือก
              </button>
            </>
          )}
        </div>

        {selectedDocuments.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkBusyAction !== null}
              onClick={() => setShowBulkPrintConfirm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              พิมพ์เอกสารที่เลือก ({selectedDocuments.length})
            </button>

            <button
              type="button"
              disabled={bulkBusyAction !== null}
              onClick={() => {
                void handleExportCombinedPdf();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {bulkBusyAction === 'PDF' ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              ) : (
                <FileDown className="w-4 h-4 text-blue-600" />
              )}
              ส่งออก PDF รวมหลายเอกสาร
            </button>

            <button
              type="button"
              disabled={bulkBusyAction !== null}
              onClick={() => {
                void handleExportZipPdf();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {bulkBusyAction === 'ZIP' ? (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              ) : (
                <Archive className="w-4 h-4 text-emerald-600" />
              )}
              ส่งออก PDF แยกไฟล์ (ZIP)
            </button>
          </div>
        )}
      </div>

      {/* Document Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-visible">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3.5 pl-4 pr-2 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="เลือกเอกสารทั้งหมดตามผลการค้นหา"
                    checked={isAllFilteredSelected}
                    onChange={handleToggleSelectAllFiltered}
                    disabled={filteredDocuments.length === 0}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
                <th className="py-3.5 px-3">เลขที่เอกสาร</th>
                <th className="py-3.5 px-4">วันที่</th>
                <th className="py-3.5 px-4">ลูกค้า</th>
                <th className="py-3.5 px-4 text-right">ยอดรวม</th>
                <th className="py-3.5 px-4 text-center">สถานะ</th>
                <th className="py-3.5 px-4 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredDocuments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    ไม่พบรายการเอกสารที่ตรงกับเงื่อนไขการค้นหา
                  </td>
                </tr>
              ) : (
                filteredDocuments.map((doc) => {
                  const meta = DOCUMENT_TYPE_LABELS_TH[doc.documentType];
                  const isCancelled = doc.status === 'CANCELLED';
                  const isReplaced = doc.status === 'REPLACED';
                  const relatedDocs = getRelatedDocs(doc);
                  const isSelected = selectedIdSet.has(doc.id);

                  return (
                    <tr
                      key={doc.id}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        isSelected
                          ? 'bg-blue-50/50'
                          : isCancelled
                          ? 'bg-rose-50/20'
                          : ''
                      }`}
                    >
                      <td className="py-3.5 pl-4 pr-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`เลือกเอกสาร ${doc.documentNumber}`}
                          checked={isSelected}
                          onChange={() => toggleSelectDocument(doc.id)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>

                      <td className="py-3.5 px-3">
                        <button
                          type="button"
                          onClick={() => onViewDocument(doc)}
                          className="font-mono font-bold text-blue-700 hover:underline text-left block"
                        >
                          {doc.documentNumber}
                        </button>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{meta.shortLabel}</span>
                          {doc.contractNumber && (
                            <span className="text-slate-600 font-mono">
                              · สัญญา: {doc.contractNumber}
                            </span>
                          )}
                          {doc.referenceDocumentNumber && (
                            <span className="text-amber-700 font-mono">
                              (อ้างอิง {doc.referenceDocumentNumber})
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {formatBuddhistDate(doc.issueDate)}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-slate-900">
                          {doc.buyerSnapshot.name}
                        </div>
                        {doc.buyerSnapshot.phone && (
                          <div className="text-xs text-slate-500 font-mono">
                            {doc.buyerSnapshot.phone}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        ฿{formatSatang(doc.grandTotalSatang)}
                      </td>

                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {isCancelled ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            ยกเลิกแล้ว
                          </span>
                        ) : isReplaced ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            ออกใบเต็มแทนแล้ว
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            ปกติ
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5 relative">
                          <button
                            type="button"
                            onClick={() => onViewDocument(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors"
                            title="เปิดดูเอกสาร"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                            เปิดดู
                          </button>

                          <button
                            type="button"
                            onClick={() => onViewDocument(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition-colors"
                            title="พิมพ์เอกสาร"
                          >
                            <Printer className="w-3.5 h-3.5 text-slate-500" />
                            พิมพ์
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              void downloadDocumentPdfFile(doc, settings, 'ORIGINAL');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold transition-colors"
                            title="ดาวน์โหลดไฟล์ PDF"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            PDF
                          </button>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenuDocId(openMenuDocId === doc.id ? null : doc.id)
                              }
                              className="p-1.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg transition-colors"
                              title="คำสั่งเพิ่มเติม"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {openMenuDocId === doc.id && (
                              <>
                                <div
                                  className="fixed inset-0 z-10"
                                  onClick={() => setOpenMenuDocId(null)}
                                />
                                <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-20 text-left">
                                  {!isCancelled &&
                                    !isReplaced &&
                                    (doc.documentType === 'TR' || doc.documentType === 'TAX') && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuDocId(null);
                                            onCreateRelatedDocument(doc, 'CREDIT_NOTE');
                                          }}
                                          className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                        >
                                          <FileMinus className="w-4 h-4 text-rose-600" />
                                          ออกใบลดหนี้
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuDocId(null);
                                            onCreateRelatedDocument(doc, 'DEBIT_NOTE');
                                          }}
                                          className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                        >
                                          <FilePlus className="w-4 h-4 text-blue-600" />
                                          ออกใบเพิ่มหนี้
                                        </button>
                                      </>
                                    )}

                                  {!isCancelled &&
                                    !isReplaced &&
                                    doc.documentType === 'TAX' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuDocId(null);
                                          onCreateRelatedDocument(doc, 'FOLLOW_UP_RECEIPT');
                                        }}
                                        className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                      >
                                        <Receipt className="w-4 h-4 text-emerald-600" />
                                        ออกใบเสร็จรับเงินตามหลัง
                                      </button>
                                    )}

                                  {!isCancelled &&
                                    !isReplaced &&
                                    doc.documentType === 'STAX' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuDocId(null);
                                          onCreateRelatedDocument(doc, 'REPLACE_STAX_WITH_TAX');
                                        }}
                                        className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                      >
                                        <FileCheck2 className="w-4 h-4 text-blue-600" />
                                        ออกใบกำกับภาษีเต็มรูปแทน
                                      </button>
                                    )}

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuDocId(null);
                                      setRelatedTarget(doc);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-between"
                                  >
                                    <span className="flex items-center gap-2">
                                      <Link2 className="w-4 h-4 text-slate-500" />
                                      ดูเอกสารที่เกี่ยวข้อง
                                    </span>
                                    {relatedDocs.length > 0 && (
                                      <span className="px-1.5 py-0.2 bg-blue-50 text-blue-700 rounded text-[11px] font-bold">
                                        {relatedDocs.length}
                                      </span>
                                    )}
                                  </button>

                                  {!isCancelled && (
                                    <div className="border-t border-slate-100 mt-1 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuDocId(null);
                                          setCancelTarget(doc);
                                        }}
                                        className="w-full px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                                      >
                                        <Ban className="w-4 h-4" />
                                        ยกเลิกเอกสาร
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Print Confirmation Dialog */}
      <BulkPrintConfirmationDialog
        open={showBulkPrintConfirm}
        documents={selectedDocuments}
        settings={settings}
        isSubmitting={bulkBusyAction === 'PRINT'}
        onCancel={() => setShowBulkPrintConfirm(false)}
        onConfirm={async (layout, copyMode) => {
          setBulkBusyAction('PRINT');
          try {
            setShowBulkPrintConfirm(false);
            await onBulkPrintDocuments(selectedDocuments, layout, copyMode);
          } finally {
            setBulkBusyAction(null);
          }
        }}
      />

      {/* Cancel Document Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-rose-900">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <h3 className="font-bold text-base">
                  ยืนยันการยกเลิกเอกสาร {cancelTarget.documentNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="text-rose-500 hover:text-rose-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmCancel} className="p-5 space-y-4">
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200 leading-relaxed">
                ตามข้อกำหนดกรมสรรพากร ระบบจะไม่ลบเลขที่เอกสารออกจากฐานข้อมูล
                แต่จะเปลี่ยนสถานะเป็น <strong className="text-rose-700">ยกเลิกแล้ว (CANCELLED)</strong>{' '}
                และเก็บบันทึกเหตุผลการยกเลิกไว้ตรวจสอบ
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ระบุเหตุผลที่ยกเลิกเอกสาร *
                </label>
                <textarea
                  required
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  ปิดหน้าต่าง
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold"
                >
                  ยืนยันการยกเลิกเอกสาร
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Related Documents Modal */}
      {relatedTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  เอกสารที่เกี่ยวข้องกับ {relatedTarget.documentNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  ลูกค้า: {relatedTarget.buyerSnapshot.name} • วันที่{' '}
                  {formatBuddhistDate(relatedTarget.issueDate, true)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRelatedTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              {getRelatedDocs(relatedTarget).length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-slate-200">
                  ไม่มีเอกสารอ้างอิงหรือเอกสารที่เกี่ยวข้องกับบิลนี้
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {getRelatedDocs(relatedTarget).map((rel) => (
                    <div
                      key={rel.id}
                      className="p-3.5 flex items-center justify-between hover:bg-slate-50"
                    >
                      <div>
                        <div className="font-mono font-bold text-sm text-blue-700">
                          {rel.documentNumber}
                        </div>
                        <div className="text-xs text-slate-500">
                          {DOCUMENT_TYPE_LABELS_TH[rel.documentType].title} •{' '}
                          {formatBuddhistDate(rel.issueDate)}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold text-sm text-slate-900">
                          ฿{formatSatang(rel.grandTotalSatang)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRelatedTarget(null);
                            onViewDocument(rel);
                          }}
                          className="px-2.5 py-1 bg-blue-50 text-blue-700 rounded-md text-xs font-semibold hover:bg-blue-100"
                        >
                          เปิดดู
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setRelatedTarget(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
