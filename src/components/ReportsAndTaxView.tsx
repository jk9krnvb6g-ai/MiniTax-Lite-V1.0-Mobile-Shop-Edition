import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  FolderArchive,
  AlertTriangle,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import {
  FinancialDocument,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatSatang,
  formatTaxPeriodThai,
  toBuddhistYear,
} from '../utils/finance';
import {
  exportDocumentsToExcel,
  exportPurchaseVatToExcel,
  generateAccountantExportPackageZip,
} from '../utils/exportEngine';

export type ReportTypeId =
  | '01_DAILY_SALES'
  | '02_WEEKLY_SALES'
  | '03_MONTHLY_SALES'
  | '04_QUARTERLY_SALES'
  | '05_HALF_YEAR_SALES'
  | '06_ANNUAL_SALES'
  | '07_SALES_VAT'
  | '08_PURCHASE_VAT'
  | '09_VAT_SUMMARY'
  | '10_TAX_INVOICE_REG'
  | '11_RECEIPT_REG'
  | '12_CANCELLED_DOCS'
  | '13_CN_DN_REPORT'
  | '14_SALES_BY_CUSTOMER'
  | '15_SALES_BY_PRODUCT'
  | '16_PAYMENT_METHODS'
  | '17_MULTI_YEAR_COMPARISON';

const REPORT_TYPES: Array<{ id: ReportTypeId; title: string; group: string }> = [
  { id: '09_VAT_SUMMARY', title: '9. สรุปภาษีมูลค่าเพิ่มประจำงวด', group: 'ภาษีมูลค่าเพิ่ม' },
  { id: '07_SALES_VAT', title: '7. รายงานภาษีขาย', group: 'ภาษีมูลค่าเพิ่ม' },
  { id: '08_PURCHASE_VAT', title: '8. รายงานภาษีซื้อ', group: 'ภาษีมูลค่าเพิ่ม' },
  { id: '01_DAILY_SALES', title: '1. รายงานยอดขายรายวัน', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '02_WEEKLY_SALES', title: '2. รายงานยอดขายรายสัปดาห์', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '03_MONTHLY_SALES', title: '3. รายงานยอดขายรายเดือน', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '04_QUARTERLY_SALES', title: '4. รายงานยอดขายรายไตรมาส', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '05_HALF_YEAR_SALES', title: '5. รายงานยอดขายรายครึ่งปี', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '06_ANNUAL_SALES', title: '6. รายงานยอดขายรายปี (ม.ค.–ธ.ค.)', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '17_MULTI_YEAR_COMPARISON', title: '17. รายงานเปรียบเทียบยอดขายระหว่างปี', group: 'รายงานยอดขายตามช่วงเวลา' },
  { id: '10_TAX_INVOICE_REG', title: '10. ทะเบียนใบกำกับภาษี', group: 'ทะเบียนและวิเคราะห์' },
  { id: '11_RECEIPT_REG', title: '11. ทะเบียนใบเสร็จรับเงิน', group: 'ทะเบียนและวิเคราะห์' },
  { id: '12_CANCELLED_DOCS', title: '12. รายงานเอกสารยกเลิก', group: 'ทะเบียนและวิเคราะห์' },
  { id: '13_CN_DN_REPORT', title: '13. รายงานใบลดหนี้และใบเพิ่มหนี้', group: 'ทะเบียนและวิเคราะห์' },
  { id: '14_SALES_BY_CUSTOMER', title: '14. รายงานยอดขายแยกตามลูกค้า', group: 'ทะเบียนและวิเคราะห์' },
  { id: '15_SALES_BY_PRODUCT', title: '15. รายงานยอดขายแยกตามสินค้า', group: 'ทะเบียนและวิเคราะห์' },
  { id: '16_PAYMENT_METHODS', title: '16. รายงานช่องทางการชำระเงิน', group: 'ทะเบียนและวิเคราะห์' },
];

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
  'ธันวาคม',
];

interface ReportsAndTaxViewProps {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
}

export const ReportsAndTaxView: React.FC<ReportsAndTaxViewProps> = ({
  settings,
  documents,
  purchaseVatRecords,
}) => {
  const [selectedReport, setSelectedReport] = useState<ReportTypeId>('09_VAT_SUMMARY');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('2026-11');
  const [selectedYear, setSelectedYear] = useState<string>('2026');

  // Accountant Package selection checkboxes
  const [pkgIncludeSalesVat, setPkgIncludeSalesVat] = useState(true);
  const [pkgIncludePurchaseVat, setPkgIncludePurchaseVat] = useState(true);
  const [pkgIncludeSalesSummary, setPkgIncludeSalesSummary] = useState(true);
  const [pkgIncludeDocCopies, setPkgIncludeDocCopies] = useState(true);
  const [pkgIncludeCancelled, setPkgIncludeCancelled] = useState(true);
  const [pkgBusy, setPkgBusy] = useState(false);
  const [pkgResult, setPkgResult] = useState<{ fileName: string; warnings: string[] } | null>(
    null
  );

  const availableYears = useMemo(() => {
    const s = new Set<string>(['2024', '2025', '2026']);
    documents.forEach((d) => s.add(d.issueDate.slice(0, 4)));
    purchaseVatRecords.forEach((p) => s.add(p.invoiceDate.slice(0, 4)));
    return Array.from(s).sort().reverse();
  }, [documents, purchaseVatRecords]);

  // Period-filtered documents & purchase VAT
  const isAnnualReport =
    selectedReport === '06_ANNUAL_SALES' ||
    selectedReport === '04_QUARTERLY_SALES' ||
    selectedReport === '05_HALF_YEAR_SALES';

  const activeFilterPrefix =
    selectedReport === '17_MULTI_YEAR_COMPARISON'
      ? ''
      : isAnnualReport
      ? selectedYear
      : selectedPeriod;

  const periodDocs = useMemo(
    () =>
      documents.filter(
        (d) =>
          d.status !== 'DRAFT' &&
          (activeFilterPrefix === '' || d.taxPeriod.startsWith(activeFilterPrefix))
      ),
    [documents, activeFilterPrefix]
  );

  const periodPurchaseVat = useMemo(
    () =>
      purchaseVatRecords.filter(
        (p) => activeFilterPrefix === '' || p.taxPeriod.startsWith(activeFilterPrefix)
      ),
    [purchaseVatRecords, activeFilterPrefix]
  );

  const salesMetrics = useMemo(() => aggregateSalesAndVatMetrics(periodDocs), [periodDocs]);

  const purchaseTotals = useMemo(() => {
    return periodPurchaseVat.reduce(
      (acc, r) => {
        acc.taxable += r.taxableAmountSatang;
        acc.totalVat += r.vatAmountSatang;
        acc.deductible += r.deductibleVatSatang;
        acc.nonDeductible += r.nonDeductibleVatSatang;
        return acc;
      },
      { taxable: 0, totalVat: 0, deductible: 0, nonDeductible: 0 }
    );
  }, [periodPurchaseVat]);

  const estimatedNetVatSatang = salesMetrics.outputVatSatang - purchaseTotals.deductible;

  // Annual Jan-Dec breakdown for Report 06
  const annualMonthlyRows = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const mm = String(idx + 1).padStart(2, '0');
      const monthKey = `${selectedYear}-${mm}`;
      const mDocs = documents.filter((d) => d.status !== 'DRAFT' && d.taxPeriod === monthKey);
      const mPvat = purchaseVatRecords.filter((p) => p.taxPeriod === monthKey);
      const mMetrics = aggregateSalesAndVatMetrics(mDocs);
      const mDeductible = mPvat.reduce((s, r) => s + r.deductibleVatSatang, 0);
      return {
        monthIndex: idx + 1,
        monthName: THAI_MONTH_NAMES[idx],
        monthKey,
        docCount: mMetrics.activeIssuedCount,
        cancelledCount: mMetrics.cancelledCount,
        salesExclVatSatang: mMetrics.salesExclVatSatang,
        outputVatSatang: mMetrics.outputVatSatang,
        grossSalesSatang: mMetrics.grossSalesSatang,
        deductiblePurchaseVatSatang: mDeductible,
        estimatedNetVatSatang: mMetrics.outputVatSatang - mDeductible,
      };
    });
  }, [documents, purchaseVatRecords, selectedYear]);

  // Multi-year breakdown for Report 17
  const multiYearComparisonRows = useMemo(() => {
    const ascYears = [...availableYears].sort();
    return ascYears.map((yr, idx) => {
      const yDocs = documents.filter((d) => d.status !== 'DRAFT' && d.issueDate.startsWith(yr));
      const yPvat = purchaseVatRecords.filter((p) => p.invoiceDate.startsWith(yr));
      const m = aggregateSalesAndVatMetrics(yDocs);
      const pDed = yPvat.reduce((s, r) => s + r.deductibleVatSatang, 0);

      let yoyGrowth: string = '-';
      if (idx > 0) {
        const prevYr = ascYears[idx - 1];
        const prevDocs = documents.filter(
          (d) => d.status !== 'DRAFT' && d.issueDate.startsWith(prevYr)
        );
        const prevM = aggregateSalesAndVatMetrics(prevDocs);
        if (prevM.grossSalesSatang > 0) {
          const pct =
            ((m.grossSalesSatang - prevM.grossSalesSatang) / prevM.grossSalesSatang) * 100;
          yoyGrowth = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
        }
      }

      return {
        gregYear: yr,
        beYear: toBuddhistYear(Number(yr)),
        docCount: m.activeIssuedCount,
        cancelledCount: m.cancelledCount,
        salesExclVatSatang: m.salesExclVatSatang,
        outputVatSatang: m.outputVatSatang,
        grossSalesSatang: m.grossSalesSatang,
        deductiblePurchaseVatSatang: pDed,
        netVatSatang: m.outputVatSatang - pDed,
        yoyGrowth,
      };
    });
  }, [availableYears, documents, purchaseVatRecords]);

  const handleGenerateAccountantZip = async (mode: 'MONTHLY' | 'ANNUAL') => {
    setPkgBusy(true);
    setPkgResult(null);
    try {
      const targetKey = mode === 'ANNUAL' ? selectedYear : selectedPeriod;
      const res = await generateAccountantExportPackageZip({
        settings,
        documents,
        purchaseVatRecords,
        periodKey: targetKey,
        includeSalesVat: pkgIncludeSalesVat,
        includePurchaseVat: pkgIncludePurchaseVat,
        includeSalesSummary: pkgIncludeSalesSummary,
        includeDocumentCopies: pkgIncludeDocCopies,
        includeCancelledDocs: pkgIncludeCancelled,
      });
      setPkgResult(res);
    } finally {
      setPkgBusy(false);
    }
  };

  const currentReportTitle =
    REPORT_TYPES.find((r) => r.id === selectedReport)?.title || 'รายงานภาษีและบัญชี';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            รายงานภาษีมูลค่าเพิ่ม รายงานยอดขายหลายปี และชุดส่งออกสำนักงานบัญชี
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ครบทั้ง 17 รายงานมาตรฐาน พร้อมสรุปประมาณการภาษีมูลค่าเพิ่มสุทธิ และส่งออกชุดไฟล์ ZIP สำหรับนักบัญชีในคลิกเดียว
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 rounded-lg"
          >
            <Printer className="w-4 h-4" />
            พิมพ์รายงาน A4 / PDF
          </button>

          <button
            type="button"
            onClick={() =>
              selectedReport === '08_PURCHASE_VAT'
                ? exportPurchaseVatToExcel(settings, periodPurchaseVat)
                : exportDocumentsToExcel(settings, periodDocs)
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
          >
            <FileSpreadsheet className="w-4 h-4" />
            ส่งออกรายงาน Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* One-Click Accountant Export Package Card (Section 30) */}
      <section className="p-5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FolderArchive className="w-6 h-6 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                ชุดส่งออกเอกสารให้สำนักงานบัญชีในคลิกเดียว (Accountant Export Package .ZIP)
              </h2>
              <p className="text-xs text-slate-500">
                รวมไฟล์รายงานภาษีขาย (.xlsx), รายงานภาษีซื้อ (.xlsx), สรุปภาษีมูลค่าเพิ่ม, สำเนาใบกำกับภาษี/ใบเสร็จ/ใบลดหนี้ และรายการเอกสารยกเลิกแยกตามโฟลเดอร์มาตรฐาน 01–12
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pkgBusy}
              onClick={() => handleGenerateAccountantZip('MONTHLY')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
            >
              <FolderArchive className="w-4 h-4" />
              ดาวน์โหลดชุดบัญชีรายเดือน ({formatTaxPeriodThai(selectedPeriod)})
            </button>
            <button
              type="button"
              disabled={pkgBusy}
              onClick={() => handleGenerateAccountantZip('ANNUAL')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 rounded-lg disabled:opacity-50"
            >
              ดาวน์โหลดชุดบัญชีรายปี (พ.ศ. {toBuddhistYear(Number(selectedYear))})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pkgIncludeSalesVat}
              onChange={(e) => setPkgIncludeSalesVat(e.target.checked)}
            />
            <span>01–02 รายงานภาษีขาย</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pkgIncludePurchaseVat}
              onChange={(e) => setPkgIncludePurchaseVat(e.target.checked)}
            />
            <span>03–04 รายงานภาษีซื้อ & หลักฐาน</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pkgIncludeSalesSummary}
              onChange={(e) => setPkgIncludeSalesSummary(e.target.checked)}
            />
            <span>05–07 สรุปยอดขายและประมาณการ VAT</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pkgIncludeDocCopies}
              onChange={(e) => setPkgIncludeDocCopies(e.target.checked)}
            />
            <span>08–10 สำเนาใบกำกับภาษี/ใบเสร็จ/CN/DN</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pkgIncludeCancelled}
              onChange={(e) => setPkgIncludeCancelled(e.target.checked)}
            />
            <span>11 รายงานเอกสารยกเลิก</span>
          </label>
        </div>

        {pkgResult && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4" />
              <span>สร้างชุดไฟล์สำนักงานบัญชี {pkgResult.fileName} สำเร็จแล้ว</span>
            </div>
            {pkgResult.warnings.map((w, idx) => (
              <div key={idx} className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>ข้อสังเกตสำหรับผู้ทำบัญชี: {w}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Main 17 Reports Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: 17 Reports Menu */}
        <div className="lg:col-span-4 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
          <h2 className="text-xs font-bold text-slate-500 uppercase px-2">
            เลือกรายงาน (ทั้งหมด 17 รายงาน)
          </h2>
          <div className="space-y-1 max-h-[600px] overflow-y-auto pr-1">
            {REPORT_TYPES.map((rep) => (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelectedReport(rep.id)}
                className={`w-full text-left px-3 py-2 text-xs rounded-lg font-medium transition-colors ${
                  selectedReport === rep.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {rep.title}
              </button>
            ))}
          </div>
        </div>

        {/* Right Content: Selected Report Preview */}
        <div className="lg:col-span-8 p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          {/* Period / Year Filter Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {currentReportTitle}
              </h2>
              <p className="text-xs text-slate-500">
                {settings.legalName || settings.shopName} · เลขผู้เสียภาษี: {settings.taxId} (
                {settings.branchType === 'HEAD_OFFICE'
                  ? 'สำนักงานใหญ่'
                  : `สาขา ${settings.branchCode}`}
                )
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>งวดเดือนภาษี:</span>
                <input
                  type="month"
                  value={selectedPeriod}
                  onChange={(e) => {
                    setSelectedPeriod(e.target.value);
                    setSelectedYear(e.target.value.slice(0, 4));
                  }}
                  className="px-2.5 py-1.5 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </label>

              <label className="flex items-center gap-1.5">
                <span>ปี พ.ศ.:</span>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      พ.ศ. {toBuddhistYear(Number(y))}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Report 09: Monthly VAT Summary */}
          {selectedReport === '09_VAT_SUMMARY' && (
            <div className="space-y-4">
              {periodPurchaseVat.length === 0 && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    คำเตือน: ยังไม่มีการบันทึกภาษีซื้อในงวด {formatTaxPeriodThai(selectedPeriod)}{' '}
                    (การไม่มีรายการบันทึกไม่ได้ยืนยันว่าไม่มีภาษีซื้อ กรุณาตรวจสอบใบกำกับภาษีซื้อก่อนสรุปยอด)
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100">
                    1. ภาษีขาย (Output VAT)
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ยอดขายก่อนภาษีมูลค่าเพิ่ม:</span>
                    <span className="font-mono font-semibold tabular-nums">
                      ฿{formatSatang(salesMetrics.salesExclVatSatang)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ภาษีขายในงวด (หลังหักใบลดหนี้/เพิ่มหนี้):</span>
                    <span className="font-mono font-bold text-blue-600 tabular-nums">
                      ฿{formatSatang(salesMetrics.outputVatSatang)}
                    </span>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                  <h3 className="font-bold text-slate-900 dark:text-slate-100">
                    2. ภาษีซื้อ (Input VAT)
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-slate-500">มูลค่าซื้อก่อนภาษีรวม:</span>
                    <span className="font-mono font-semibold tabular-nums">
                      ฿{formatSatang(purchaseTotals.taxable)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ภาษีซื้อขอคืนได้ (Eligible Deductible):</span>
                    <span className="font-mono font-bold text-emerald-600 tabular-nums">
                      ฿{formatSatang(purchaseTotals.deductible)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ภาษีซื้อต้องห้าม (Non-Deductible):</span>
                    <span className="font-mono text-amber-600 tabular-nums">
                      ฿{formatSatang(purchaseTotals.nonDeductible)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-5 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase">
                    ประมาณการภาษีมูลค่าเพิ่มสุทธิ (Estimated Net VAT)
                  </span>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    คำนวณจาก: ภาษีขาย (฿{formatSatang(salesMetrics.outputVatSatang)}) หัก
                    ภาษีซื้อขอคืนได้ (฿{formatSatang(purchaseTotals.deductible)})
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-bold font-mono text-blue-700 dark:text-blue-300 tabular-nums">
                    ฿{formatSatang(Math.abs(estimatedNetVatSatang))}
                  </p>
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {estimatedNetVatSatang >= 0
                      ? 'ประมาณการภาษีที่ต้องชำระเพิ่มเติม'
                      : 'ประมาณการภาษีชำระเกิน (เครดิตยกไป)'}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                หมายเหตุสำคัญ: ข้อมูลนี้เป็น &ldquo;ประมาณการภาษีมูลค่าเพิ่มสุทธิ&rdquo;
                เพื่อช่วยเตรียมข้อมูลให้ผู้ประกอบการและสำนักงานบัญชีตรวจสอบ ไม่ใช่การยื่นแบบ ภ.พ.30
                อัตโนมัติต่อกรมสรรพากร
              </p>
            </div>
          )}

          {/* Report 06: Annual Sales Breakdown Jan - Dec */}
          {selectedReport === '06_ANNUAL_SALES' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <th className="py-2.5 px-3">เดือน (พ.ศ. {toBuddhistYear(Number(selectedYear))})</th>
                    <th className="py-2.5 px-2 text-right">จำนวนบิล</th>
                    <th className="py-2.5 px-3 text-right">ยอดขายก่อน VAT</th>
                    <th className="py-2.5 px-3 text-right">ภาษีขาย</th>
                    <th className="py-2.5 px-3 text-right">ยอดขายรวม VAT</th>
                    <th className="py-2.5 px-3 text-right">ภาษีซื้อขอคืนได้</th>
                    <th className="py-2.5 px-3 text-right">ประมาณการ VAT สุทธิ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {annualMonthlyRows.map((row) => (
                    <tr key={row.monthKey}>
                      <td className="py-2 px-3 font-medium">{row.monthName}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        {row.docCount} {row.cancelledCount > 0 ? `(ยกเลิก ${row.cancelledCount})` : ''}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatSatang(row.salesExclVatSatang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-blue-600">
                        {formatSatang(row.outputVatSatang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatSatang(row.grossSalesSatang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-600">
                        {formatSatang(row.deductiblePurchaseVatSatang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">
                        {formatSatang(row.estimatedNetVatSatang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Report 17: Multi-Year Comparison */}
          {selectedReport === '17_MULTI_YEAR_COMPARISON' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <th className="py-2.5 px-3">ปี พ.ศ.</th>
                    <th className="py-2.5 px-2 text-right">จำนวนเอกสาร</th>
                    <th className="py-2.5 px-3 text-right">ยอดขายก่อน VAT</th>
                    <th className="py-2.5 px-3 text-right">ภาษีขาย</th>
                    <th className="py-2.5 px-3 text-right">ยอดขายรวม VAT</th>
                    <th className="py-2.5 px-3 text-right">ภาษีซื้อขอคืนได้</th>
                    <th className="py-2.5 px-3 text-right">เติบโต (YoY)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {multiYearComparisonRows.map((row) => (
                    <tr key={row.gregYear}>
                      <td className="py-2.5 px-3 font-bold">พ.ศ. {row.beYear}</td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                        {row.docCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        ฿{formatSatang(row.salesExclVatSatang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-600">
                        ฿{formatSatang(row.outputVatSatang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        ฿{formatSatang(row.grossSalesSatang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600">
                        ฿{formatSatang(row.deductiblePurchaseVatSatang)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                        {row.yoyGrowth}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Report 08: Purchase VAT Table */}
          {selectedReport === '08_PURCHASE_VAT' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <th className="py-2.5 px-3">วันที่</th>
                    <th className="py-2.5 px-3">เลขที่ใบกำกับซื้อ</th>
                    <th className="py-2.5 px-3">ชื่อผู้ขาย</th>
                    <th className="py-2.5 px-3 text-right">ฐานภาษี</th>
                    <th className="py-2.5 px-3 text-right">ภาษีซื้อขอคืนได้</th>
                    <th className="py-2.5 px-3 text-right">ภาษีซื้อต้องห้าม</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {periodPurchaseVat.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-3">{formatBuddhistDate(p.invoiceDate)}</td>
                      <td className="py-2 px-3 font-mono font-semibold">{p.invoiceNumber}</td>
                      <td className="py-2 px-3">{p.supplierName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatSatang(p.taxableAmountSatang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-600 tabular-nums">
                        {formatSatang(p.deductibleVatSatang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-amber-600 tabular-nums">
                        {formatSatang(p.nonDeductibleVatSatang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Other Detailed Sales / Tax Register Reports */}
          {![
            '09_VAT_SUMMARY',
            '06_ANNUAL_SALES',
            '17_MULTI_YEAR_COMPARISON',
            '08_PURCHASE_VAT',
          ].includes(selectedReport) && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                    <th className="py-2.5 px-3">วันที่</th>
                    <th className="py-2.5 px-3">เลขที่เอกสาร</th>
                    <th className="py-2.5 px-2">ประเภท</th>
                    <th className="py-2.5 px-3">ลูกค้า / เลขผู้เสียภาษี</th>
                    <th className="py-2.5 px-3 text-right">มูลค่าก่อนภาษี</th>
                    <th className="py-2.5 px-3 text-right">VAT</th>
                    <th className="py-2.5 px-3 text-right">ยอดรวม</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {periodDocs
                    .filter((doc) => {
                      if (selectedReport === '12_CANCELLED_DOCS')
                        return doc.status === 'CANCELLED';
                      if (selectedReport === '13_CN_DN_REPORT')
                        return doc.documentType === 'CN' || doc.documentType === 'DN';
                      if (selectedReport === '11_RECEIPT_REG')
                        return doc.documentType === 'REC' || doc.documentType === 'TR';
                      if (
                        selectedReport === '07_SALES_VAT' ||
                        selectedReport === '10_TAX_INVOICE_REG'
                      )
                        return ['TAX', 'STAX', 'TR', 'CN', 'DN'].includes(doc.documentType);
                      return true;
                    })
                    .map((doc) => (
                      <tr key={doc.id}>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {formatBuddhistDate(doc.issueDate)}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-blue-600">
                          {doc.documentNumber}
                        </td>
                        <td className="py-2 px-2">{doc.documentType}</td>
                        <td className="py-2 px-3 truncate max-w-[200px]">
                          {doc.buyerSnapshot.name} ({doc.buyerSnapshot.taxId || '-'})
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatSatang(doc.totalBeforeVatSatang)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatSatang(doc.vatAmountSatang)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                          {formatSatang(doc.grandTotalSatang)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
