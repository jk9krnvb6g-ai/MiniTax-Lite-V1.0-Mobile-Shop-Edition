import React, { useEffect, useMemo, useState } from 'react';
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
  Copy,
  Trash2,
  Pencil,
  Undo2,
  RotateCcw,
  History,
} from 'lucide-react';
import {
  IconButton,
  PageHeader,
  SearchInput,
  StatusBadge,
} from './ui/DesignSystem';
import {
  AuditLogRecord,
  BulkDocumentActionResult,
  BulkDocumentOperation,
  DocumentAuditAction,
  DocumentHistoryFilter,
  DocumentType,
  FinancialDocument,
  PrintLayoutMode,
  ShopSettings,
} from '../types/minitax';
import { formatBuddhistDate, formatSatang } from '../utils/finance';
import { formatThaiDateCompact } from '../utils/thaiDate';
import { ThaiDatePicker } from './ui/ThaiDatePicker';
import {
  DOCUMENT_TYPE_LABELS_TH,
  getPdfExportLimitationNoticeTh,
  isDesktopPdfEngineAvailable,
} from '../utils/documentLabels';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { paginateItems } from '../utils/analyticsFilter';
import { Pagination } from './ui/InteractiveAnalytics';
import { BulkPrintConfirmationDialog } from './ConfirmationDialog';
import { RelatedDocumentMode } from './DocumentIssuanceView';
import { ToastVariant } from './ToastNotification';
import { normalizeSelectablePrintLayout } from '../utils/printLayout';
import {
  CANCEL_REASON_PRESETS,
  DOCUMENT_HISTORY_FILTER_LABELS,
  canCancelDocument,
  canEditDocument,
  computeDocumentStatusCounts,
  evaluateBulkDocumentAction,
  getDocumentStatusLabelTh,
  matchesDocumentHistoryFilter,
} from '../utils/documentAudit';
import { DocumentAuditHistoryModal } from './DocumentAuditHistoryModal';

interface DocumentHistoryViewProps {
  documents: FinancialDocument[];
  auditLogs?: AuditLogRecord[];
  settings: ShopSettings;
  onViewDocument: (doc: FinancialDocument) => void;
  onBulkPrintDocuments: (
    docs: FinancialDocument[],
    layout: PrintLayoutMode,
    copyMode: 'ORIGINAL' | 'COPY'
  ) => Promise<void>;
  onCreateRelatedDocument: (refDoc: FinancialDocument, mode: RelatedDocumentMode) => void;
  onOpenDraftDocument?: (draft: FinancialDocument) => void;
  onEditDocument?: (doc: FinancialDocument) => void;
  onDeleteDraftDocument?: (draftId: string) => void | Promise<void>;
  onCancelDocument: (docId: string, reason: string, detail?: string) => void | Promise<void>;
  onSoftDeleteDocument?: (docId: string, reason: string) => void | Promise<void>;
  onRestoreDocument?: (docId: string, reason: string) => void | Promise<void>;
  onBulkCancelDocuments?: (
    docIds: string[],
    reason: string,
    detail?: string
  ) => Promise<BulkDocumentActionResult | void> | BulkDocumentActionResult | void;
  onBulkSoftDeleteDocuments?: (
    docIds: string[],
    reason: string
  ) => Promise<BulkDocumentActionResult | void> | BulkDocumentActionResult | void;
  onBulkRestoreDocuments?: (
    docIds: string[],
    reason: string
  ) => Promise<BulkDocumentActionResult | void> | BulkDocumentActionResult | void;
  onRecordAuditEvent?: (input: {
    documentId: string;
    documentNumber?: string;
    action: DocumentAuditAction;
    reason?: string;
    details?: string;
    newValues?: Record<string, unknown> | null;
  }) => void | Promise<void>;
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
  auditLogs = [],
  settings,
  onViewDocument,
  onBulkPrintDocuments,
  onCreateRelatedDocument,
  onOpenDraftDocument,
  onEditDocument,
  onCancelDocument,
  onSoftDeleteDocument,
  onRestoreDocument,
  onBulkCancelDocuments,
  onBulkSoftDeleteDocuments,
  onBulkRestoreDocuments,
  onRecordAuditEvent,
  onNotifyToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 150);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showFilters, setShowFilters] = useState(false);

  // Filters: Default ISSUED = เอกสารปกติ (hides soft-deleted documents!)
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<DocumentType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<DocumentHistoryFilter>('ISSUED');

  // Bulk selection state
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showBulkPrintConfirm, setShowBulkPrintConfirm] = useState(false);
  const [bulkBusyAction, setBulkBusyAction] = useState<
    'PRINT' | 'PDF' | 'ZIP' | 'CANCEL' | 'SOFT_DELETE' | 'RESTORE' | null
  >(null);
  const [bulkActionModal, setBulkActionModal] = useState<{
    operation: BulkDocumentOperation;
    reasonPreset: string;
    reasonText: string;
    detailText: string;
  } | null>(null);

  // Dropdown & single-document modal states
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FinancialDocument | null>(null);
  const [cancelPreset, setCancelPreset] = useState<string>(CANCEL_REASON_PRESETS[0]);
  const [cancelDetail, setCancelDetail] = useState('');
  const [isSingleSubmitting, setIsSingleSubmitting] = useState(false);

  const [softDeleteTarget, setSoftDeleteTarget] = useState<FinancialDocument | null>(null);
  const [softDeleteReason, setSoftDeleteReason] = useState('จัดเก็บ/ซ่อนเอกสารออกจากรายการปกติ');

  const [restoreTarget, setRestoreTarget] = useState<FinancialDocument | null>(null);
  const [restoreReason, setRestoreReason] = useState('กู้คืนเอกสารกลับมาแสดงในรายการ');

  const [relatedTarget, setRelatedTarget] = useState<FinancialDocument | null>(null);
  const [auditTarget, setAuditTarget] = useState<FinancialDocument | null>(null);

  const statusCounts = useMemo(() => computeDocumentStatusCounts(documents), [documents]);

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
    const q = debouncedSearchQuery.trim().toLowerCase();
    return documents
      .filter((doc) => {
        if (!matchesDocumentHistoryFilter(doc, statusFilter)) return false;
        if (typeFilter !== 'ALL' && doc.documentType !== typeFilter) return false;
        if (selectedYear !== 'ALL' && !(doc.issueDate || '').startsWith(`${selectedYear}-`))
          return false;
        if (selectedMonth !== 'ALL' && (doc.issueDate || '').slice(5, 7) !== selectedMonth)
          return false;
        if (startDate && (doc.issueDate || '') < startDate) return false;
        if (endDate && (doc.issueDate || '') > endDate) return false;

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
    debouncedSearchQuery,
    typeFilter,
    statusFilter,
    selectedYear,
    selectedMonth,
    startDate,
    endDate,
  ]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearchQuery, typeFilter, statusFilter, selectedYear, selectedMonth, startDate, endDate]);

  const paginatedDocuments = useMemo(
    () => paginateItems(filteredDocuments, page, pageSize),
    [filteredDocuments, page, pageSize]
  );

  const docsById = useMemo(() => {
    const map = new Map<string, FinancialDocument>();
    documents.forEach((doc) => {
      map.set(doc.id, doc);
    });
    return map;
  }, [documents]);

  const selectedIdSet = useMemo(() => new Set(selectedDocIds), [selectedDocIds]);

  const selectedDocuments = useMemo(
    () =>
      selectedDocIds
        .map((id) => docsById.get(id))
        .filter((doc): doc is FinancialDocument => Boolean(doc)),
    [selectedDocIds, docsById]
  );

  const selectedPrintableDocs = useMemo(
    () => selectedDocuments.filter((d) => d.status !== 'DRAFT'),
    [selectedDocuments]
  );

  const bulkCancelReport = useMemo(
    () => evaluateBulkDocumentAction(selectedDocuments, 'CANCEL'),
    [selectedDocuments]
  );
  const bulkDeleteReport = useMemo(
    () => evaluateBulkDocumentAction(selectedDocuments, 'SOFT_DELETE'),
    [selectedDocuments]
  );
  const bulkRestoreReport = useMemo(
    () => evaluateBulkDocumentAction(selectedDocuments, 'RESTORE'),
    [selectedDocuments]
  );

  const activeBulkReport = useMemo(() => {
    if (!bulkActionModal) return null;
    return evaluateBulkDocumentAction(selectedDocuments, bulkActionModal.operation);
  }, [bulkActionModal, selectedDocuments]);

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

    const ascendingFiltered = [...filteredDocuments].sort((a, b) => {
      if (a.issueDate !== b.issueDate) return a.issueDate.localeCompare(b.issueDate);
      if (a.createdAt !== b.createdAt) return a.createdAt.localeCompare(b.createdAt);
      return a.documentNumber.localeCompare(b.documentNumber);
    });

    setSelectedDocIds((prev) => {
      const existing = new Set(prev);
      const added = ascendingFiltered.map((d) => d.id).filter((id) => !existing.has(id));
      return [...prev, ...added];
    });
  };

  const handleClearSelection = () => setSelectedDocIds([]);

  const handleSinglePdfDownload = async (doc: FinancialDocument) => {
    try {
      const { downloadDocumentPdfFile } = await import('../utils/pdfEngine');
      const savedTarget = await downloadDocumentPdfFile(doc, settings, 'ORIGINAL', undefined, {
        saveAsDialog: isDesktopPdfEngineAvailable(),
      });
      if (!savedTarget) return;
      await onRecordAuditEvent?.({
        documentId: doc.id,
        documentNumber: doc.documentNumber,
        action: 'EXPORT_PDF',
        details: `ส่งออก PDF เอกสาร ${doc.documentNumber}`,
        newValues: { copyMode: 'ORIGINAL', layout: normalizeSelectablePrintLayout(settings.printLayout) },
      });
      onNotifyToast?.({
        variant: 'success',
        title: `ส่งออก PDF ${doc.documentNumber} สำเร็จ`,
        description: savedTarget,
      });
    } catch (err) {
      onNotifyToast?.({
        variant: 'error',
        title: 'ไม่สามารถส่งออกไฟล์ PDF ได้',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleExportCombinedPdf = async () => {
    if (selectedPrintableDocs.length === 0 || bulkBusyAction) return;
    setBulkBusyAction('PDF');
    try {
      const layout: PrintLayoutMode =
        selectedPrintableDocs.length >= 2
          ? 'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
          : normalizeSelectablePrintLayout(settings.printLayout);
      const { downloadBulkCombinedPdfFile } = await import('../utils/pdfEngine');
      const res = await downloadBulkCombinedPdfFile(
        selectedPrintableDocs,
        settings,
        'ORIGINAL',
        layout
      );
      for (const doc of selectedPrintableDocs) {
        void onRecordAuditEvent?.({
          documentId: doc.id,
          documentNumber: doc.documentNumber,
          action: 'EXPORT_PDF',
          details: `ส่งออก PDF รวมไฟล์ (${res.fileName})`,
          newValues: { layout, copyMode: 'ORIGINAL' },
        });
      }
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
    if (selectedPrintableDocs.length === 0 || bulkBusyAction) return;
    setBulkBusyAction('ZIP');
    try {
      const layout = normalizeSelectablePrintLayout(settings.printLayout);
      const { exportBulkDocumentsPdfZip } = await import('../utils/exportEngine');
      const res = await exportBulkDocumentsPdfZip({
        documents: selectedPrintableDocs,
        settings,
        copyMode: 'ORIGINAL',
        layout,
      });
      for (const doc of selectedPrintableDocs) {
        void onRecordAuditEvent?.({
          documentId: doc.id,
          documentNumber: doc.documentNumber,
          action: 'EXPORT_PDF',
          details: `ส่งออก PDF แยกไฟล์ ZIP (${res.fileName})`,
          newValues: { layout, copyMode: 'ORIGINAL' },
        });
      }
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

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || isSingleSubmitting) return;
    const reason = cancelPreset.trim();
    if (!reason) return;
    setIsSingleSubmitting(true);
    try {
      await onCancelDocument(cancelTarget.id, reason, cancelDetail.trim() || undefined);
      setCancelTarget(null);
      setCancelDetail('');
      setCancelPreset(CANCEL_REASON_PRESETS[0]);
    } finally {
      setIsSingleSubmitting(false);
    }
  };

  const handleConfirmSoftDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!softDeleteTarget || !softDeleteReason.trim() || isSingleSubmitting) return;
    setIsSingleSubmitting(true);
    try {
      await onSoftDeleteDocument?.(softDeleteTarget.id, softDeleteReason.trim());
      setSelectedDocIds((prev) => prev.filter((id) => id !== softDeleteTarget.id));
      setSoftDeleteTarget(null);
    } finally {
      setIsSingleSubmitting(false);
    }
  };

  const handleConfirmRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTarget || !restoreReason.trim() || isSingleSubmitting) return;
    setIsSingleSubmitting(true);
    try {
      await onRestoreDocument?.(restoreTarget.id, restoreReason.trim());
      setSelectedDocIds((prev) => prev.filter((id) => id !== restoreTarget.id));
      setRestoreTarget(null);
    } finally {
      setIsSingleSubmitting(false);
    }
  };

  const handleConfirmBulkAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkActionModal || !activeBulkReport || bulkBusyAction) return;
    if (activeBulkReport.eligibleIds.length === 0) return;
    const op = bulkActionModal.operation;
    setBulkBusyAction(op);
    try {
      if (op === 'CANCEL') {
        const res = await onBulkCancelDocuments?.(
          activeBulkReport.eligibleIds,
          bulkActionModal.reasonPreset,
          bulkActionModal.detailText.trim() || undefined
        );
        if (res && res.succeededIds.length > 0) handleClearSelection();
      } else if (op === 'SOFT_DELETE') {
        const reason = bulkActionModal.reasonText.trim();
        if (!reason) return;
        const res = await onBulkSoftDeleteDocuments?.(activeBulkReport.eligibleIds, reason);
        if (res && res.succeededIds.length > 0) handleClearSelection();
      } else if (op === 'RESTORE') {
        const reason = bulkActionModal.reasonText.trim();
        if (!reason) return;
        const res = await onBulkRestoreDocuments?.(activeBulkReport.eligibleIds, reason);
        if (res && res.succeededIds.length > 0) handleClearSelection();
      }
      setBulkActionModal(null);
    } finally {
      setBulkBusyAction(null);
    }
  };

  const handleOpenEdit = (doc: FinancialDocument) => {
    if (doc.status === 'DRAFT' && onOpenDraftDocument) {
      onOpenDraftDocument(doc);
      return;
    }
    if (onEditDocument) {
      onEditDocument(doc);
    } else if (onOpenDraftDocument && doc.status === 'DRAFT') {
      onOpenDraftDocument(doc);
    }
  };

  const resetFilters = () => {
    setStartDate('');
    setEndDate('');
    setSelectedMonth('ALL');
    setSelectedYear('ALL');
    setTypeFilter('ALL');
    setStatusFilter('ISSUED');
    setSearchQuery('');
  };

  const hasActiveFilters =
    startDate !== '' ||
    endDate !== '' ||
    selectedMonth !== 'ALL' ||
    selectedYear !== 'ALL' ||
    typeFilter !== 'ALL' ||
    statusFilter !== 'ISSUED';

  const statusTabStyles: Record<
    DocumentHistoryFilter,
    { active: string; inactive: string; countActive: string; countInactive: string }
  > = {
    ISSUED: {
      active: 'bg-[#059669] text-white border-[#059669] shadow-sm shadow-emerald-600/20',
      inactive: 'bg-emerald-50/70 text-[#059669] border-emerald-200 hover:bg-emerald-50',
      countActive: 'bg-white/20 text-white',
      countInactive: 'bg-emerald-100 text-emerald-800',
    },
    CANCELLED: {
      active: 'bg-[#DC2626] text-white border-[#DC2626] shadow-sm shadow-red-600/20',
      inactive: 'bg-red-50/70 text-[#DC2626] border-red-200 hover:bg-red-50',
      countActive: 'bg-white/20 text-white',
      countInactive: 'bg-red-100 text-red-800',
    },
    DELETED: {
      active: 'bg-[#EA580C] text-white border-[#EA580C] shadow-sm shadow-orange-600/20',
      inactive: 'bg-orange-50/70 text-[#EA580C] border-orange-200 hover:bg-orange-50',
      countActive: 'bg-white/20 text-white',
      countInactive: 'bg-orange-100 text-orange-800',
    },
    DRAFT: {
      active: 'bg-[#D97706] text-white border-[#D97706] shadow-sm shadow-amber-600/20',
      inactive: 'bg-amber-50/70 text-[#D97706] border-amber-200 hover:bg-amber-50',
      countActive: 'bg-white/20 text-white',
      countInactive: 'bg-amber-100 text-amber-800',
    },
    REPLACED: {
      active: 'bg-[#7C3AED] text-white border-[#7C3AED] shadow-sm shadow-violet-600/20',
      inactive: 'bg-violet-50/70 text-[#7C3AED] border-violet-200 hover:bg-violet-50',
      countActive: 'bg-white/20 text-white',
      countInactive: 'bg-violet-100 text-violet-800',
    },
    ALL: {
      active: 'bg-[#2563EB] text-white border-[#2563EB] shadow-sm shadow-blue-600/20',
      inactive: 'bg-blue-50/70 text-[#2563EB] border-blue-200 hover:bg-blue-50',
      countActive: 'bg-white/20 text-white',
      countInactive: 'bg-blue-100 text-blue-800',
    },
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <PageHeader
        title="ประวัติเอกสาร"
        description={`ค้นหา เปิดดู แก้ไข พิมพ์ ยกเลิก ลบ กู้คืน และดูประวัติการเปลี่ยนแปลง (${filteredDocuments.length} รายการ)`}
        icon={History}
        iconTone="blue"
        actions={
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs md:text-sm font-semibold border transition-colors whitespace-nowrap ${
              showFilters || hasActiveFilters
                ? 'bg-blue-50 border-blue-300 text-[#2563EB]'
                : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-slate-50'
            }`}
          >
            <Filter className="w-4 h-4" />
            ตัวกรองเพิ่มเติม
          </button>
        }
      />

      {!isDesktopPdfEngineAvailable() && getPdfExportLimitationNoticeTh() && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{getPdfExportLimitationNoticeTh()}</span>
        </div>
      )}

      {/* Main Search Box + 6 Color-Coded Status Filter Tabs */}
      <div className="mt-card p-4 space-y-3">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="ค้นหาเลขบิล เลขที่สัญญา ชื่อลูกค้า เบอร์โทร หรือ IMEI"
        />

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {DOCUMENT_HISTORY_FILTER_LABELS.map((tab) => {
            const count = statusCounts[tab.id];
            const active = statusFilter === tab.id;
            const style = statusTabStyles[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border whitespace-nowrap ${
                  active ? style.active : style.inactive
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums leading-none ${
                    active ? style.countActive : style.countInactive
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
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
              <ThaiDatePicker
                id="history-filter-start"
                dataTestId="history-filter-start"
                value={startDate}
                onChange={setStartDate}
                clearable
                size="sm"
                maxDate={endDate || undefined}
                placeholder="วันเริ่มต้น (วว/ดด/พ.ศ.)"
                ariaLabel="ตั้งแต่วันที่"
                error={
                  startDate && endDate && startDate > endDate
                    ? 'วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด'
                    : null
                }
              />
            </div>

            <div>
              <label htmlFor="history-filter-end" className="block text-xs font-medium text-slate-600 mb-1">
                ถึงวันที่
              </label>
              <ThaiDatePicker
                id="history-filter-end"
                dataTestId="history-filter-end"
                value={endDate}
                onChange={setEndDate}
                clearable
                size="sm"
                minDate={startDate || undefined}
                placeholder="วันสิ้นสุด (วว/ดด/พ.ศ.)"
                ariaLabel="ถึงวันที่"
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
                onChange={(e) => setStatusFilter(e.target.value as DocumentHistoryFilter)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                {DOCUMENT_HISTORY_FILTER_LABELS.map((tab) => (
                  <option key={tab.id} value={tab.id}>
                    {tab.label}
                  </option>
                ))}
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
            {selectedPrintableDocs.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={bulkBusyAction !== null}
                  onClick={() => setShowBulkPrintConfirm(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  พิมพ์ ({selectedPrintableDocs.length})
                </button>

                <button
                  type="button"
                  disabled={bulkBusyAction !== null}
                  onClick={() => void handleExportCombinedPdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {bulkBusyAction === 'PDF' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  ) : (
                    <FileDown className="w-3.5 h-3.5 text-blue-600" />
                  )}
                  Export PDF
                </button>

                <button
                  type="button"
                  disabled={bulkBusyAction !== null}
                  onClick={() => void handleExportZipPdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {bulkBusyAction === 'ZIP' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  ) : (
                    <Archive className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  PDF (ZIP)
                </button>
              </>
            )}

            {onBulkCancelDocuments && bulkCancelReport.eligibleIds.length > 0 && (
              <button
                type="button"
                disabled={bulkBusyAction !== null}
                onClick={() =>
                  setBulkActionModal({
                    operation: 'CANCEL',
                    reasonPreset: CANCEL_REASON_PRESETS[0],
                    reasonText: '',
                    detailText: '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                ยกเลิก ({bulkCancelReport.eligibleIds.length})
              </button>
            )}

            {onBulkSoftDeleteDocuments && bulkDeleteReport.eligibleIds.length > 0 && (
              <button
                type="button"
                disabled={bulkBusyAction !== null}
                onClick={() =>
                  setBulkActionModal({
                    operation: 'SOFT_DELETE',
                    reasonPreset: '',
                    reasonText: 'จัดเก็บ/ซ่อนเอกสารที่เลือกออกจากรายการปกติ',
                    detailText: '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                ลบ ({bulkDeleteReport.eligibleIds.length})
              </button>
            )}

            {onBulkRestoreDocuments && bulkRestoreReport.eligibleIds.length > 0 && (
              <button
                type="button"
                disabled={bulkBusyAction !== null}
                onClick={() =>
                  setBulkActionModal({
                    operation: 'RESTORE',
                    reasonPreset: '',
                    reasonText: 'กู้คืนเอกสารที่เลือกกลับมาแสดงในรายการ',
                    detailText: '',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                กู้คืน ({bulkRestoreReport.eligibleIds.length})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Document Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-visible">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 pl-3.5 pr-2 w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="เลือกเอกสารทั้งหมดตามผลการค้นหา"
                    checked={isAllFilteredSelected}
                    onChange={handleToggleSelectAllFiltered}
                    disabled={filteredDocuments.length === 0}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-2.5">เลขที่เอกสาร</th>
                <th className="py-3 px-2.5">วันที่</th>
                <th className="py-3 px-2.5">ลูกค้า</th>
                <th className="py-3 px-2.5 text-right">ยอดรวม</th>
                <th className="py-3 px-2.5 text-center">สถานะ</th>
                <th className="py-3 px-3 text-right">จัดการ</th>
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
                paginatedDocuments.items.map((doc) => {
                  const meta = DOCUMENT_TYPE_LABELS_TH[doc.documentType];
                  const isCancelled = doc.status === 'CANCELLED';
                  const isReplaced = doc.status === 'REPLACED';
                  const isDraft = doc.status === 'DRAFT';
                  const isDeleted = Boolean(doc.isDeleted);
                  const editCheck = canEditDocument(doc);
                  const cancelCheck = canCancelDocument(doc);
                  const relatedDocs = getRelatedDocs(doc);
                  const isSelected = selectedIdSet.has(doc.id);

                  return (
                    <tr
                      key={doc.id}
                      className={`hover:bg-slate-50/90 transition-colors ${
                        isSelected
                          ? 'bg-blue-50/50'
                          : isDeleted
                          ? 'bg-orange-50/25'
                          : isCancelled
                          ? 'bg-rose-50/20'
                          : isDraft
                          ? 'bg-slate-50/60'
                          : ''
                      }`}
                    >
                      <td className="py-3 pl-3.5 pr-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`เลือกเอกสาร ${doc.documentNumber}`}
                          checked={isSelected}
                          onChange={() => toggleSelectDocument(doc.id)}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>

                      <td className="py-3 px-2.5 min-w-[150px]">
                        <button
                          type="button"
                          onClick={() => onViewDocument(doc)}
                          className="font-mono font-bold text-blue-700 hover:underline text-left block text-[13px]"
                        >
                          {doc.documentNumber}
                        </button>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1">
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
                          {doc.replacedByDocumentNumber && (
                            <span className="text-amber-700 font-mono">
                              → {doc.replacedByDocumentNumber}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-2.5 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatThaiDateCompact(doc.issueDate)}
                      </td>

                      <td className="py-3 px-2.5 min-w-[140px]">
                        <div className="font-medium text-slate-900 text-[13px]">
                          {doc.buyerSnapshot.name}
                        </div>
                        {doc.buyerSnapshot.phone && (
                          <div className="text-[11px] text-slate-500 font-mono">
                            {doc.buyerSnapshot.phone}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-2.5 text-right font-mono font-bold text-[13px] text-slate-900 whitespace-nowrap">
                        ฿{formatSatang(doc.grandTotalSatang)}
                      </td>

                      <td className="py-3 px-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          {isDraft ? (
                            <StatusBadge label="ฉบับร่าง" tone="amber" />
                          ) : isCancelled ? (
                            <StatusBadge label="ยกเลิกแล้ว" tone="red" />
                          ) : isReplaced ? (
                            <StatusBadge label="ออกใบเต็มแทนแล้ว" tone="purple" />
                          ) : (
                            <StatusBadge label="ปกติ" tone="emerald" />
                          )}
                          {isDeleted && (
                            <span
                              title={doc.deletedReason ? `เหตุผล: ${doc.deletedReason}` : 'ซ่อนจากรายการปกติ'}
                            >
                              <StatusBadge label="ลบแล้ว" tone="orange" />
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1 relative">
                          <IconButton
                            icon={Eye}
                            label="เปิดดูเอกสาร"
                            tone="blue"
                            onClick={() => onViewDocument(doc)}
                          />

                          {editCheck.allowed && (
                            <IconButton
                              icon={Pencil}
                              label={
                                editCheck.mode === 'DRAFT'
                                  ? 'แก้ไขฉบับร่าง'
                                  : 'แก้ไขผ่านเอกสารทดแทน / ใบลดหนี้ / ใบเพิ่มหนี้'
                              }
                              tone="amber"
                              onClick={() => handleOpenEdit(doc)}
                            />
                          )}

                          {!isDraft && (
                            <>
                              <IconButton
                                icon={Printer}
                                label="พิมพ์เอกสาร"
                                tone="slate"
                                onClick={() => onViewDocument(doc)}
                              />
                              <IconButton
                                icon={FileDown}
                                label="ดาวน์โหลดไฟล์ PDF"
                                tone="cyan"
                                onClick={() => void handleSinglePdfDownload(doc)}
                              />
                            </>
                          )}

                          {!isDeleted && cancelCheck.allowed && (
                            <IconButton
                              icon={Ban}
                              label="ยกเลิกเอกสาร"
                              tone="red"
                              onClick={() => {
                                setCancelTarget(doc);
                                setCancelPreset(CANCEL_REASON_PRESETS[0]);
                                setCancelDetail('');
                              }}
                            />
                          )}

                          {!isDeleted && onSoftDeleteDocument && (
                            <IconButton
                              icon={Trash2}
                              label="ลบเอกสาร (ซ่อนจากรายการปกติ)"
                              tone="orange"
                              onClick={() => {
                                setSoftDeleteTarget(doc);
                                setSoftDeleteReason('จัดเก็บ/ซ่อนเอกสารออกจากรายการปกติ');
                              }}
                            />
                          )}

                          {isDeleted && onRestoreDocument && (
                            <IconButton
                              icon={Undo2}
                              label="กู้คืนเอกสาร (คงสถานะทางภาษีเดิม)"
                              tone="emerald"
                              onClick={() => {
                                setRestoreTarget(doc);
                                setRestoreReason('กู้คืนเอกสารกลับมาแสดงในรายการ');
                              }}
                            />
                          )}

                          <IconButton
                            icon={History}
                            label="ดูประวัติการเปลี่ยนแปลง"
                            tone="purple"
                            onClick={() => setAuditTarget(doc)}
                          />

                          <div className="relative">
                            <IconButton
                              icon={MoreHorizontal}
                              label="เมนูเพิ่มเติม"
                              tone="slate"
                              onClick={() =>
                                setOpenMenuDocId(openMenuDocId === doc.id ? null : doc.id)
                              }
                            />

                            {openMenuDocId === doc.id && (
                              <>
                                <div
                                  className="fixed inset-0 z-10"
                                  onClick={() => setOpenMenuDocId(null)}
                                />
                                <div className="absolute right-0 mt-1.5 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-20 text-left">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuDocId(null);
                                      onCreateRelatedDocument(doc, 'COPY_AS_NEW');
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-blue-700 hover:bg-blue-50 flex items-center gap-2 border-b border-slate-100 mb-1"
                                  >
                                    <Copy className="w-4 h-4 text-blue-600" />
                                    คัดลอกเป็นเอกสารใหม่
                                  </button>

                                  {!isDraft &&
                                    !isCancelled &&
                                    !isReplaced &&
                                    !isDeleted &&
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

                                  {!isDraft &&
                                    !isCancelled &&
                                    !isReplaced &&
                                    !isDeleted &&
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

                                  {!isDraft &&
                                    !isCancelled &&
                                    !isReplaced &&
                                    !isDeleted &&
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

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuDocId(null);
                                      setAuditTarget(doc);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 border-t border-slate-100 mt-1 pt-2"
                                  >
                                    <History className="w-4 h-4 text-indigo-600" />
                                    ดูประวัติการเปลี่ยนแปลง
                                  </button>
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
        {filteredDocuments.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70">
            <Pagination
              currentPage={paginatedDocuments.currentPage}
              totalPages={paginatedDocuments.totalPages}
              totalItems={paginatedDocuments.totalItems}
              startIndex={paginatedDocuments.startIndex}
              endIndex={paginatedDocuments.endIndex}
              pageSize={paginatedDocuments.pageSize}
              pageSizeOptions={[25, 50, 100]}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>

      {/* Bulk Print Confirmation Dialog */}
      <BulkPrintConfirmationDialog
        open={showBulkPrintConfirm}
        documents={selectedPrintableDocs}
        settings={settings}
        isSubmitting={bulkBusyAction === 'PRINT'}
        onCancel={() => setShowBulkPrintConfirm(false)}
        onConfirm={async (layout, copyMode) => {
          setBulkBusyAction('PRINT');
          try {
            setShowBulkPrintConfirm(false);
            await onBulkPrintDocuments(selectedPrintableDocs, layout, copyMode);
          } finally {
            setBulkBusyAction(null);
          }
        }}
      />

      {/* Cancel Document Modal (Section 05) */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5 text-rose-900">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <h3 className="font-bold text-base">ยืนยันการยกเลิกเอกสาร</h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="text-rose-500 hover:text-rose-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmCancel(e)} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">เลขที่เอกสาร</span>
                  <span className="font-mono font-bold text-slate-900">{cancelTarget.documentNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ชื่อลูกค้า</span>
                  <span className="font-medium text-slate-900">{cancelTarget.buyerSnapshot.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">วันที่ออกเอกสาร</span>
                  <span className="text-slate-800">{formatBuddhistDate(cancelTarget.issueDate)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ยอดเงินรวม</span>
                  <span className="font-mono font-bold text-slate-900">
                    ฿{formatSatang(cancelTarget.grandTotalSatang)}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-600 bg-rose-50/50 p-3 rounded-lg border border-rose-200 leading-relaxed">
                ระบบจะไม่ลบเลขที่เอกสารออกจากฐานข้อมูล แต่จะเปลี่ยนสถานะเป็น{' '}
                <strong className="text-rose-700">ยกเลิกแล้ว (CANCELLED)</strong>{' '}
                เก็บรักษาไฟล์ PDF และข้อมูลต้นฉบับเดิม และไม่นำเลขที่นี้กลับมาใช้ซ้ำ
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เหตุผลที่ยกเลิก *
                </label>
                <select
                  required
                  value={cancelPreset}
                  onChange={(e) => setCancelPreset(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  {CANCEL_REASON_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รายละเอียดเพิ่มเติม
                </label>
                <textarea
                  rows={2}
                  value={cancelDetail}
                  onChange={(e) => setCancelDetail(e.target.value)}
                  placeholder="ระบุรายละเอียดเพิ่มเติม (ถ้ามี)"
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
                  disabled={isSingleSubmitting}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                >
                  {isSingleSubmitting ? 'กำลังยกเลิก...' : 'ยืนยันการยกเลิกเอกสาร'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Soft Delete Modal (Section 06) */}
      {softDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-orange-50 border-b border-orange-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-orange-900">
                <Trash2 className="w-5 h-5 text-orange-600" />
                <h3 className="font-bold text-base">ยืนยันลบเอกสาร (ซ่อนจากรายการปกติ)</h3>
              </div>
              <button
                type="button"
                onClick={() => setSoftDeleteTarget(null)}
                className="text-orange-500 hover:text-orange-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmSoftDelete(e)} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">เลขที่เอกสาร</span>
                  <span className="font-mono font-bold text-slate-900">
                    {softDeleteTarget.documentNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ลูกค้า</span>
                  <span className="font-medium text-slate-900">
                    {softDeleteTarget.buyerSnapshot.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ยอดเงินรวม</span>
                  <span className="font-mono font-bold text-slate-900">
                    ฿{formatSatang(softDeleteTarget.grandTotalSatang)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">สถานะทางภาษีเดิม (คงไว้)</span>
                  <span className="font-semibold text-slate-800">
                    {getDocumentStatusLabelTh(softDeleteTarget.status)}
                  </span>
                </div>
              </div>

              <div className="text-xs text-orange-900 bg-orange-50 p-3 rounded-lg border border-orange-200 leading-relaxed">
                เป็นการลบแบบซ่อนข้อมูล (Soft Delete) เท่านั้น ไม่ลบข้อมูลสินค้า ไฟล์ PDF หรือยอดภาษีออกจากฐานข้อมูล
                สามารถค้นหาและกู้คืนได้จากตัวกรอง <strong>เอกสารที่ลบแล้ว</strong>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เหตุผลการลบ *
                </label>
                <textarea
                  required
                  rows={2}
                  value={softDeleteReason}
                  onChange={(e) => setSoftDeleteReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSoftDeleteTarget(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSingleSubmitting || !softDeleteReason.trim()}
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isSingleSubmitting ? 'กำลังบันทึก...' : 'ยืนยันลบเอกสาร'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restore Document Modal (Section 08) */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-teal-50 border-b border-teal-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-teal-900">
                <RotateCcw className="w-5 h-5 text-teal-600" />
                <h3 className="font-bold text-base">ยืนยันการกู้คืนเอกสาร</h3>
              </div>
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="text-teal-600 hover:text-teal-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmRestore(e)} className="p-5 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">เลขที่เอกสาร</span>
                  <span className="font-mono font-bold text-slate-900">
                    {restoreTarget.documentNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">สถานะทางภาษีที่จะคงไว้</span>
                  <span className="font-bold text-teal-800">
                    {getDocumentStatusLabelTh(restoreTarget.status)}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-600 bg-teal-50/60 p-3 rounded-lg border border-teal-200 leading-relaxed">
                การกู้คืนจะนำเอกสารกลับมาแสดงในรายการตามสถานะทางภาษีเดิม (เช่น เอกสารที่ยกเลิกแล้วจะยังคงเป็นยกเลิกแล้ว และไม่สร้างยอดขายซ้ำ)
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เหตุผลการกู้คืน *
                </label>
                <textarea
                  required
                  rows={2}
                  value={restoreReason}
                  onChange={(e) => setRestoreReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestoreTarget(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  ปิดหน้าต่าง
                </button>
                <button
                  type="submit"
                  disabled={isSingleSubmitting || !restoreReason.trim()}
                  className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isSingleSubmitting ? 'กำลังกู้คืน...' : 'ยืนยันกู้คืนเอกสาร'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Action Confirmation Modal (Section 10) */}
      {bulkActionModal && activeBulkReport && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                {bulkActionModal.operation === 'CANCEL'
                  ? 'ยืนยันการยกเลิกหลายเอกสาร'
                  : bulkActionModal.operation === 'SOFT_DELETE'
                  ? 'ยืนยันลบหลายเอกสาร (ซ่อนจากรายการปกติ)'
                  : 'ยืนยันการกู้คืนหลายเอกสาร'}
              </h3>
              <button
                type="button"
                onClick={() => setBulkActionModal(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmBulkAction(e)} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-[11px] text-slate-500">ทั้งหมดที่เลือก</div>
                  <div className="text-lg font-bold text-slate-900">{activeBulkReport.totalCount}</div>
                </div>
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <div className="text-[11px] text-emerald-700">ดำเนินการได้</div>
                  <div className="text-lg font-bold text-emerald-800">
                    {activeBulkReport.eligibleIds.length}
                  </div>
                </div>
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="text-[11px] text-amber-700">ดำเนินการไม่ได้</div>
                  <div className="text-lg font-bold text-amber-800">
                    {activeBulkReport.ineligible.length}
                  </div>
                </div>
              </div>

              {activeBulkReport.ineligible.length > 0 && (
                <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 max-h-32 overflow-y-auto space-y-1 text-xs">
                  <div className="font-bold text-amber-900">รายการที่ข้าม (ดำเนินการไม่ได้):</div>
                  {activeBulkReport.ineligible.map((item) => (
                    <div key={item.id} className="text-amber-800">
                      • <span className="font-mono font-semibold">{item.documentNumber}</span> —{' '}
                      {item.reasonTh}
                    </div>
                  ))}
                </div>
              )}

              {bulkActionModal.operation === 'CANCEL' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      เหตุผลที่ยกเลิก *
                    </label>
                    <select
                      value={bulkActionModal.reasonPreset}
                      onChange={(e) =>
                        setBulkActionModal({ ...bulkActionModal, reasonPreset: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      {CANCEL_REASON_PRESETS.map((preset) => (
                        <option key={preset} value={preset}>
                          {preset}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      รายละเอียดเพิ่มเติม
                    </label>
                    <textarea
                      rows={2}
                      value={bulkActionModal.detailText}
                      onChange={(e) =>
                        setBulkActionModal({ ...bulkActionModal, detailText: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {bulkActionModal.operation === 'SOFT_DELETE'
                      ? 'เหตุผลการลบ (ซ่อนจากรายการปกติ) *'
                      : 'เหตุผลการกู้คืน *'}
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={bulkActionModal.reasonText}
                    onChange={(e) =>
                      setBulkActionModal({ ...bulkActionModal, reasonText: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkActionModal(null)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={
                    bulkBusyAction !== null ||
                    activeBulkReport.eligibleIds.length === 0 ||
                    (bulkActionModal.operation !== 'CANCEL' && !bulkActionModal.reasonText.trim())
                  }
                  className={`px-4 py-2 text-white rounded-lg text-xs font-bold disabled:opacity-50 ${
                    bulkActionModal.operation === 'CANCEL'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : bulkActionModal.operation === 'SOFT_DELETE'
                      ? 'bg-orange-600 hover:bg-orange-700'
                      : 'bg-teal-600 hover:bg-teal-700'
                  }`}
                >
                  {bulkBusyAction
                    ? 'กำลังดำเนินการ...'
                    : `ยืนยันดำเนินการ (${activeBulkReport.eligibleIds.length} เอกสาร)`}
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

      {/* Document Audit History Timeline Modal (Section 09) */}
      {auditTarget && (
        <DocumentAuditHistoryModal
          document={auditTarget}
          auditLogs={auditLogs}
          onClose={() => setAuditTarget(null)}
        />
      )}
    </div>
  );
};
