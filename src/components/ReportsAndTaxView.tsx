import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Scale,
  FolderArchive,
  ChevronDown,
  ChevronUp,
  Plus,
  FileSpreadsheet,
  Banknote,
  Wallet,
  ReceiptText,
  Files,
  Paperclip,
  CheckCircle2,
  AlertTriangle,
  X,
  FileDown,
  FolderOpen,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  DocumentStatus,
  DocumentType,
  FinancialDocument,
  PaymentMethod,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  bahtToSatang,
  calculateDocumentTotals,
  formatBuddhistDate,
  formatSatang,
  formatTaxPeriodThai,
  toBuddhistYear,
} from '../utils/finance';
import {
  formatThaiDateCompact,
  formatThaiDateFull,
  validateThaiDate,
  validateThaiDateRange,
} from '../utils/thaiDate';
import { ThaiDatePicker, ThaiDateRangePicker } from './ui/ThaiDatePicker';
import {
  DOCUMENT_TYPE_LABELS_TH,
  getPdfExportLimitationNoticeTh,
  isDesktopPdfEngineAvailable,
} from '../utils/documentLabels';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { getElectronBridge } from '../repositories/electronRepository';
import {
  aggregateTopBrands,
  aggregateTopCustomers,
  aggregateTopProducts,
  buildActiveFilterChips,
  DeletedVisibilityFilter,
  extractDocumentFilterFacets,
  filterDocumentsSmart,
  getLocalTodayIso,
  paginateItems,
  resolveDatePresetRange,
  SmartDocumentFilter,
} from '../utils/analyticsFilter';
import {
  DataTable,
  EmptyState,
  PageHeader,
  SearchInput,
  StatusBadge,
  StatusCard,
} from './ui/DesignSystem';
import {
  ActiveFilterChips,
  ExportButton,
  FilterBar,
  FilterPopover,
  InteractiveStatCard,
  Pagination,
} from './ui/InteractiveAnalytics';
import { DocumentDrilldownModal } from './ui/DocumentDrilldownModal';

interface ReportsAndTaxViewProps {
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  settings: ShopSettings;
  onAddPurchaseVat?: (
    record: Omit<PurchaseVatRecord, 'id' | 'createdAt'>
  ) => void;
  onViewDocument: (doc: FinancialDocument) => void;
}

type ReportGroupTab = 'SALES_SUMMARY' | 'VAT_REPORTS' | 'ACCOUNTANT_EXPORT';
type SalesPeriodMode =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'QUARTERLY'
  | 'YEARLY'
  | 'ALL_YEARS'
  | 'CUSTOM';

const THAI_MONTH_NAMES = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
];

const SELECTABLE_DOC_TYPES: DocumentType[] = ['TR', 'TAX', 'STAX', 'REC', 'CN', 'DN'];

export const ReportsAndTaxView: React.FC<ReportsAndTaxViewProps> = ({
  documents,
  purchaseVatRecords,
  settings,
  onAddPurchaseVat,
  onViewDocument,
}) => {
  const referenceToday = useMemo(() => getLocalTodayIso(), []);
  const [activeGroup, setActiveGroup] = useState<ReportGroupTab>('SALES_SUMMARY');

  // Group A: Sales Summary & Smart Filters
  const [salesPeriod, setSalesPeriod] = useState<SalesPeriodMode>('MONTHLY');
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(
    () => Math.floor(new Date().getMonth() / 3) + 1
  );
  const [customStart, setCustomStart] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState<string>(referenceToday);
  const [showDetailedStats, setShowDetailedStats] = useState(false);

  // Smart facets
  const [searchText, setSearchText] = useState('');
  const debouncedSearchText = useDebouncedValue(searchText, 150);
  const [filterDocTypes, setFilterDocTypes] = useState<DocumentType[]>([]);
  const [filterStatuses, setFilterStatuses] = useState<DocumentStatus[]>([]);
  const [filterDeletedMode, setFilterDeletedMode] = useState<DeletedVisibilityFilter>('ALL');
  const [filterBrand, setFilterBrand] = useState('');
  const [filterModel, setFilterModel] = useState('');
  const [filterRam, setFilterRam] = useState('');
  const [filterStorage, setFilterStorage] = useState('');
  const [filterColor, setFilterColor] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [filterPayment, setFilterPayment] = useState<PaymentMethod[]>([]);
  const [minAmountStr, setMinAmountStr] = useState('');
  const [maxAmountStr, setMaxAmountStr] = useState('');

  // Pagination & modal drill-down
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize, setTablePageSize] = useState(25);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [drilldown, setDrilldown] = useState<{
    title: string;
    subtitle: string;
    docs: FinancialDocument[];
    prefix: string;
  } | null>(null);

  // Group B: Purchase VAT modal state
  const [showAddPurchaseModal, setShowAddPurchaseModal] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(referenceToday);
  const [supplierName, setSupplierName] = useState('');
  const [supplierTaxId, setSupplierTaxId] = useState('');
  const [supplierBranch, setSupplierBranch] = useState('00000');
  const [notes, setNotes] = useState('');
  const [purchaseAmountBaht, setPurchaseAmountBaht] = useState('');
  const [purchasePriceMode, setPurchasePriceMode] = useState<'INCLUSIVE' | 'EXCLUSIVE'>('INCLUSIVE');
  const [attachmentFileName, setAttachmentFileName] = useState('');

  // Group C: Accountant export state
  const [exportScope, setExportScope] = useState<'MONTH' | 'YEAR' | 'CUSTOM'>('MONTH');
  const [exportCustomStart, setExportCustomStart] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [exportCustomEnd, setExportCustomEnd] = useState<string>(referenceToday);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ step: string; current: number; total: number } | null>(null);
  const [lastExportResult, setLastExportResult] = useState<{
    fileName: string;
    savedPath?: string;
    pdfCount: number;
    attachmentCount: number;
    missingCount: number;
    complete: boolean;
    warnings: string[];
  } | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    variant: 'success' | 'error' | 'warning';
    title: string;
    detail?: string;
    savedPath?: string;
    retryAction?: 'SALES_EXCEL' | 'SALES_PDF' | 'VAT_SALES_PDF' | 'VAT_PURCHASE_PDF' | 'VAT_NET_PDF' | 'ZIP';
  } | null>(null);

  const availableYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear(), 2026, 2025, 2024]);
    documents.forEach((d) => {
      const y = Number(d.issueDate.slice(0, 4));
      if (!Number.isNaN(y)) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [documents]);

  const facets = useMemo(
    () => extractDocumentFilterFacets(documents.filter((d) => d.status !== 'DRAFT')),
    [documents]
  );

  // Base period documents (excludes drafts)
  const periodLabel = useMemo(() => {
    switch (salesPeriod) {
      case 'DAILY':
        return `วันนี้ (${formatBuddhistDate(referenceToday)})`;
      case 'WEEKLY':
        return 'สัปดาห์นี้';
      case 'MONTHLY':
        return `${THAI_MONTH_NAMES[selectedMonth - 1]} ${toBuddhistYear(selectedYear)}`;
      case 'QUARTERLY':
        return `ไตรมาส ${selectedQuarter} / พ.ศ. ${toBuddhistYear(selectedYear)}`;
      case 'YEARLY':
        return `ปี พ.ศ. ${toBuddhistYear(selectedYear)}`;
      case 'CUSTOM':
        return `${customStart ? formatThaiDateFull(customStart) : '...'} ถึง ${customEnd ? formatThaiDateFull(customEnd) : '...'}`;
      case 'ALL_YEARS':
      default:
        return 'ทุกปี';
    }
  }, [salesPeriod, referenceToday, selectedMonth, selectedYear, selectedQuarter, customStart, customEnd]);

  const periodBaseDocs = useMemo(() => {
    const weekBounds = resolveDatePresetRange('THIS_WEEK', referenceToday);
    return documents.filter((doc) => {
      if (doc.status === 'DRAFT') return false;
      const d = doc.issueDate;
      const year = Number(d.slice(0, 4));
      const month = Number(d.slice(5, 7));

      if (salesPeriod === 'DAILY') return d === referenceToday;
      if (salesPeriod === 'WEEKLY') return d >= weekBounds.startDate && d <= weekBounds.endDate;
      if (salesPeriod === 'MONTHLY') return year === selectedYear && month === selectedMonth;
      if (salesPeriod === 'QUARTERLY') {
        const q = Math.floor((month - 1) / 3) + 1;
        return year === selectedYear && q === selectedQuarter;
      }
      if (salesPeriod === 'YEARLY') return year === selectedYear;
      if (salesPeriod === 'CUSTOM') {
        return (!customStart || d >= customStart) && (!customEnd || d <= customEnd);
      }
      return true;
    });
  }, [documents, salesPeriod, referenceToday, selectedYear, selectedMonth, selectedQuarter, customStart, customEnd]);

  const activeSmartFilter: SmartDocumentFilter = useMemo(() => {
    const minNum = minAmountStr.trim() !== '' ? Number(minAmountStr) : null;
    const maxNum = maxAmountStr.trim() !== '' ? Number(maxAmountStr) : null;
    return {
      searchText: debouncedSearchText.trim() || undefined,
      documentTypes: filterDocTypes.length > 0 ? filterDocTypes : undefined,
      statuses: filterStatuses.length > 0 ? filterStatuses : undefined,
      deletedMode: filterDeletedMode === 'ALL' ? undefined : filterDeletedMode,
      brand: filterBrand || undefined,
      model: filterModel || undefined,
      ram: filterRam || undefined,
      storage: filterStorage || undefined,
      color: filterColor || undefined,
      customerName: filterCustomer || undefined,
      paymentMethods: filterPayment.length > 0 ? filterPayment : undefined,
      minAmountBaht: minNum !== null && Number.isFinite(minNum) ? minNum : null,
      maxAmountBaht: maxNum !== null && Number.isFinite(maxNum) ? maxNum : null,
    };
  }, [
    debouncedSearchText,
    filterDocTypes,
    filterStatuses,
    filterDeletedMode,
    filterBrand,
    filterModel,
    filterRam,
    filterStorage,
    filterColor,
    filterCustomer,
    filterPayment,
    minAmountStr,
    maxAmountStr,
  ]);

  const activeChips = useMemo(
    () =>
      buildActiveFilterChips(
        activeSmartFilter,
        (t) => DOCUMENT_TYPE_LABELS_TH[t]?.shortLabel || t
      ),
    [activeSmartFilter]
  );

  const advancedFilterCount = useMemo(
    () => activeChips.filter((c) => c.id !== 'searchText').length,
    [activeChips]
  );

  const clearAllSmartFilters = () => {
    setSearchText('');
    setFilterDocTypes([]);
    setFilterStatuses([]);
    setFilterDeletedMode('ALL');
    setFilterBrand('');
    setFilterModel('');
    setFilterRam('');
    setFilterStorage('');
    setFilterColor('');
    setFilterCustomer('');
    setFilterPayment([]);
    setMinAmountStr('');
    setMaxAmountStr('');
    setTablePage(1);
  };

  const handleRemoveChip = (chipId: string) => {
    setTablePage(1);
    switch (chipId) {
      case 'searchText': setSearchText(''); break;
      case 'documentTypes': setFilterDocTypes([]); break;
      case 'statuses': setFilterStatuses([]); break;
      case 'deletedMode': setFilterDeletedMode('ALL'); break;
      case 'brand': setFilterBrand(''); break;
      case 'model': setFilterModel(''); break;
      case 'ram': setFilterRam(''); break;
      case 'storage': setFilterStorage(''); break;
      case 'color': setFilterColor(''); break;
      case 'customerName': setFilterCustomer(''); break;
      case 'paymentMethods': setFilterPayment([]); break;
      case 'minAmountBaht': setMinAmountStr(''); break;
      case 'maxAmountBaht': setMaxAmountStr(''); break;
      default: break;
    }
  };

  // Filtered dataset driving KPIs, charts, table, AND filtered exports
  const salesFilteredDocs = useMemo(
    () => filterDocumentsSmart(periodBaseDocs, activeSmartFilter, referenceToday),
    [periodBaseDocs, activeSmartFilter, referenceToday]
  );

  const paginatedTable = useMemo(
    () => paginateItems(salesFilteredDocs, tablePage, tablePageSize),
    [salesFilteredDocs, tablePage, tablePageSize]
  );

  const salesMetrics = useMemo(
    () => aggregateSalesAndVatMetrics(salesFilteredDocs),
    [salesFilteredDocs]
  );

  const detailedStats = useMemo(
    () => ({
      topProducts: aggregateTopProducts(salesFilteredDocs, 5),
      topBrands: aggregateTopBrands(salesFilteredDocs, 5),
      topCustomers: aggregateTopCustomers(salesFilteredDocs, 5),
    }),
    [salesFilteredDocs]
  );

  // Group B & C: Monthly/Yearly Output VAT & Purchase VAT
  const periodPrefix = useMemo(
    () => (exportScope === 'YEAR' ? `${selectedYear}` : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`),
    [exportScope, selectedYear, selectedMonth]
  );
  const monthPeriodKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  const outputVatDocs = useMemo(
    () =>
      documents
        .filter(
          (d) =>
            d.status !== 'DRAFT' &&
            d.taxPeriod.startsWith(monthPeriodKey) &&
            ['TR', 'TAX', 'STAX', 'CN', 'DN'].includes(d.documentType) &&
            d.recognizesOutputVat
        )
        .sort((a, b) => a.documentNumber.localeCompare(b.documentNumber)),
    [documents, monthPeriodKey]
  );

  const periodPurchaseVat = useMemo(
    () =>
      purchaseVatRecords
        .filter((r) => r.taxPeriod.startsWith(monthPeriodKey))
        .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)),
    [purchaseVatRecords, monthPeriodKey]
  );

  const vatComparison = useMemo(() => {
    const metrics = aggregateSalesAndVatMetrics(outputVatDocs);
    const inputBaseSatang = periodPurchaseVat.reduce((s, r) => s + r.taxableAmountSatang, 0);
    const inputVatSatang = periodPurchaseVat.reduce((s, r) => s + r.deductibleVatSatang, 0);
    return {
      outputBaseSatang: metrics.salesExclVatSatang,
      outputVatSatang: metrics.outputVatSatang,
      inputBaseSatang,
      inputVatSatang,
      netVatSatang: metrics.outputVatSatang - inputVatSatang,
    };
  }, [outputVatDocs, periodPurchaseVat]);

  const handleSavePurchaseVat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddPurchaseVat || !invoiceNumber.trim() || !supplierName.trim()) return;
    if (validateThaiDate(invoiceDate, { required: true, label: 'วันที่ในใบกำกับภาษี' })) return;

    const unitPriceSatang = bahtToSatang(purchaseAmountBaht || '0');
    const calc = calculateDocumentTotals(
      [
        {
          id: 'p1',
          category: 'โทรศัพท์มือถือ',
          description: notes || 'ซื้อสินค้า/ค่าใช้จ่าย',
          quantity: 1,
          unitPriceSatang,
          discountSatang: 0,
          taxTreatment: 'STANDARD',
          vatRate: settings.defaultVatRate,
          devices: [],
        },
      ],
      purchasePriceMode,
      0
    );

    onAddPurchaseVat({
      invoiceDate,
      receiveDate: invoiceDate,
      taxPeriod: invoiceDate.slice(0, 7),
      invoiceNumber: invoiceNumber.trim(),
      supplierName: supplierName.trim(),
      supplierTaxId: supplierTaxId.trim() || '0000000000000',
      branchType: supplierBranch === '00000' ? 'HEAD_OFFICE' : 'BRANCH',
      branchCode: supplierBranch.trim() || '00000',
      taxableAmountSatang: calc.totalBeforeVatSatang,
      vatAmountSatang: calc.vatAmountSatang,
      totalAmountSatang: calc.grandTotalSatang,
      deductibilityStatus: 'DEDUCTIBLE',
      deductibleVatSatang: calc.vatAmountSatang,
      nonDeductibleVatSatang: 0,
      notes: notes.trim() || 'ซื้อสินค้า/ค่าใช้จ่ายร้าน',
      attachments: attachmentFileName
        ? [
            {
              id: `att-${Date.now()}`,
              fileName: attachmentFileName,
              fileType: attachmentFileName.toLowerCase().endsWith('.pdf') ? 'PDF' : 'IMAGE',
              relativePath: `Attachments/${Number(invoiceDate.slice(0, 4)) + 543}/${invoiceDate.slice(5, 7)}/${attachmentFileName}`,
              checksum: `sha256-${Date.now()}`,
              sizeBytes: 102400,
              uploadedAt: new Date().toISOString(),
            },
          ]
        : [],
    });

    setInvoiceNumber('');
    setSupplierName('');
    setSupplierTaxId('');
    setNotes('');
    setPurchaseAmountBaht('');
    setAttachmentFileName('');
    setShowAddPurchaseModal(false);
  };

  const activeFilterSummaryText = useMemo(() => {
    if (activeChips.length === 0) return 'ทั้งหมด (ไม่กรองเพิ่มเติม)';
    return activeChips.map((c) => c.label).join(' · ');
  }, [activeChips]);

  const handleOpenSavedPath = async (targetPath: string) => {
    const bridge = getElectronBridge();
    if (bridge?.openPath) {
      await bridge.openPath(targetPath);
    }
  };

  const handleShowInFolder = async (targetPath: string) => {
    const bridge = getElectronBridge();
    if (bridge?.showItemInFolder) {
      await bridge.showItemInFolder(targetPath);
    }
  };

  const handleExportAccountantZip = async () => {
    if (exportScope === 'CUSTOM') {
      const rangeCheck = validateThaiDateRange(exportCustomStart, exportCustomEnd, { required: true });
      if (!rangeCheck.valid) {
        setExportFeedback({
          variant: 'error',
          title: 'ช่วงวันที่ไม่ถูกต้อง',
          detail: rangeCheck.rangeError || rangeCheck.startError || rangeCheck.endError || 'กรุณาตรวจสอบช่วงวันที่',
        });
        return;
      }
    }
    setIsExportingZip(true);
    setLastExportResult(null);
    setExportFeedback(null);
    setZipProgress({ step: 'กำลังเตรียมข้อมูล...', current: 0, total: 1 });
    try {
      const desktopReady = isDesktopPdfEngineAvailable();
      const { generateAccountantExportPackageZip } = await import('../utils/exportEngine');
      const result = await generateAccountantExportPackageZip({
        settings,
        documents,
        purchaseVatRecords,
        periodKey: exportScope === 'CUSTOM' ? undefined : periodPrefix,
        customRange:
          exportScope === 'CUSTOM'
            ? { startDate: exportCustomStart, endDate: exportCustomEnd }
            : undefined,
        saveAsDialog: desktopReady,
        onProgress: (p) => setZipProgress(p),
      });
      if (result.canceled) return;
      setLastExportResult(result);
    } catch (err) {
      setExportFeedback({
        variant: 'error',
        title: 'ไม่สามารถสร้างชุดเอกสารบัญชี (ZIP) ได้',
        detail: err instanceof Error ? err.message : String(err),
        retryAction: 'ZIP',
      });
    } finally {
      setIsExportingZip(false);
      setZipProgress(null);
    }
  };

  const handleExportFilteredExcel = async () => {
    if (salesFilteredDocs.length === 0) return;
    setExportingExcel(true);
    setExportFeedback(null);
    try {
      const { exportDocumentsToExcel } = await import('../utils/exportEngine');
      const res = await exportDocumentsToExcel(
        settings,
        salesFilteredDocs,
        `รายงานสรุปยอดขาย_${salesPeriod}_${referenceToday}_${salesFilteredDocs.length}ฉบับ.xlsx`,
        periodLabel,
        { saveAsDialog: isDesktopPdfEngineAvailable() }
      );
      if (res.canceled) return;
      setExportFeedback({
        variant: 'success',
        title: `ส่งออก Excel สรุปยอดขายสำเร็จ (${salesFilteredDocs.length} เอกสาร · 6 แผ่นงาน)`,
        detail: `${periodLabel} · ${res.savedPath || res.fileName}`,
        savedPath: res.savedPath,
      });
    } catch (err) {
      setExportFeedback({
        variant: 'error',
        title: 'ไม่สามารถส่งออกไฟล์ Excel ได้',
        detail: err instanceof Error ? err.message : String(err),
        retryAction: 'SALES_EXCEL',
      });
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportFilteredPdf = async () => {
    if (salesFilteredDocs.length === 0) return;
    setExportingPdf(true);
    setExportFeedback(null);
    try {
      const { downloadSalesSummaryReportPdf } = await import('../utils/reportEngine');
      const res = await downloadSalesSummaryReportPdf({
        settings,
        documents: salesFilteredDocs,
        periodLabel,
        filterSummary: activeFilterSummaryText,
        fileName: `รายงานสรุปยอดขาย_${salesPeriod}_${referenceToday}_${salesFilteredDocs.length}ฉบับ.pdf`,
        saveAsDialog: isDesktopPdfEngineAvailable(),
      });
      if (res.canceled) return;
      setExportFeedback({
        variant: 'success',
        title: `ส่งออกรายงานสรุปยอดขาย PDF สำเร็จ (${salesFilteredDocs.length} เอกสาร)`,
        detail: `${periodLabel} · ${res.savedPath || res.fileName}`,
        savedPath: res.savedPath,
      });
    } catch (err) {
      setExportFeedback({
        variant: 'error',
        title: 'ไม่สามารถส่งออกรายงาน PDF ได้',
        detail: err instanceof Error ? err.message : String(err),
        retryAction: 'SALES_PDF',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportVatPdf = async (kind: 'VAT_SALES_PDF' | 'VAT_PURCHASE_PDF' | 'VAT_NET_PDF') => {
    setExportingPdf(true);
    setExportFeedback(null);
    const vatPeriodText = formatTaxPeriodThai(monthPeriodKey);
    const desktopReady = isDesktopPdfEngineAvailable();
    try {
      let res: { fileName: string; savedPath?: string; canceled?: boolean };
      const reportEngine = await import('../utils/reportEngine');
      if (kind === 'VAT_SALES_PDF') {
        res = await reportEngine.downloadSalesVatReportPdf({
          settings,
          documents: outputVatDocs,
          periodLabel: vatPeriodText,
          fileName: `04_รายงานภาษีขาย_${monthPeriodKey}.pdf`,
          saveAsDialog: desktopReady,
        });
      } else if (kind === 'VAT_PURCHASE_PDF') {
        res = await reportEngine.downloadPurchaseVatReportPdf({
          settings,
          records: periodPurchaseVat,
          periodLabel: vatPeriodText,
          fileName: `06_รายงานภาษีซื้อ_${monthPeriodKey}.pdf`,
          saveAsDialog: desktopReady,
        });
      } else {
        res = await reportEngine.downloadNetVatEstimateReportPdf({
          settings,
          documents: outputVatDocs,
          purchaseVatRecords: periodPurchaseVat,
          periodLabel: vatPeriodText,
          fileName: `10_สรุปประมาณการภาษีสุทธิ_${monthPeriodKey}.pdf`,
          saveAsDialog: desktopReady,
        });
      }
      if (res.canceled) return;
      setExportFeedback({
        variant: 'success',
        title: `ส่งออกไฟล์ ${res.fileName} สำเร็จ`,
        detail: `${vatPeriodText} · ${res.savedPath || res.fileName}`,
        savedPath: res.savedPath,
      });
    } catch (err) {
      setExportFeedback({
        variant: 'error',
        title: 'ไม่สามารถส่งออกรายงานภาษี PDF ได้',
        detail: err instanceof Error ? err.message : String(err),
        retryAction: kind,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleRetryExport = () => {
    const action = exportFeedback?.retryAction;
    if (action === 'SALES_EXCEL') void handleExportFilteredExcel();
    else if (action === 'SALES_PDF') void handleExportFilteredPdf();
    else if (action === 'VAT_SALES_PDF' || action === 'VAT_PURCHASE_PDF' || action === 'VAT_NET_PDF') {
      void handleExportVatPdf(action);
    } else if (action === 'ZIP') void handleExportAccountantZip();
  };

  const toggleDocType = (t: DocumentType) => {
    setTablePage(1);
    setFilterDocTypes((prev) =>
      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
    );
  };

  const toggleStatus = (s: DocumentStatus) => {
    setTablePage(1);
    setFilterStatuses((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    );
  };

  const togglePayment = (pm: PaymentMethod) => {
    setTablePage(1);
    setFilterPayment((prev) =>
      prev.includes(pm) ? prev.filter((x) => x !== pm) : [...prev, pm]
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="รายงานและภาษี"
        description={`สรุปยอดขาย กรองข้อมูลละเอียด ตารางรายการ และส่งออก Excel / PDF จริง · ${periodLabel}`}
        icon={BarChart3}
        iconTone="blue"
      />

      {!isDesktopPdfEngineAvailable() && getPdfExportLimitationNoticeTh() && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{getPdfExportLimitationNoticeTh()}</span>
        </div>
      )}

      {exportFeedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            exportFeedback.variant === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : exportFeedback.variant === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {exportFeedback.variant === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="font-bold">{exportFeedback.title}</div>
              {exportFeedback.detail && (
                <div className="opacity-85 break-all mt-0.5">{exportFeedback.detail}</div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {exportFeedback.savedPath && (
              <>
                <button
                  type="button"
                  onClick={() => void handleOpenSavedPath(exportFeedback.savedPath!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  เปิดไฟล์
                </button>
                <button
                  type="button"
                  onClick={() => void handleShowInFolder(exportFeedback.savedPath!)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  เปิดโฟลเดอร์
                </button>
              </>
            )}
            {exportFeedback.retryAction && (
              <button
                type="button"
                onClick={handleRetryExport}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                ลองใหม่
              </button>
            )}
            <button
              type="button"
              onClick={() => setExportFeedback(null)}
              className="p-1 opacity-70 hover:opacity-100"
              aria-label="ปิดการแจ้งเตือน"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 3 Report Groups Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <StatusCard
          title="สรุปยอดขาย"
          description="กรองอัจฉริยะ การ์ดคลิกเจาะลึก ตารางยอดขาย และส่งออกตามตัวกรอง"
          icon={BarChart3}
          tone="blue"
          active={activeGroup === 'SALES_SUMMARY'}
          onClick={() => setActiveGroup('SALES_SUMMARY')}
        />
        <StatusCard
          title="ภาษีซื้อและภาษีขาย"
          description="รายงานภาษีขาย บันทึกภาษีซื้อ และคำนวณภาษีสุทธิ"
          icon={Scale}
          tone="purple"
          active={activeGroup === 'VAT_REPORTS'}
          onClick={() => setActiveGroup('VAT_REPORTS')}
        />
        <StatusCard
          title="ส่งเอกสารให้สำนักงานบัญชี"
          description="ดาวน์โหลดไฟล์ ZIP รวม Excel และ PDF จริง"
          icon={FolderArchive}
          tone="emerald"
          active={activeGroup === 'ACCOUNTANT_EXPORT'}
          onClick={() => setActiveGroup('ACCOUNTANT_EXPORT')}
        />
      </div>

      {/* GROUP A — สรุปยอดขาย */}
      {activeGroup === 'SALES_SUMMARY' && (
        <div className="space-y-5">
          {/* Smart Filter Bar */}
          <FilterBar>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
                {(
                  [
                    { id: 'DAILY', label: 'รายวัน' },
                    { id: 'WEEKLY', label: 'รายสัปดาห์' },
                    { id: 'MONTHLY', label: 'รายเดือน' },
                    { id: 'QUARTERLY', label: 'รายไตรมาส' },
                    { id: 'YEARLY', label: 'รายปี' },
                    { id: 'ALL_YEARS', label: 'ทุกปี' },
                    { id: 'CUSTOM', label: 'กำหนดช่วงเอง' },
                  ] as { id: SalesPeriodMode; label: string }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSalesPeriod(p.id);
                      setTablePage(1);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      salesPeriod === p.id
                        ? 'bg-[#2563EB] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(salesPeriod === 'MONTHLY' ||
                  salesPeriod === 'QUARTERLY' ||
                  salesPeriod === 'YEARLY') && (
                  <select
                    value={selectedYear}
                    onChange={(e) => {
                      setSelectedYear(Number(e.target.value));
                      setTablePage(1);
                    }}
                    className="px-3 py-1.5 border border-[#E2E8F0] rounded-xl text-xs font-semibold bg-white"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        พ.ศ. {toBuddhistYear(y)}
                      </option>
                    ))}
                  </select>
                )}

                {salesPeriod === 'MONTHLY' && (
                  <select
                    value={selectedMonth}
                    onChange={(e) => {
                      setSelectedMonth(Number(e.target.value));
                      setTablePage(1);
                    }}
                    className="px-3 py-1.5 border border-[#E2E8F0] rounded-xl text-xs font-semibold bg-white"
                  >
                    {THAI_MONTH_NAMES.map((name, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}

                {salesPeriod === 'QUARTERLY' && (
                  <select
                    value={selectedQuarter}
                    onChange={(e) => {
                      setSelectedQuarter(Number(e.target.value));
                      setTablePage(1);
                    }}
                    className="px-3 py-1.5 border border-[#E2E8F0] rounded-xl text-xs font-semibold bg-white"
                  >
                    <option value={1}>ไตรมาส 1 (ม.ค. - มี.ค.)</option>
                    <option value={2}>ไตรมาส 2 (เม.ย. - มิ.ย.)</option>
                    <option value={3}>ไตรมาส 3 (ก.ค. - ก.ย.)</option>
                    <option value={4}>ไตรมาส 4 (ต.ค. - ธ.ค.)</option>
                  </select>
                )}

              </div>
            </div>

            {salesPeriod === 'CUSTOM' && (
              <div className="pt-3 border-t border-slate-100">
                <ThaiDateRangePicker
                  dataTestId="report-sales-date-range"
                  startDate={customStart}
                  endDate={customEnd}
                  size="sm"
                  onChange={({ startDate: nextStart, endDate: nextEnd }) => {
                    setCustomStart(nextStart);
                    setCustomEnd(nextEnd);
                    setTablePage(1);
                  }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <SearchInput
                value={searchText}
                onChange={(val) => {
                  setSearchText(val);
                  setTablePage(1);
                }}
                placeholder="ค้นหาเลขที่บิล, สัญญา, ลูกค้า, รุ่นมือถือ, IMEI, Serial..."
                className="flex-1 min-w-[240px]"
              />

              <FilterPopover
                label="ตัวกรองอัจฉริยะ"
                activeCount={advancedFilterCount}
                onReset={clearAllSmartFilters}
              >
                {/* Document Types */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#334155]">ประเภทเอกสาร</div>
                  <div className="flex flex-wrap gap-1.5">
                    {SELECTABLE_DOC_TYPES.map((t) => {
                      const active = filterDocTypes.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => toggleDocType(t)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-slate-50'
                          }`}
                        >
                          {DOCUMENT_TYPE_LABELS_TH[t]?.shortLabel || t}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Statuses */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#334155]">สถานะเอกสาร</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'ISSUED', label: 'ปกติ' },
                        { id: 'CANCELLED', label: 'ยกเลิกแล้ว' },
                        { id: 'REPLACED', label: 'แทนที่แล้ว' },
                      ] as { id: DocumentStatus; label: string }[]
                    ).map((st) => {
                      const active = filterStatuses.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => toggleStatus(st.id)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-slate-50'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Visibility */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[#334155]">การแสดงผล (Soft Delete)</div>
                  <select
                    value={filterDeletedMode}
                    onChange={(e) => {
                      setFilterDeletedMode(e.target.value as DeletedVisibilityFilter);
                      setTablePage(1);
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E2E8F0] text-xs bg-white"
                  >
                    <option value="ALL">ทั้งหมด (รวมเอกสารที่ซ่อน)</option>
                    <option value="VISIBLE_ONLY">เฉพาะที่แสดงปกติ</option>
                    <option value="DELETED_ONLY">เฉพาะที่ถูกซ่อน</option>
                  </select>
                </div>

                {/* Brand / Model / Specs */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">แบรนด์</label>
                    <select
                      value={filterBrand}
                      onChange={(e) => {
                        setFilterBrand(e.target.value);
                        setTablePage(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs bg-white"
                    >
                      <option value="">ทุกแบรนด์</option>
                      {facets.brands.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">ลูกค้า</label>
                    <select
                      value={filterCustomer}
                      onChange={(e) => {
                        setFilterCustomer(e.target.value);
                        setTablePage(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs bg-white"
                    >
                      <option value="">ทุกราย</option>
                      {facets.customers.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">RAM</label>
                    <select
                      value={filterRam}
                      onChange={(e) => {
                        setFilterRam(e.target.value);
                        setTablePage(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs bg-white"
                    >
                      <option value="">ทั้งหมด</option>
                      {facets.rams.map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">ความจุ</label>
                    <select
                      value={filterStorage}
                      onChange={(e) => {
                        setFilterStorage(e.target.value);
                        setTablePage(1);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs bg-white"
                    >
                      <option value="">ทั้งหมด</option>
                      {facets.storages.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">รุ่น</label>
                    <input
                      type="text"
                      list="minitax-report-models"
                      value={filterModel}
                      onChange={(e) => {
                        setFilterModel(e.target.value);
                        setTablePage(1);
                      }}
                      placeholder="เช่น iPhone 16"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs"
                    />
                    <datalist id="minitax-report-models">
                      {facets.models.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">สี</label>
                    <input
                      type="text"
                      list="minitax-report-colors"
                      value={filterColor}
                      onChange={(e) => {
                        setFilterColor(e.target.value);
                        setTablePage(1);
                      }}
                      placeholder="เช่น ดำ, ไทเทเนียม"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs"
                    />
                    <datalist id="minitax-report-colors">
                      {facets.colors.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {/* Payment Method */}
                {facets.paymentMethods.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#334155]">วิธีชำระเงิน</div>
                    <div className="flex flex-wrap gap-1.5">
                      {facets.paymentMethods.map((pm) => {
                        const active = filterPayment.includes(pm);
                        return (
                          <button
                            key={pm}
                            type="button"
                            onClick={() => togglePayment(pm)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                              active
                                ? 'bg-[#0891B2] text-white border-[#0891B2]'
                                : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-slate-50'
                            }`}
                          >
                            {pm}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Amount range */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">ยอดขั้นต่ำ (บาท)</label>
                    <input
                      type="number"
                      min="0"
                      value={minAmountStr}
                      onChange={(e) => {
                        setMinAmountStr(e.target.value);
                        setTablePage(1);
                      }}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#334155] mb-1">ยอดสูงสุด (บาท)</label>
                    <input
                      type="number"
                      min="0"
                      value={maxAmountStr}
                      onChange={(e) => {
                        setMaxAmountStr(e.target.value);
                        setTablePage(1);
                      }}
                      placeholder="ไม่จำกัด"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] text-xs font-mono"
                    />
                  </div>
                </div>
              </FilterPopover>
            </div>

            <ActiveFilterChips
              chips={activeChips}
              onRemoveChip={handleRemoveChip}
              onClearAll={clearAllSmartFilters}
            />
          </FilterBar>

          {/* 4 Clickable Gradient Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <InteractiveStatCard
              label="ยอดขายรวม (ตามตัวกรอง)"
              value={`฿${formatSatang(salesMetrics.grossSalesSatang)}`}
              subtext={`ยกเลิก ${salesMetrics.cancelledCount} ฉบับ`}
              icon={Banknote}
              tone="blue"
              onClick={() =>
                setDrilldown({
                  title: 'รายละเอียดเอกสารยอดขายตามตัวกรอง',
                  subtitle: `ช่วงเวลา: ${periodLabel}`,
                  docs: salesFilteredDocs,
                  prefix: 'MiniTax_Report_Sales',
                })
              }
            />
            <InteractiveStatCard
              label="มูลค่าก่อนภาษี"
              value={`฿${formatSatang(salesMetrics.salesExclVatSatang)}`}
              subtext={`เฉลี่ย ฿${formatSatang(salesMetrics.averageTransactionSatang)}`}
              icon={Wallet}
              tone="cyan"
              onClick={() =>
                setDrilldown({
                  title: 'รายละเอียดมูลค่าก่อนภาษี',
                  subtitle: `ช่วงเวลา: ${periodLabel}`,
                  docs: salesFilteredDocs.filter((d) => d.status === 'ISSUED'),
                  prefix: 'MiniTax_Report_BeforeVat',
                })
              }
            />
            <InteractiveStatCard
              label="ภาษีขาย (VAT)"
              value={`฿${formatSatang(salesMetrics.outputVatSatang)}`}
              subtext={`CN -฿${formatSatang(salesMetrics.creditNoteVatSatang)} · DN +฿${formatSatang(salesMetrics.debitNoteVatSatang)}`}
              icon={ReceiptText}
              tone="purple"
              onClick={() =>
                setDrilldown({
                  title: 'รายการเอกสารที่รับรู้ภาษีขาย (VAT)',
                  subtitle: `ช่วงเวลา: ${periodLabel}`,
                  docs: salesFilteredDocs.filter((d) => d.recognizesOutputVat),
                  prefix: 'MiniTax_Report_OutputVat',
                })
              }
            />
            <InteractiveStatCard
              label="จำนวนเอกสารปกติ"
              value={`${salesMetrics.activeIssuedCount} ฉบับ`}
              subtext={`ตรงตัวกรองทั้งหมด ${salesFilteredDocs.length} ฉบับ`}
              icon={Files}
              tone="emerald"
              onClick={() =>
                setDrilldown({
                  title: 'รายการเอกสารปกติที่ตรงตามตัวกรอง',
                  subtitle: `ช่วงเวลา: ${periodLabel} · รวมเอกสารปกติที่ซ่อน (ไม่รวมยกเลิก/แทนที่)`,
                  docs: salesFilteredDocs.filter((d) => d.status === 'ISSUED'),
                  prefix: 'MiniTax_Report_Issued',
                })
              }
            />
          </div>

          {/* Filtered Documents Table + Filtered Export (Exports ALL filtered rows, not just page) */}
          <DataTable>
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">
                  รายการบิลตามตัวกรอง ({salesFilteredDocs.length.toLocaleString('th-TH')} ฉบับ)
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  ช่วงเวลา: {periodLabel} · การส่งออกจะรวมทุกรายการที่ตรงตัวกรองทั้งหมด
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ExportButton
                  format="excel"
                  label={`ส่งออก Excel (${salesFilteredDocs.length})`}
                  disabled={salesFilteredDocs.length === 0}
                  loading={exportingExcel}
                  onClick={() => void handleExportFilteredExcel()}
                />
                <ExportButton
                  format="pdf"
                  label={`ส่งออก PDF (${salesFilteredDocs.length})`}
                  disabled={salesFilteredDocs.length === 0}
                  loading={exportingPdf}
                  onClick={() => void handleExportFilteredPdf()}
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-semibold text-[#64748B]">
                    <th className="py-2.5 px-4">เลขที่เอกสาร</th>
                    <th className="py-2.5 px-4">วันที่</th>
                    <th className="py-2.5 px-4">ลูกค้า / สินค้า</th>
                    <th className="py-2.5 px-4 text-right">ก่อน VAT</th>
                    <th className="py-2.5 px-4 text-right">VAT</th>
                    <th className="py-2.5 px-4 text-right">ยอดรวม</th>
                    <th className="py-2.5 px-4 text-center">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesFilteredDocs.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        <EmptyState
                          icon={Files}
                          title="ไม่มีรายการขายที่ตรงกับเงื่อนไข"
                          description="เลือกช่วงวันที่อื่นหรือกดล้างตัวกรองเพื่อดูรายการ"
                        />
                      </td>
                    </tr>
                  ) : (
                    paginatedTable.items.map((doc) => (
                      <tr
                        key={doc.id}
                        onClick={() => onViewDocument(doc)}
                        className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onViewDocument(doc);
                            }}
                            className="font-mono font-bold text-[#2563EB] hover:underline text-left"
                          >
                            {doc.documentNumber}
                          </button>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                          {formatThaiDateCompact(doc.issueDate)}
                        </td>
                        <td className="py-2.5 px-4 max-w-[260px]">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {doc.buyerSnapshot.name}
                          </div>
                          {doc.items[0]?.description && (
                            <div className="text-[11px] text-[#64748B] truncate">
                              {doc.items[0].description}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                          ฿{formatSatang(doc.totalBeforeVatSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-[#7C3AED] tabular-nums whitespace-nowrap">
                          ฿{formatSatang(doc.vatAmountSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-xs text-[#0F172A] tabular-nums whitespace-nowrap">
                          ฿{formatSatang(doc.grandTotalSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {doc.status === 'ISSUED' && <StatusBadge label="ปกติ" tone="emerald" />}
                            {doc.status === 'CANCELLED' && <StatusBadge label="ยกเลิก" tone="red" />}
                            {doc.status === 'REPLACED' && <StatusBadge label="แทนที่" tone="purple" />}
                            {doc.isDeleted && <StatusBadge label="ซ่อน" tone="orange" />}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {salesFilteredDocs.length > 0 && (
                  <tfoot>
                    <tr className="bg-[#F8FAFC] border-t-2 border-[#E2E8F0] text-xs font-bold text-[#0F172A]">
                      <td colSpan={3} className="py-3 px-4">
                        ยอดรวมตามตัวกรอง ({salesFilteredDocs.length.toLocaleString('th-TH')} รายการ · ปกติ {salesMetrics.activeIssuedCount.toLocaleString('th-TH')} ฉบับ)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#334155]">
                        ฿{formatSatang(salesMetrics.salesExclVatSatang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#7C3AED]">
                        ฿{formatSatang(salesMetrics.outputVatSatang)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#0F172A]">
                        ฿{formatSatang(salesMetrics.grossSalesSatang)}
                      </td>
                      <td className="py-3 px-4 text-center text-[10px] font-medium text-[#64748B] whitespace-nowrap">
                        ไม่รวมยกเลิก/แทนที่
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            <Pagination
              currentPage={paginatedTable.currentPage}
              totalPages={paginatedTable.totalPages}
              totalItems={paginatedTable.totalItems}
              startIndex={paginatedTable.startIndex}
              endIndex={paginatedTable.endIndex}
              pageSize={paginatedTable.pageSize}
              onPageChange={setTablePage}
              onPageSizeChange={(sz) => {
                setTablePageSize(sz);
                setTablePage(1);
              }}
            />
          </DataTable>

          {/* Expandable Detailed Statistics: Top Products, Brands & Customers (all clickable) */}
          <div className="mt-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDetailedStats(!showDetailedStats)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
            >
              <span className="text-sm font-bold text-[#0F172A]">
                สถิติเพิ่มเติม (สินค้าขายดี, แบรนด์ขายดี และ ลูกค้าประจำ — คลิกดูรายละเอียดได้)
              </span>
              {showDetailedStats ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showDetailedStats && (
              <div className="p-5 border-t border-[#E2E8F0] grid grid-cols-1 md:grid-cols-3 gap-4 bg-[#F8FAFC]">
                {/* Top Products */}
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <h3 className="text-xs font-bold text-[#0F172A] mb-3">
                    5 อันดับสินค้ายอดขายสูงสุด
                  </h3>
                  {detailedStats.topProducts.length === 0 ? (
                    <p className="text-xs text-slate-400">ไม่มีข้อมูล</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailedStats.topProducts.map((p, i) => (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() =>
                            setDrilldown({
                              title: `ยอดขายสินค้า: ${p.name}`,
                              subtitle: `ช่วงเวลา: ${periodLabel} · ${p.qty} ชิ้น`,
                              docs: filterDocumentsSmart(salesFilteredDocs, {
                                productDescription: p.name,
                                statuses: ['ISSUED'],
                              }),
                              prefix: 'MiniTax_Report_Product',
                            })
                          }
                          className="w-full text-left flex items-center justify-between text-xs p-1.5 rounded-lg hover:bg-blue-50 transition-colors"
                        >
                          <span className="font-medium text-slate-800 truncate pr-2">
                            {i + 1}. {p.name} ({p.qty})
                          </span>
                          <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                            ฿{formatSatang(p.totalSatang)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Top Brands */}
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <h3 className="text-xs font-bold text-[#0F172A] mb-3">
                    5 อันดับแบรนด์ยอดขายสูงสุด
                  </h3>
                  {detailedStats.topBrands.length === 0 ? (
                    <p className="text-xs text-slate-400">ไม่มีข้อมูล</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailedStats.topBrands.map((b, i) => (
                        <button
                          key={b.brand}
                          type="button"
                          onClick={() =>
                            setDrilldown({
                              title: `ยอดขายแบรนด์: ${b.brand}`,
                              subtitle: `ช่วงเวลา: ${periodLabel} · ${b.qty} ชิ้น`,
                              docs: filterDocumentsSmart(salesFilteredDocs, {
                                brand: b.brand === 'ไม่ระบุแบรนด์' ? undefined : b.brand,
                                statuses: ['ISSUED'],
                              }),
                              prefix: `MiniTax_Report_Brand_${b.brand}`,
                            })
                          }
                          className="w-full text-left flex items-center justify-between text-xs p-1.5 rounded-lg hover:bg-cyan-50 transition-colors"
                        >
                          <span className="font-medium text-slate-800 truncate pr-2">
                            {i + 1}. {b.brand} ({b.qty})
                          </span>
                          <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                            ฿{formatSatang(b.totalSatang)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Top Customers */}
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
                  <h3 className="text-xs font-bold text-[#0F172A] mb-3">
                    5 อันดับลูกค้าที่มียอดซื้อสูงสุด
                  </h3>
                  {detailedStats.topCustomers.length === 0 ? (
                    <p className="text-xs text-slate-400">ไม่มีข้อมูล</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailedStats.topCustomers.map((c, i) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() =>
                            setDrilldown({
                              title: `ยอดซื้อลูกค้า: ${c.name}`,
                              subtitle: `ช่วงเวลา: ${periodLabel} · ${c.docCount} บิล`,
                              docs: filterDocumentsSmart(salesFilteredDocs, {
                                customerName: c.name,
                                statuses: ['ISSUED'],
                              }),
                              prefix: 'MiniTax_Report_Customer',
                            })
                          }
                          className="w-full text-left flex items-center justify-between text-xs p-1.5 rounded-lg hover:bg-emerald-50 transition-colors"
                        >
                          <span className="font-medium text-slate-800 truncate pr-2">
                            {i + 1}. {c.name} ({c.docCount} บิล)
                          </span>
                          <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                            ฿{formatSatang(c.totalSatang)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GROUP B — ภาษีซื้อและภาษีขาย */}
      {activeGroup === 'VAT_REPORTS' && (
        <div className="space-y-5">
          <div className="mt-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">งวดภาษี:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="px-3 py-1.5 border border-[#E2E8F0] rounded-xl text-xs font-semibold bg-white"
              >
                {THAI_MONTH_NAMES.map((name, idx) => (
                  <option key={idx + 1} value={idx + 1}>{name}</option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-3 py-1.5 border border-[#E2E8F0] rounded-xl text-xs font-semibold bg-white"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>พ.ศ. {toBuddhistYear(y)}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void import('../utils/exportEngine').then(({ exportDocumentsToExcel }) =>
                    exportDocumentsToExcel(
                      settings,
                      outputVatDocs,
                      `03_รายงานภาษีขาย_${monthPeriodKey}.xlsx`,
                      formatTaxPeriodThai(monthPeriodKey),
                      { saveAsDialog: isDesktopPdfEngineAvailable() }
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Excel ภาษีขาย
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportVatPdf('VAT_SALES_PDF')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5 text-blue-600" />
                PDF ภาษีขาย
              </button>
              <button
                type="button"
                onClick={() =>
                  void import('../utils/exportEngine').then(({ exportPurchaseVatToExcel }) =>
                    exportPurchaseVatToExcel(
                      settings,
                      periodPurchaseVat,
                      `05_รายงานภาษีซื้อ_${monthPeriodKey}.xlsx`,
                      formatTaxPeriodThai(monthPeriodKey)
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Excel ภาษีซื้อ
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportVatPdf('VAT_PURCHASE_PDF')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5 text-blue-600" />
                PDF ภาษีซื้อ
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportVatPdf('VAT_NET_PDF')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-semibold disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5 text-purple-600" />
                PDF ประมาณการสุทธิ
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <InteractiveStatCard
              variant="surface"
              tone="blue"
              label={`ภาษีขายรวม (${outputVatDocs.length} ฉบับ)`}
              value={`฿${formatSatang(vatComparison.outputVatSatang)}`}
              subtext={`ฐานภาษีขาย: ฿${formatSatang(vatComparison.outputBaseSatang)}`}
              onClick={() =>
                setDrilldown({
                  title: `รายงานภาษีขาย งวด ${formatTaxPeriodThai(monthPeriodKey)}`,
                  subtitle: `เอกสารที่มีการรับรู้ภาษีขาย ${outputVatDocs.length} ฉบับ`,
                  docs: outputVatDocs,
                  prefix: `MiniTax_OutputVat_${monthPeriodKey}`,
                })
              }
            />
            <div className="mt-card p-5">
              <div className="text-xs font-semibold text-[#64748B]">
                ภาษีซื้อรวม ({periodPurchaseVat.length} รายการ)
              </div>
              <div className="text-2xl font-bold text-[#059669] font-mono tabular-nums mt-1.5">
                ฿{formatSatang(vatComparison.inputVatSatang)}
              </div>
              <div className="text-xs text-[#64748B] mt-1">
                ฐานภาษีซื้อ: ฿{formatSatang(vatComparison.inputBaseSatang)}
              </div>
            </div>
            <div className="mt-card p-5">
              <div className="text-xs font-semibold text-[#64748B]">
                ประมาณการภาษีมูลค่าเพิ่มสุทธิ (ภาษีขาย - ภาษีซื้อ)
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
                  vatComparison.netVatSatang >= 0 ? 'text-[#D97706]' : 'text-[#059669]'
                }`}
              >
                ฿{formatSatang(Math.abs(vatComparison.netVatSatang))}
              </div>
              <div className="text-xs text-[#64748B] mt-1">
                {vatComparison.netVatSatang >= 0
                  ? 'ประมาณการภาษีที่ต้องชำระเพิ่ม'
                  : 'ประมาณการภาษีชำระเกิน (เครดิตยกไป)'}
              </div>
            </div>
          </div>

          {/* Output VAT Table */}
          <DataTable>
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A]">
                1. รายงานภาษีขาย ({outputVatDocs.length} รายการ)
              </h2>
            </div>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] font-semibold text-[#475569]">
                    <th className="py-2.5 px-4">วันที่</th>
                    <th className="py-2.5 px-4">เลขที่ใบกำกับภาษี</th>
                    <th className="py-2.5 px-4">ชื่อผู้ซื้อ</th>
                    <th className="py-2.5 px-4">เลขผู้เสียภาษี</th>
                    <th className="py-2.5 px-4 text-right">มูลค่าก่อน VAT</th>
                    <th className="py-2.5 px-4 text-right">ภาษีขาย</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outputVatDocs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        ไม่มีรายการภาษีขายในงวดนี้
                      </td>
                    </tr>
                  ) : (
                    outputVatDocs.map((d) => (
                      <tr
                        key={d.id}
                        onClick={() => onViewDocument(d)}
                        className="hover:bg-blue-50/40 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 tabular-nums">{formatThaiDateCompact(d.issueDate)}</td>
                        <td className="py-2.5 px-4 font-mono font-bold text-[#2563EB]">{d.documentNumber}</td>
                        <td className="py-2.5 px-4">{d.buyerSnapshot.name}</td>
                        <td className="py-2.5 px-4 font-mono">{d.buyerSnapshot.taxId || '-'}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">฿{formatSatang(d.totalBeforeVatSatang)}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">฿{formatSatang(d.vatAmountSatang)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </DataTable>

          {/* Purchase VAT Table */}
          <DataTable>
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0F172A]">
                2. รายงานภาษีซื้อ ({periodPurchaseVat.length} รายการ)
              </h2>
              {onAddPurchaseVat && (
                <button
                  type="button"
                  onClick={() => setShowAddPurchaseModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  บันทึกใบกำกับภาษีซื้อ
                </button>
              )}
            </div>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] font-semibold text-[#475569]">
                    <th className="py-2.5 px-4">วันที่</th>
                    <th className="py-2.5 px-4">เลขที่ใบกำกับภาษีซื้อ</th>
                    <th className="py-2.5 px-4">ผู้ขาย / ร้านค้า</th>
                    <th className="py-2.5 px-4">หมายเหตุ / รายการ</th>
                    <th className="py-2.5 px-4 text-right">มูลค่าก่อน VAT</th>
                    <th className="py-2.5 px-4 text-right">ภาษีซื้อขอคืนได้</th>
                    <th className="py-2.5 px-4 text-center">ไฟล์แนบ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periodPurchaseVat.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        ไม่มีรายการภาษีซื้อในงวดนี้
                      </td>
                    </tr>
                  ) : (
                    periodPurchaseVat.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 tabular-nums">{formatThaiDateCompact(r.invoiceDate)}</td>
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-800">{r.invoiceNumber}</td>
                        <td className="py-2.5 px-4">{r.supplierName}</td>
                        <td className="py-2.5 px-4 text-slate-600">{r.notes || '-'}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">฿{formatSatang(r.taxableAmountSatang)}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#059669]">฿{formatSatang(r.deductibleVatSatang)}</td>
                        <td className="py-2.5 px-4 text-center">
                          {r.attachments && r.attachments.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[#2563EB]">
                              <Paperclip className="w-3 h-3" />
                              มีแนบ ({r.attachments.length})
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </DataTable>
        </div>
      )}

      {/* GROUP C — ส่งเอกสารให้สำนักงานบัญชี */}
      {activeGroup === 'ACCOUNTANT_EXPORT' && (
        <div className="mt-card p-6 space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-lg font-bold text-[#0F172A]">ส่งเอกสารให้สำนักงานบัญชี</h2>
            <p className="text-sm text-[#475569] leading-relaxed">
              เลือกงวดเดือนหรือปีที่ต้องการ แล้วกดปุ่ม{' '}
              <strong>&ldquo;ส่งออกชุดเอกสารบัญชี&rdquo;</strong> ระบบจะรวบรวมรายงานภาษีขาย
              รายงานภาษีซื้อ สรุปยอดขาย ทะเบียนคุมเอกสาร ไฟล์แนบภาษีซื้อ และไฟล์{' '}
              <strong>PDF ใบกำกับภาษี/ใบเสร็จจริงทุกฉบับ</strong> เป็นไฟล์ ZIP เดียวพร้อมส่งให้สำนักงานบัญชีทันที
            </p>
          </div>

          <div className="p-5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExportScope('MONTH')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                  exportScope === 'MONTH'
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-slate-700 border-[#E2E8F0]'
                }`}
              >
                ส่งออกรายเดือน
              </button>
              <button
                type="button"
                onClick={() => setExportScope('YEAR')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                  exportScope === 'YEAR'
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-slate-700 border-[#E2E8F0]'
                }`}
              >
                ส่งออกรายปี
              </button>
              <button
                type="button"
                onClick={() => setExportScope('CUSTOM')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${
                  exportScope === 'CUSTOM'
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-slate-700 border-[#E2E8F0]'
                }`}
              >
                กำหนดช่วงวันที่เอง
              </button>
            </div>

            {exportScope === 'CUSTOM' ? (
              <ThaiDateRangePicker
                dataTestId="report-export-date-range"
                startDate={exportCustomStart}
                endDate={exportCustomEnd}
                size="md"
                required
                clearable={false}
                onChange={({ startDate: nextStart, endDate: nextEnd }) => {
                  setExportCustomStart(nextStart);
                  setExportCustomEnd(nextEnd);
                }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {exportScope === 'MONTH' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">เลือกเดือน</label>
                    <select
                      value={selectedMonth}
                      onChange={(e) => setSelectedMonth(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-[#E2E8F0] rounded-xl text-sm bg-white font-semibold"
                    >
                      {THAI_MONTH_NAMES.map((name, idx) => (
                        <option key={idx + 1} value={idx + 1}>{name}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เลือกปี พ.ศ.</label>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E2E8F0] rounded-xl text-sm bg-white font-semibold"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>พ.ศ. {toBuddhistYear(y)}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="pt-2 space-y-3">
              <button
                type="button"
                disabled={isExportingZip}
                onClick={() => void handleExportAccountantZip()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-[#2563EB] hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold text-sm rounded-xl shadow-xs transition-colors"
              >
                <FolderArchive className="w-5 h-5" />
                {isExportingZip ? 'กำลังสร้างชุดเอกสารบัญชี...' : 'ส่งออกชุดเอกสารบัญชี'}
              </button>

              {zipProgress && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span className="truncate">{zipProgress.step}</span>
                    <span className="font-mono tabular-nums shrink-0 ml-2">
                      {zipProgress.current}/{Math.max(1, zipProgress.total)}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-150"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((zipProgress.current / Math.max(1, zipProgress.total)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {lastExportResult && (
              <div className="space-y-2">
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 text-xs font-semibold border px-3.5 py-2.5 rounded-xl ${
                    lastExportResult.complete
                      ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                      : 'text-amber-900 bg-amber-50 border-amber-200'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {lastExportResult.complete ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div>
                        {lastExportResult.complete
                          ? `สร้างชุดเอกสารครบถ้วน: ${lastExportResult.fileName}`
                          : `สร้างไฟล์ ${lastExportResult.fileName} แล้ว (ยังไม่ครบถ้วน · ขาด ${lastExportResult.missingCount} รายการ)`}
                      </div>
                      <div className="font-normal opacity-90 mt-0.5 break-all">
                        สำเนา PDF {lastExportResult.pdfCount} ฉบับ · หลักฐานภาษีซื้อ {lastExportResult.attachmentCount} ไฟล์
                        {lastExportResult.savedPath ? ` · ${lastExportResult.savedPath}` : ''}
                      </div>
                    </div>
                  </div>
                  {lastExportResult.savedPath && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleOpenSavedPath(lastExportResult.savedPath!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 font-semibold"
                      >
                        <ExternalLink className="w-3 h-3" />
                        เปิดไฟล์
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShowInFolder(lastExportResult.savedPath!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 font-semibold"
                      >
                        <FolderOpen className="w-3 h-3" />
                        เปิดโฟลเดอร์
                      </button>
                    </div>
                  )}
                </div>
                {lastExportResult.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2 rounded-xl"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-[#E2E8F0] pt-4">
            <div className="text-xs font-semibold text-slate-500 mb-2">
              หรือดาวน์โหลดเฉพาะไฟล์ Excel / PDF แยกตามประเภท ({formatTaxPeriodThai(monthPeriodKey)}):
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void import('../utils/exportEngine').then(({ exportDocumentsToExcel }) =>
                    exportDocumentsToExcel(
                      settings,
                      outputVatDocs,
                      `03_รายงานภาษีขาย_${monthPeriodKey}.xlsx`,
                      formatTaxPeriodThai(monthPeriodKey),
                      { saveAsDialog: isDesktopPdfEngineAvailable() }
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-[#E2E8F0] rounded-xl text-xs font-semibold text-slate-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                03_รายงานภาษีขาย.xlsx
              </button>
              <button
                type="button"
                onClick={() =>
                  void import('../utils/exportEngine').then(({ exportPurchaseVatToExcel }) =>
                    exportPurchaseVatToExcel(
                      settings,
                      periodPurchaseVat,
                      `05_รายงานภาษีซื้อ_${monthPeriodKey}.xlsx`,
                      formatTaxPeriodThai(monthPeriodKey)
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-[#E2E8F0] rounded-xl text-xs font-semibold text-slate-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                05_รายงานภาษีซื้อ.xlsx
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportVatPdf('VAT_NET_PDF')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-[#E2E8F0] rounded-xl text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5 text-purple-600" />
                10_สรุปประมาณการภาษีสุทธิ.pdf
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simple Add Purchase VAT Modal */}
      {showAddPurchaseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-[#E2E8F0] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="font-bold text-base text-[#0F172A]">บันทึกใบกำกับภาษีซื้อ</h3>
              <button
                type="button"
                onClick={() => setShowAddPurchaseModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePurchaseVat} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เลขที่ใบกำกับภาษีซื้อ *</label>
                  <input
                    type="text"
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="เช่น INV-2026-0089"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="report-purchase-invoice-date"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    วันที่ในใบกำกับภาษี *
                  </label>
                  <ThaiDatePicker
                    id="report-purchase-invoice-date"
                    dataTestId="report-purchase-invoice-date"
                    value={invoiceDate}
                    onChange={setInvoiceDate}
                    required
                    size="sm"
                    ariaLabel="วันที่ในใบกำกับภาษี"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อผู้ขาย / บริษัทคู่ค้า *</label>
                  <input
                    type="text"
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="เช่น บจก. ซินเน็ค (ประเทศไทย)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">เลขผู้เสียภาษีผู้ขาย</label>
                  <input
                    type="text"
                    maxLength={13}
                    value={supplierTaxId}
                    onChange={(e) => setSupplierTaxId(e.target.value)}
                    placeholder="13 หลัก"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">รายละเอียดสินค้า / ค่าใช้จ่าย</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="เช่น ซื้อเครื่อง iPhone / อุปกรณ์เสริม"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">รหัสสาขาผู้ขาย</label>
                  <input
                    type="text"
                    value={supplierBranch}
                    onChange={(e) => setSupplierBranch(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ยอดเงิน (บาท) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={purchaseAmountBaht}
                    onChange={(e) => setPurchaseAmountBaht(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">วิธีคิดภาษี</label>
                  <select
                    value={purchasePriceMode}
                    onChange={(e) => setPurchasePriceMode(e.target.value as 'INCLUSIVE' | 'EXCLUSIVE')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white"
                  >
                    <option value="INCLUSIVE">ราคารวม VAT 7% แล้ว</option>
                    <option value="EXCLUSIVE">ราคาก่อน VAT (แยก VAT 7%)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  แนบไฟล์รูปถ่ายหรือ PDF ใบกำกับภาษีซื้อ (ถ้ามี)
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setAttachmentFileName(f.name);
                  }}
                  className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddPurchaseModal(false)}
                  className="px-4 py-2 border border-[#E2E8F0] text-slate-700 rounded-xl text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#2563EB] hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
                >
                  บันทึกรายการภาษีซื้อ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Centered Drill-Down Modal */}
      <DocumentDrilldownModal
        open={drilldown !== null}
        title={drilldown?.title || ''}
        subtitle={drilldown?.subtitle}
        documents={drilldown?.docs || []}
        settings={settings}
        exportFilePrefix={drilldown?.prefix}
        onClose={() => setDrilldown(null)}
        onViewDocument={(doc) => onViewDocument(doc)}
      />
    </div>
  );
};
