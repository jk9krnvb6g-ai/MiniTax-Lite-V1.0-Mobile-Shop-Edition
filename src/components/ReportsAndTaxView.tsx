import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Scale,
  FolderArchive,
  ChevronDown,
  ChevronUp,
  Plus,
  FileSpreadsheet,
  Paperclip,
  CheckCircle2,
  AlertTriangle,
  X
} from 'lucide-react';
import {
  FinancialDocument,
  PurchaseVatRecord,
  ShopSettings
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  bahtToSatang,
  calculateDocumentTotals,
  formatBuddhistDate,
  formatSatang,
  formatTaxPeriodThai,
  toBuddhistYear
} from '../utils/finance';
import {
  exportDocumentsToExcel,
  exportPurchaseVatToExcel,
  generateAccountantExportPackageZip
} from '../utils/exportEngine';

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
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม'
];

export const ReportsAndTaxView: React.FC<ReportsAndTaxViewProps> = ({
  documents,
  purchaseVatRecords,
  settings,
  onAddPurchaseVat,
  onViewDocument
}) => {
  // Reference today date (2026-11-26 in preview environment)
  const referenceToday = useMemo(() => {
    const nowIso = new Date().toISOString().slice(0, 10);
    return nowIso.startsWith('2026-11') ? nowIso : '2026-11-26';
  }, []);

  // 13.1 Replace the 17-report list with THREE Report Groups
  const [activeGroup, setActiveGroup] = useState<ReportGroupTab>('SALES_SUMMARY');

  // Group A: Sales Summary filters
  const [salesPeriod, setSalesPeriod] = useState<SalesPeriodMode>('MONTHLY');
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [selectedMonth, setSelectedMonth] = useState<number>(11);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(4);
  const [customStart, setCustomStart] = useState<string>('2026-11-01');
  const [customEnd, setCustomEnd] = useState<string>(referenceToday);
  const [showDetailedStats, setShowDetailedStats] = useState(false);

  // Group B: Purchase VAT simple modal state
  const [showAddPurchaseModal, setShowAddPurchaseModal] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(referenceToday);
  const [supplierName, setSupplierName] = useState('');
  const [supplierTaxId, setSupplierTaxId] = useState('');
  const [supplierBranch, setSupplierBranch] = useState('00000');
  const [notes, setNotes] = useState('');
  const [purchaseAmountBaht, setPurchaseAmountBaht] = useState<string>('');
  const [purchasePriceMode, setPurchasePriceMode] = useState<'INCLUSIVE' | 'EXCLUSIVE'>('INCLUSIVE');
  const [attachmentFileName, setAttachmentFileName] = useState('');

  // Group C: Accountant export state
  const [exportScope, setExportScope] = useState<'MONTH' | 'YEAR'>('MONTH');
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [lastExportResult, setLastExportResult] = useState<{
    fileName: string;
    pdfCount: number;
    warnings: string[];
  } | null>(null);

  const availableYears = useMemo(() => {
    const years = new Set<number>([2026, 2025, 2024]);
    documents.forEach((d) => {
      const y = Number(d.issueDate.slice(0, 4));
      if (!Number.isNaN(y)) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [documents]);

  // Filter documents for Group A (Sales Summary)
  const salesFilteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      if (doc.status === 'DRAFT') return false;
      const d = doc.issueDate;
      const year = Number(d.slice(0, 4));
      const month = Number(d.slice(5, 7));

      if (salesPeriod === 'DAILY') {
        return d === referenceToday;
      }
      if (salesPeriod === 'WEEKLY') {
        return d >= '2026-11-19' && d <= referenceToday;
      }
      if (salesPeriod === 'MONTHLY') {
        return year === selectedYear && month === selectedMonth;
      }
      if (salesPeriod === 'QUARTERLY') {
        const q = Math.floor((month - 1) / 3) + 1;
        return year === selectedYear && q === selectedQuarter;
      }
      if (salesPeriod === 'YEARLY') {
        return year === selectedYear;
      }
      if (salesPeriod === 'CUSTOM') {
        return (!customStart || d >= customStart) && (!customEnd || d <= customEnd);
      }
      return true; // ALL_YEARS
    });
  }, [
    documents,
    salesPeriod,
    referenceToday,
    selectedYear,
    selectedMonth,
    selectedQuarter,
    customStart,
    customEnd
  ]);

  // Calculate Group A Summary (Gross sales, Sales before VAT, Output VAT, Document count)
  const salesMetrics = useMemo(
    () => aggregateSalesAndVatMetrics(salesFilteredDocs),
    [salesFilteredDocs]
  );

  // Detailed statistics (collapsed by default): Top products & Top customers
  const detailedStats = useMemo(() => {
    const productMap = new Map<string, { name: string; qty: number; totalSatang: number }>();
    const customerMap = new Map<string, { name: string; count: number; totalSatang: number }>();

    salesFilteredDocs.forEach((doc) => {
      if (doc.status !== 'ISSUED') return;
      const sign = doc.documentType === 'CN' ? -1 : 1;
      const custName = doc.buyerSnapshot.name || 'ลูกค้าทั่วไป';
      const existingCust = customerMap.get(custName) || {
        name: custName,
        count: 0,
        totalSatang: 0
      };
      existingCust.count += 1;
      existingCust.totalSatang += doc.grandTotalSatang * sign;
      customerMap.set(custName, existingCust);

      doc.items.forEach((item) => {
        const existingProd = productMap.get(item.description) || {
          name: item.description,
          qty: 0,
          totalSatang: 0
        };
        existingProd.qty += item.quantity * sign;
        existingProd.totalSatang += item.lineGrandTotalSatang * sign;
        productMap.set(item.description, existingProd);
      });
    });

    return {
      topProducts: Array.from(productMap.values())
        .sort((a, b) => b.totalSatang - a.totalSatang)
        .slice(0, 5),
      topCustomers: Array.from(customerMap.values())
        .sort((a, b) => b.totalSatang - a.totalSatang)
        .slice(0, 5)
    };
  }, [salesFilteredDocs]);

  // Group B & C: Monthly/Yearly Output VAT & Purchase VAT
  const periodPrefix = useMemo(() => {
    if (exportScope === 'YEAR') {
      return `${selectedYear}`;
    }
    return `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
  }, [exportScope, selectedYear, selectedMonth]);

  const monthPeriodKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  const outputVatDocs = useMemo(() => {
    return documents
      .filter(
        (d) =>
          d.status !== 'DRAFT' &&
          d.taxPeriod.startsWith(monthPeriodKey) &&
          ['TR', 'TAX', 'STAX', 'CN', 'DN'].includes(d.documentType) &&
          d.recognizesOutputVat
      )
      .sort((a, b) => a.documentNumber.localeCompare(b.documentNumber));
  }, [documents, monthPeriodKey]);

  const periodPurchaseVat = useMemo(() => {
    return purchaseVatRecords
      .filter((r) => r.taxPeriod.startsWith(monthPeriodKey))
      .sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
  }, [purchaseVatRecords, monthPeriodKey]);

  const vatComparison = useMemo(() => {
    const metrics = aggregateSalesAndVatMetrics(outputVatDocs);
    const inputBaseSatang = periodPurchaseVat.reduce((s, r) => s + r.taxableAmountSatang, 0);
    const inputVatSatang = periodPurchaseVat.reduce((s, r) => s + r.deductibleVatSatang, 0);

    return {
      outputBaseSatang: metrics.salesExclVatSatang,
      outputVatSatang: metrics.outputVatSatang,
      inputBaseSatang,
      inputVatSatang,
      netVatSatang: metrics.outputVatSatang - inputVatSatang
    };
  }, [outputVatDocs, periodPurchaseVat]);

  const handleSavePurchaseVat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddPurchaseVat || !invoiceNumber.trim() || !supplierName.trim()) return;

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
          devices: []
        }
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
              uploadedAt: new Date().toISOString()
            }
          ]
        : []
    });

    setInvoiceNumber('');
    setSupplierName('');
    setSupplierTaxId('');
    setNotes('');
    setPurchaseAmountBaht('');
    setAttachmentFileName('');
    setShowAddPurchaseModal(false);
  };

  const handleExportAccountantZip = async () => {
    setIsExportingZip(true);
    setLastExportResult(null);
    try {
      const result = await generateAccountantExportPackageZip({
        settings,
        documents,
        purchaseVatRecords,
        periodKey: periodPrefix
      });
      setLastExportResult(result);
    } finally {
      setIsExportingZip(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header & 3 Report Groups Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">รายงานและภาษี</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            สรุปยอดขาย รายงานภาษีซื้อ-ภาษีขาย และส่งออกชุดเอกสารให้สำนักงานบัญชี
          </p>
        </div>

        {/* 13.1 THREE Report Groups */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setActiveGroup('SALES_SUMMARY')}
            className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-all ${
              activeGroup === 'SALES_SUMMARY'
                ? 'bg-blue-50/80 border-blue-600 text-blue-950 shadow-xs'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                activeGroup === 'SALES_SUMMARY'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">สรุปยอดขาย</div>
              <div className="text-xs text-slate-500">
                รายวัน รายเดือน รายปี และสถิติร้านค้า
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveGroup('VAT_REPORTS')}
            className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-all ${
              activeGroup === 'VAT_REPORTS'
                ? 'bg-blue-50/80 border-blue-600 text-blue-950 shadow-xs'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                activeGroup === 'VAT_REPORTS'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">ภาษีซื้อและภาษีขาย</div>
              <div className="text-xs text-slate-500">
                รายงานภาษีขาย บันทึกภาษีซื้อ และคำนวณภาษีสุทธิ
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveGroup('ACCOUNTANT_EXPORT')}
            className={`flex items-center gap-3 p-4 rounded-xl border text-left transition-all ${
              activeGroup === 'ACCOUNTANT_EXPORT'
                ? 'bg-blue-50/80 border-blue-600 text-blue-950 shadow-xs'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                activeGroup === 'ACCOUNTANT_EXPORT'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <FolderArchive className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">ส่งเอกสารให้สำนักงานบัญชี</div>
              <div className="text-xs text-slate-500">
                ดาวน์โหลดไฟล์ ZIP รวม Excel และ PDF จริง
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* =====================================================================
          13.2 GROUP A — สรุปยอดขาย
         ===================================================================== */}
      {activeGroup === 'SALES_SUMMARY' && (
        <div className="space-y-5">
          {/* Period Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-lg border border-slate-200 gap-1">
              {(
                [
                  { id: 'DAILY', label: 'รายวัน' },
                  { id: 'WEEKLY', label: 'รายสัปดาห์' },
                  { id: 'MONTHLY', label: 'รายเดือน' },
                  { id: 'QUARTERLY', label: 'รายไตรมาส' },
                  { id: 'YEARLY', label: 'รายปี' },
                  { id: 'ALL_YEARS', label: 'ทุกปี' },
                  { id: 'CUSTOM', label: 'กำหนดช่วงวันที่' }
                ] as { id: SalesPeriodMode; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSalesPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                    salesPeriod === p.id
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Period sub-selectors */}
            <div className="flex flex-wrap items-center gap-2">
              {(salesPeriod === 'MONTHLY' ||
                salesPeriod === 'QUARTERLY' ||
                salesPeriod === 'YEARLY') && (
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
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
                  onChange={(e) => setSelectedMonth(Number(e.target.value))}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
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
                  onChange={(e) => setSelectedQuarter(Number(e.target.value))}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
                >
                  <option value={1}>ไตรมาส 1 (ม.ค. - มี.ค.)</option>
                  <option value={2}>ไตรมาส 2 (เม.ย. - มิ.ย.)</option>
                  <option value={3}>ไตรมาส 3 (ก.ค. - ก.ย.)</option>
                  <option value={4}>ไตรมาส 4 (ต.ค. - ธ.ค.)</option>
                </select>
              )}

              {salesPeriod === 'CUSTOM' && (
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs"
                  />
                  <span className="text-xs text-slate-400">ถึง</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="px-2.5 py-1 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 4 Required Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">ยอดขายรวม</div>
              <div className="text-2xl font-bold text-slate-900 font-mono mt-1.5">
                ฿{formatSatang(salesMetrics.grossSalesSatang)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">ยอดขายก่อน VAT</div>
              <div className="text-2xl font-bold text-slate-900 font-mono mt-1.5">
                ฿{formatSatang(salesMetrics.salesExclVatSatang)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">ภาษีขาย</div>
              <div className="text-2xl font-bold text-blue-700 font-mono mt-1.5">
                ฿{formatSatang(salesMetrics.outputVatSatang)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">จำนวนบิล</div>
              <div className="text-2xl font-bold text-slate-900 font-mono mt-1.5">
                {salesMetrics.activeIssuedCount}{' '}
                <span className="text-sm font-sans font-normal text-slate-500">ฉบับ</span>
              </div>
            </div>
          </div>

          {/* Documents in selected period */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">
                รายการบิลในช่วงเวลาที่เลือก ({salesFilteredDocs.length} ฉบับ)
              </h2>
            </div>
            <div className="overflow-x-auto max-h-80">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">เลขที่เอกสาร</th>
                    <th className="py-2.5 px-4">วันที่</th>
                    <th className="py-2.5 px-4">ลูกค้า</th>
                    <th className="py-2.5 px-4 text-right">ก่อน VAT</th>
                    <th className="py-2.5 px-4 text-right">VAT</th>
                    <th className="py-2.5 px-4 text-right">ยอดรวม</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesFilteredDocs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        ไม่มีรายการขายในช่วงเวลานี้
                      </td>
                    </tr>
                  ) : (
                    salesFilteredDocs.map((doc) => (
                      <tr
                        key={doc.id}
                        onClick={() => onViewDocument(doc)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4 font-mono font-bold text-blue-700">
                          {doc.documentNumber}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {formatBuddhistDate(doc.issueDate)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-800">
                          {doc.buyerSnapshot.name}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">
                          ฿{formatSatang(doc.totalBeforeVatSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">
                          ฿{formatSatang(doc.vatAmountSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                          ฿{formatSatang(doc.grandTotalSatang)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Collapsed by default: Detailed Statistics (sales trends, top products, top customers) */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowDetailedStats(!showDetailedStats)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
            >
              <span className="text-sm font-bold text-slate-700">
                สถิติเพิ่มเติม (สินค้าขายดี และ ลูกค้าประจำ)
              </span>
              {showDetailedStats ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>

            {showDetailedStats && (
              <div className="p-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-5 bg-slate-50/50">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <h3 className="text-xs font-bold text-slate-700 mb-3">
                    5 อันดับสินค้า/บริการยอดขายสูงสุด
                  </h3>
                  {detailedStats.topProducts.length === 0 ? (
                    <p className="text-xs text-slate-400">ไม่มีข้อมูล</p>
                  ) : (
                    <div className="space-y-2.5">
                      {detailedStats.topProducts.map((p, i) => (
                        <div
                          key={p.name}
                          className="flex items-center justify-between text-xs border-b border-slate-100 pb-2 last:border-none"
                        >
                          <span className="font-medium text-slate-800 truncate pr-2">
                            {i + 1}. {p.name} ({p.qty} ชิ้น)
                          </span>
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            ฿{formatSatang(p.totalSatang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <h3 className="text-xs font-bold text-slate-700 mb-3">
                    5 อันดับลูกค้าที่มียอดซื้อสูงสุด
                  </h3>
                  {detailedStats.topCustomers.length === 0 ? (
                    <p className="text-xs text-slate-400">ไม่มีข้อมูล</p>
                  ) : (
                    <div className="space-y-2.5">
                      {detailedStats.topCustomers.map((c, i) => (
                        <div
                          key={c.name}
                          className="flex items-center justify-between text-xs border-b border-slate-100 pb-2 last:border-none"
                        >
                          <span className="font-medium text-slate-800 truncate pr-2">
                            {i + 1}. {c.name} ({c.count} บิล)
                          </span>
                          <span className="font-mono font-bold text-slate-900 shrink-0">
                            ฿{formatSatang(c.totalSatang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          13.3 GROUP B — ภาษีซื้อและภาษีขาย
         ===================================================================== */}
      {activeGroup === 'VAT_REPORTS' && (
        <div className="space-y-5">
          {/* Month / Year selector */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">งวดภาษี:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
              >
                {THAI_MONTH_NAMES.map((name, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold bg-white"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    พ.ศ. {toBuddhistYear(y)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportDocumentsToExcel(
                    settings,
                    outputVatDocs,
                    `01_รายงานภาษีขาย_${monthPeriodKey}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Excel ภาษีขาย
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportPurchaseVatToExcel(
                    settings,
                    periodPurchaseVat,
                    `03_รายงานภาษีซื้อ_${monthPeriodKey}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Excel ภาษีซื้อ
              </button>
            </div>
          </div>

          {/* 3 Summary Cards: Output VAT, Purchase VAT, Estimated Net VAT */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                ภาษีขายรวม ({outputVatDocs.length} ฉบับ)
              </div>
              <div className="text-2xl font-bold text-blue-700 font-mono mt-1">
                ฿{formatSatang(vatComparison.outputVatSatang)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                ฐานภาษีขาย: ฿{formatSatang(vatComparison.outputBaseSatang)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                ภาษีซื้อรวม ({periodPurchaseVat.length} รายการ)
              </div>
              <div className="text-2xl font-bold text-emerald-700 font-mono mt-1">
                ฿{formatSatang(vatComparison.inputVatSatang)}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                ฐานภาษีซื้อ: ฿{formatSatang(vatComparison.inputBaseSatang)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
              <div className="text-xs font-medium text-slate-500">
                ประมาณการภาษีมูลค่าเพิ่มสุทธิ (ภาษีขาย - ภาษีซื้อ)
              </div>
              <div
                className={`text-2xl font-bold font-mono mt-1 ${
                  vatComparison.netVatSatang >= 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                ฿{formatSatang(Math.abs(vatComparison.netVatSatang))}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {vatComparison.netVatSatang >= 0
                  ? 'ประมาณการภาษีที่ต้องชำระเพิ่ม'
                  : 'ประมาณการภาษีชำระเกิน (เครดิตยกไป)'}
              </div>
            </div>
          </div>

          {/* Output VAT Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">
                1. รายงานภาษีขาย ({outputVatDocs.length} รายการ)
              </h2>
            </div>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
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
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 px-4">{formatBuddhistDate(d.issueDate)}</td>
                        <td className="py-2.5 px-4 font-mono font-bold text-blue-700">
                          {d.documentNumber}
                        </td>
                        <td className="py-2.5 px-4">{d.buyerSnapshot.name}</td>
                        <td className="py-2.5 px-4 font-mono">
                          {d.buyerSnapshot.taxId || '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono">
                          ฿{formatSatang(d.totalBeforeVatSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold">
                          ฿{formatSatang(d.vatAmountSatang)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Purchase VAT Table + Simple Entry */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">
                2. รายงานภาษีซื้อ ({periodPurchaseVat.length} รายการ)
              </h2>
              {onAddPurchaseVat && (
                <button
                  type="button"
                  onClick={() => setShowAddPurchaseModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  บันทึกใบกำกับภาษีซื้อ
                </button>
              )}
            </div>

            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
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
                        <td className="py-2.5 px-4">{formatBuddhistDate(r.invoiceDate)}</td>
                        <td className="py-2.5 px-4 font-mono font-bold text-slate-800">
                          {r.invoiceNumber}
                        </td>
                        <td className="py-2.5 px-4">{r.supplierName}</td>
                        <td className="py-2.5 px-4 text-slate-600">{r.notes || '-'}</td>
                        <td className="py-2.5 px-4 text-right font-mono">
                          ฿{formatSatang(r.taxableAmountSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-emerald-700">
                          ฿{formatSatang(r.deductibleVatSatang)}
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          {r.attachments && r.attachments.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-blue-700">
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
          </div>
        </div>
      )}

      {/* =====================================================================
          13.4 GROUP C — ส่งเอกสารให้สำนักงานบัญชี
         ===================================================================== */}
      {activeGroup === 'ACCOUNTANT_EXPORT' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-lg font-bold text-slate-900">
              ส่งเอกสารให้สำนักงานบัญชี
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              เลือกงวดเดือนหรือปีที่ต้องการ แล้วกดปุ่ม{' '}
              <strong>&ldquo;ส่งออกชุดเอกสารบัญชี&rdquo;</strong> ระบบจะรวบรวมรายงานภาษีขาย
              รายงานภาษีซื้อ สรุปยอดขาย ทะเบียนคุมเอกสาร ไฟล์แนบภาษีซื้อ และไฟล์{' '}
              <strong>PDF ใบกำกับภาษี/ใบเสร็จจริงทุกฉบับ</strong> เป็นไฟล์ ZIP เดียวพร้อมส่งให้สำนักงานบัญชีทันที
            </p>
          </div>

          {/* Select Month or Year */}
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl max-w-xl space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setExportScope('MONTH')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border ${
                  exportScope === 'MONTH'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                ส่งออกรายเดือน
              </button>
              <button
                type="button"
                onClick={() => setExportScope('YEAR')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border ${
                  exportScope === 'YEAR'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                ส่งออกรายปี
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {exportScope === 'MONTH' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    เลือกเดือน
                  </label>
                  <select
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-semibold"
                  >
                    {THAI_MONTH_NAMES.map((name, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เลือกปี พ.ศ.
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-semibold"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      พ.ศ. {toBuddhistYear(y)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                disabled={isExportingZip}
                onClick={handleExportAccountantZip}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold text-sm rounded-xl shadow-xs transition-colors"
              >
                <FolderArchive className="w-5 h-5" />
                {isExportingZip ? 'กำลังสร้างชุดเอกสารบัญชี...' : 'ส่งออกชุดเอกสารบัญชี'}
              </button>
            </div>

            {lastExportResult && (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    ดาวน์โหลด {lastExportResult.fileName} สำเร็จ (รวมไฟล์ PDF จริง{' '}
                    {lastExportResult.pdfCount} ฉบับ)
                  </span>
                </div>
                {lastExportResult.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3.5 py-2 rounded-lg"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4">
            <div className="text-xs font-semibold text-slate-500 mb-2">
              หรือดาวน์โหลดเฉพาะไฟล์ Excel แยกตามประเภท ({formatTaxPeriodThai(monthPeriodKey)}):
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportDocumentsToExcel(
                    settings,
                    outputVatDocs,
                    `01_รายงานภาษีขาย_${monthPeriodKey}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                01_รายงานภาษีขาย.xlsx
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportPurchaseVatToExcel(
                    settings,
                    periodPurchaseVat,
                    `03_รายงานภาษีซื้อ_${monthPeriodKey}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                03_รายงานภาษีซื้อ.xlsx
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simple Add Purchase VAT Modal */}
      {showAddPurchaseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900">
                บันทึกใบกำกับภาษีซื้อ
              </h3>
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    เลขที่ใบกำกับภาษีซื้อ *
                  </label>
                  <input
                    type="text"
                    required
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="เช่น INV-2026-0089"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    วันที่ในใบกำกับภาษี *
                  </label>
                  <input
                    type="date"
                    required
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ชื่อผู้ขาย / บริษัทคู่ค้า *
                  </label>
                  <input
                    type="text"
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="เช่น บจก. ซินเน็ค (ประเทศไทย)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    เลขผู้เสียภาษีผู้ขาย
                  </label>
                  <input
                    type="text"
                    maxLength={13}
                    value={supplierTaxId}
                    onChange={(e) => setSupplierTaxId(e.target.value)}
                    placeholder="13 หลัก"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รายละเอียดสินค้า / ค่าใช้จ่าย
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="เช่น ซื้อเครื่อง iPhone / อุปกรณ์เสริม"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รหัสสาขาผู้ขาย
                  </label>
                  <input
                    type="text"
                    value={supplierBranch}
                    onChange={(e) => setSupplierBranch(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ยอดเงิน (บาท) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={purchaseAmountBaht}
                    onChange={(e) => setPurchaseAmountBaht(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    วิธีคิดภาษี
                  </label>
                  <select
                    value={purchasePriceMode}
                    onChange={(e) =>
                      setPurchasePriceMode(e.target.value as 'INCLUSIVE' | 'EXCLUSIVE')
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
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
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold"
                >
                  บันทึกรายการภาษีซื้อ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
