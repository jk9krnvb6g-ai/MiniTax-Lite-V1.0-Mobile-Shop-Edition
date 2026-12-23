import React, { useMemo, useState } from 'react';
import {
  Plus,
  History,
  BarChart3,
  FileText,
  Banknote,
  ReceiptText,
  Wallet,
  Files,
  Settings,
  TrendingUp,
  PieChart as PieChartIcon,
  Smartphone,
  Tag,
  Scale,
  ArrowRight,
  Home,
  Users,
  CheckCircle2,
  XCircle,
  EyeOff,
  FileEdit,
  Calendar,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  BackupHistoryItem,
  Customer,
  DocumentType,
  FinancialDocument,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatSatang,
} from '../utils/finance';
import { formatThaiDateCompact } from '../utils/thaiDate';
import { DOCUMENT_TYPE_LABELS_TH } from '../utils/documentLabels';
import {
  aggregateTopBrands,
  aggregateTopProducts,
  computeDocumentCounts,
  filterDocumentsSmart,
  getLocalTodayIso,
  resolveDatePresetRange,
} from '../utils/analyticsFilter';
import {
  DataTable,
  EmptyState,
  Notification,
  PageHeader,
  StatusBadge,
  StatusCard,
} from './ui/DesignSystem';
import { InteractiveChart, InteractiveStatCard } from './ui/InteractiveAnalytics';
import { CustomerDrilldownModal, DocumentDrilldownModal } from './ui/DocumentDrilldownModal';

export type HomePeriodFilter = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR';

const HOME_PERIOD_OPTIONS: Array<{ id: HomePeriodFilter; label: string }> = [
  { id: 'TODAY', label: 'วันนี้' },
  { id: 'THIS_WEEK', label: 'สัปดาห์นี้' },
  { id: 'THIS_MONTH', label: 'เดือนนี้' },
  { id: 'THIS_YEAR', label: 'ปีนี้' },
];

const CHART_COLORS = ['#2563EB', '#059669', '#0891B2', '#7C3AED', '#D97706', '#EA580C'];

interface DashboardViewProps {
  settings: ShopSettings;
  documents: FinancialDocument[];
  customers?: Customer[];
  purchaseVatRecords?: PurchaseVatRecord[];
  backupHistory?: BackupHistoryItem[];
  onNavigateToIssueDoc: () => void;
  onNavigateToHistory: () => void;
  onNavigateToReports: () => void;
  onNavigateToBackupSettings?: () => void;
  onSelectDocumentForPreview: (doc: FinancialDocument) => void;
}

interface DrilldownState {
  title: string;
  subtitle: string;
  documents: FinancialDocument[];
  exportFilePrefix: string;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  documents,
  customers = [],
  purchaseVatRecords = [],
  backupHistory = [],
  onNavigateToIssueDoc,
  onNavigateToHistory,
  onNavigateToReports,
  onNavigateToBackupSettings,
  onSelectDocumentForPreview,
}) => {
  const [period, setPeriod] = useState<HomePeriodFilter>('THIS_MONTH');
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [showCustomersModal, setShowCustomersModal] = useState(false);

  const referenceToday = useMemo(() => getLocalTodayIso(), []);

  const periodRange = useMemo(
    () => resolveDatePresetRange(period, referenceToday),
    [period, referenceToday]
  );

  // Quick period sales snapshots for clickable KPI row
  const quickPeriodMetrics = useMemo(() => {
    const todayRange = resolveDatePresetRange('TODAY', referenceToday);
    const weekRange = resolveDatePresetRange('THIS_WEEK', referenceToday);
    const monthRange = resolveDatePresetRange('THIS_MONTH', referenceToday);
    const yearRange = resolveDatePresetRange('THIS_YEAR', referenceToday);

    const sliceByRange = (start: string, end: string) =>
      documents.filter((d) => d.status !== 'DRAFT' && d.issueDate >= start && d.issueDate <= end);

    const todayDocs = sliceByRange(todayRange.startDate, todayRange.endDate);
    const weekDocs = sliceByRange(weekRange.startDate, weekRange.endDate);
    const monthDocs = sliceByRange(monthRange.startDate, monthRange.endDate);
    const yearDocs = sliceByRange(yearRange.startDate, yearRange.endDate);

    return {
      today: { docs: todayDocs, metrics: aggregateSalesAndVatMetrics(todayDocs), label: 'วันนี้' },
      week: { docs: weekDocs, metrics: aggregateSalesAndVatMetrics(weekDocs), label: 'สัปดาห์นี้' },
      month: { docs: monthDocs, metrics: aggregateSalesAndVatMetrics(monthDocs), label: 'เดือนนี้' },
      year: { docs: yearDocs, metrics: aggregateSalesAndVatMetrics(yearDocs), label: 'ปีนี้' },
    };
  }, [documents, referenceToday]);

  const periodDocuments = useMemo(
    () =>
      documents.filter(
        (d) =>
          d.status !== 'DRAFT' &&
          d.issueDate >= periodRange.startDate &&
          d.issueDate <= periodRange.endDate
      ),
    [documents, periodRange]
  );

  const periodAllWithDrafts = useMemo(
    () =>
      documents.filter(
        (d) => d.issueDate >= periodRange.startDate && d.issueDate <= periodRange.endDate
      ),
    [documents, periodRange]
  );

  const metrics = useMemo(
    () => aggregateSalesAndVatMetrics(periodDocuments),
    [periodDocuments]
  );

  const lifecycleCounts = useMemo(() => computeDocumentCounts(documents), [documents]);

  const periodInputVatSatang = useMemo(() => {
    return purchaseVatRecords
      .filter(
        (r) => r.invoiceDate >= periodRange.startDate && r.invoiceDate <= periodRange.endDate
      )
      .reduce((sum, r) => sum + r.deductibleVatSatang, 0);
  }, [purchaseVatRecords, periodRange]);

  // Interactive Sales Trend Bar Chart (clickable by date/month bucket)
  const salesTrendData = useMemo(() => {
    const buckets = new Map<
      string,
      { bucketKey: string; label: string; salesBaht: number; vatBaht: number; docs: FinancialDocument[] }
    >();

    if (period === 'THIS_YEAR') {
      const year = referenceToday.slice(0, 4);
      const thaiMonths = [
        'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
        'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
      ];
      for (let m = 1; m <= 12; m++) {
        const key = `${year}-${String(m).padStart(2, '0')}`;
        buckets.set(key, {
          bucketKey: key,
          label: thaiMonths[m - 1],
          salesBaht: 0,
          vatBaht: 0,
          docs: [],
        });
      }
      for (const doc of periodDocuments) {
        if (doc.status !== 'ISSUED') continue;
        const key = doc.issueDate.slice(0, 7);
        const cur = buckets.get(key);
        if (!cur) continue;
        cur.docs.push(doc);
        const sign = doc.documentType === 'CN' ? -1 : 1;
        if (doc.documentType === 'CN' || doc.documentType === 'DN' || doc.countsAsPrimarySale) {
          cur.salesBaht += (doc.grandTotalSatang * sign) / 100;
        }
        if (doc.recognizesOutputVat) {
          cur.vatBaht += (doc.vatAmountSatang * sign) / 100;
        }
      }
      return Array.from(buckets.values());
    }

    for (const doc of periodDocuments) {
      if (doc.status !== 'ISSUED') continue;
      const key = doc.issueDate;
      const cur = buckets.get(key) || {
        bucketKey: key,
        label: `${Number(key.slice(8, 10))}/${Number(key.slice(5, 7))}`,
        salesBaht: 0,
        vatBaht: 0,
        docs: [],
      };
      cur.docs.push(doc);
      const sign = doc.documentType === 'CN' ? -1 : 1;
      if (doc.documentType === 'CN' || doc.documentType === 'DN' || doc.countsAsPrimarySale) {
        cur.salesBaht += (doc.grandTotalSatang * sign) / 100;
      }
      if (doc.recognizesOutputVat) {
        cur.vatBaht += (doc.vatAmountSatang * sign) / 100;
      }
      buckets.set(key, cur);
    }

    return Array.from(buckets.values()).sort((a, b) => a.bucketKey.localeCompare(b.bucketKey));
  }, [period, periodDocuments, referenceToday]);

  // Interactive Sales Proportion Donut Chart (by Document Type)
  const salesByTypeData = useMemo(() => {
    const map = new Map<
      DocumentType,
      { docType: DocumentType; name: string; value: number; docs: FinancialDocument[] }
    >();
    for (const doc of periodDocuments) {
      if (doc.status !== 'ISSUED' || doc.documentType === 'CN') continue;
      if (doc.documentType !== 'DN' && !doc.countsAsPrimarySale) continue;
      const name = DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType;
      const prev = map.get(doc.documentType) || { docType: doc.documentType, name, value: 0, docs: [] };
      prev.value += Math.max(0, doc.grandTotalSatang / 100);
      prev.docs.push(doc);
      map.set(doc.documentType, prev);
    }
    return Array.from(map.values())
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [periodDocuments]);

  // Real Top Products & Top Brands in selected period
  const topProducts = useMemo(
    () => aggregateTopProducts(periodDocuments, 5),
    [periodDocuments]
  );

  const topBrands = useMemo(
    () => aggregateTopBrands(periodDocuments, 5),
    [periodDocuments]
  );

  // Latest five non-draft documents
  const latestFiveDocuments = useMemo(() => {
    return [...documents]
      .filter((d) => d.status !== 'DRAFT')
      .sort((a, b) => {
        if (a.issueDate !== b.issueDate) return b.issueDate.localeCompare(a.issueDate);
        return b.createdAt.localeCompare(a.createdAt);
      })
      .slice(0, 5);
  }, [documents]);

  const backupWarningMessage = useMemo(() => {
    if (!settings.autoBackupEnabled) {
      return 'การสำรองข้อมูลอัตโนมัติถูกปิดอยู่ แนะนำให้เปิดใช้งานเพื่อปกป้องข้อมูลบิลของร้าน';
    }
    const lastSuccess = backupHistory.find((b) => b.status === 'SUCCESS');
    if (!lastSuccess) {
      return 'ยังไม่มีไฟล์สำรองข้อมูลของร้าน แนะนำให้กดสำรองข้อมูลเก็บไว้ 1 ชุด';
    }
    return null;
  }, [settings.autoBackupEnabled, backupHistory]);

  const netVatSatang = metrics.outputVatSatang - periodInputVatSatang;

  const openDrilldown = (
    title: string,
    subtitle: string,
    docs: FinancialDocument[],
    exportFilePrefix = 'MiniTax_Dashboard'
  ) => {
    setDrilldown({ title, subtitle, documents: docs, exportFilePrefix });
  };

  return (
    <div className="space-y-5">
      {/* Page Header + Period Switcher + Primary Action */}
      <PageHeader
        title={`ภาพรวม${settings.shopName ? ` — ${settings.shopName}` : 'ร้านค้า'}`}
        description={`ข้อมูลจริง ณ วันที่ ${formatBuddhistDate(referenceToday)} · ช่วงเวลาที่เลือก: ${periodRange.label} (คลิกการ์ดหรือกราฟเพื่อดูรายละเอียด)`}
        icon={Home}
        iconTone="blue"
        actions={
          <>
            <div
              role="group"
              aria-label="เลือกช่วงเวลาสรุปยอดขาย"
              className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl"
            >
              {HOME_PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                    period === opt.id
                      ? 'bg-[#2563EB] text-white shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A] hover:bg-white/70'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onNavigateToIssueDoc}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs md:text-sm font-bold text-white bg-[#059669] hover:bg-emerald-700 rounded-xl shadow-sm shadow-emerald-600/20 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              ออกเอกสารใหม่
            </button>
          </>
        }
      />

      {/* Conditional Backup Warning */}
      {backupWarningMessage && (
        <Notification
          variant="warning"
          title="แจ้งเตือนการสำรองข้อมูล"
          description={backupWarningMessage}
          action={
            onNavigateToBackupSettings ? (
              <button
                type="button"
                onClick={onNavigateToBackupSettings}
                className="px-3.5 py-1.5 text-xs font-bold bg-[#D97706] hover:bg-amber-700 text-white rounded-lg transition-colors whitespace-nowrap"
              >
                ไปที่การสำรองข้อมูล
              </button>
            ) : undefined
          }
        />
      )}

      {/* Row 1: Primary Interactive KPI StatCards (Today / Week / Month / Year) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="สรุปยอดขายตามช่วงเวลา">
        <InteractiveStatCard
          label="ยอดขายวันนี้"
          value={`฿${formatSatang(quickPeriodMetrics.today.metrics.grossSalesSatang)}`}
          subtext={`ปกติ ${quickPeriodMetrics.today.metrics.activeIssuedCount} ฉบับ`}
          icon={Calendar}
          tone="blue"
          variant="solid"
          clickHint="ดูบิลวันนี้"
          onClick={() =>
            openDrilldown(
              'รายการเอกสารวันนี้',
              `วันที่ ${formatBuddhistDate(referenceToday)}`,
              quickPeriodMetrics.today.docs,
              'MiniTax_Today'
            )
          }
        />
        <InteractiveStatCard
          label="ยอดขายสัปดาห์นี้"
          value={`฿${formatSatang(quickPeriodMetrics.week.metrics.grossSalesSatang)}`}
          subtext={`ปกติ ${quickPeriodMetrics.week.metrics.activeIssuedCount} ฉบับ`}
          icon={TrendingUp}
          tone="cyan"
          variant="solid"
          clickHint="ดูบิลสัปดาห์นี้"
          onClick={() =>
            openDrilldown(
              'รายการเอกสารสัปดาห์นี้',
              'เอกสารทั้งหมดในสัปดาห์ปัจจุบัน',
              quickPeriodMetrics.week.docs,
              'MiniTax_ThisWeek'
            )
          }
        />
        <InteractiveStatCard
          label="ยอดขายเดือนนี้"
          value={`฿${formatSatang(quickPeriodMetrics.month.metrics.grossSalesSatang)}`}
          subtext={`ปกติ ${quickPeriodMetrics.month.metrics.activeIssuedCount} ฉบับ`}
          icon={Banknote}
          tone="emerald"
          variant="solid"
          clickHint="ดูบิลเดือนนี้"
          onClick={() =>
            openDrilldown(
              'รายการเอกสารเดือนนี้',
              'เอกสารทั้งหมดในเดือนปัจจุบัน',
              quickPeriodMetrics.month.docs,
              'MiniTax_ThisMonth'
            )
          }
        />
        <InteractiveStatCard
          label="ยอดขายปีนี้"
          value={`฿${formatSatang(quickPeriodMetrics.year.metrics.grossSalesSatang)}`}
          subtext={`ปกติ ${quickPeriodMetrics.year.metrics.activeIssuedCount} ฉบับ`}
          icon={Wallet}
          tone="purple"
          variant="solid"
          clickHint="ดูบิลปีนี้"
          onClick={() =>
            openDrilldown(
              'รายการเอกสารปีนี้',
              'เอกสารทั้งหมดในปีปัจจุบัน',
              quickPeriodMetrics.year.docs,
              'MiniTax_ThisYear'
            )
          }
        />
      </section>

      {/* Row 2: Selected Period Tax & Lifecycle Counts (all clickable) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3" aria-label="ตัวเลขสำคัญและสถานะเอกสาร">
        <InteractiveStatCard
          compact
          variant="surface"
          tone="cyan"
          icon={Wallet}
          label={`ก่อน VAT (${periodRange.label})`}
          value={`฿${formatSatang(metrics.salesExclVatSatang)}`}
          subtext="คลิกดูรายการ"
          onClick={() =>
            openDrilldown(
              `มูลค่าก่อนภาษี (${periodRange.label})`,
              'เอกสารที่มีสถานะปกติในรอบเวลาที่เลือก',
              periodDocuments.filter((d) => d.status === 'ISSUED'),
              'MiniTax_BeforeVat'
            )
          }
        />
        <InteractiveStatCard
          compact
          variant="surface"
          tone="purple"
          icon={ReceiptText}
          label={`ภาษีขาย (${periodRange.label})`}
          value={`฿${formatSatang(metrics.outputVatSatang)}`}
          subtext="เฉพาะมี VAT"
          onClick={() =>
            openDrilldown(
              `รายการภาษีขาย (${periodRange.label})`,
              'เอกสารที่รับรู้ภาษีขาย (Output VAT)',
              periodDocuments.filter((d) => d.recognizesOutputVat),
              'MiniTax_OutputVat'
            )
          }
        />
        <InteractiveStatCard
          compact
          variant="surface"
          tone="emerald"
          icon={CheckCircle2}
          label="เอกสารปกติทั้งหมด"
          value={lifecycleCounts.issuedActiveCount.toLocaleString('th-TH')}
          subtext="ฉบับ"
          onClick={() =>
            openDrilldown(
              'เอกสารสถานะปกติทั้งหมด',
              'รวมรายการปกติทั้งหมดในฐานข้อมูล',
              documents.filter((d) => d.status === 'ISSUED'),
              'MiniTax_IssuedDocs'
            )
          }
        />
        <InteractiveStatCard
          compact
          variant="surface"
          tone="red"
          icon={XCircle}
          label="เอกสารยกเลิก"
          value={lifecycleCounts.cancelledCount.toLocaleString('th-TH')}
          subtext="ฉบับ"
          onClick={() =>
            openDrilldown(
              'เอกสารที่ยกเลิกแล้ว',
              'คงไว้เพื่อความถูกต้องทางภาษีและการตรวจสอบ',
              documents.filter((d) => d.status === 'CANCELLED'),
              'MiniTax_CancelledDocs'
            )
          }
        />
        <InteractiveStatCard
          compact
          variant="surface"
          tone="orange"
          icon={EyeOff}
          label="เอกสารที่ซ่อน"
          value={lifecycleCounts.hiddenDeletedCount.toLocaleString('th-TH')}
          subtext={`ร่าง ${lifecycleCounts.draftCount} ฉบับ`}
          onClick={() =>
            openDrilldown(
              'เอกสารที่ถูกซ่อน (Soft Deleted)',
              'สามารถกู้คืนได้จากเมนูประวัติเอกสาร',
              documents.filter((d) => Boolean(d.isDeleted)),
              'MiniTax_HiddenDocs'
            )
          }
        />
        <InteractiveStatCard
          compact
          variant="surface"
          tone="blue"
          icon={Users}
          label="ลูกค้าทั้งหมด"
          value={customers.length.toLocaleString('th-TH')}
          subtext="คลิกดูรายชื่อ"
          onClick={() => setShowCustomersModal(true)}
        />
      </section>

      {/* Main Analytics Grid: Interactive Sales Bar Chart + Donut Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <InteractiveChart
          className="lg:col-span-8"
          icon={TrendingUp}
          iconClassName="text-[#2563EB]"
          title={`กราฟยอดขายและภาษีขาย (${periodRange.label})`}
          subtitle="คลิกแท่งกราฟเพื่อเปิดดูรายการเอกสารของวัน/เดือนนั้น"
          action={
            <button
              type="button"
              onClick={onNavigateToReports}
              className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
            >
              ดูรายงานฉบับเต็ม &rarr;
            </button>
          }
          footer={
            salesTrendData.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" /> ยอดขายรวม
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#7C3AED]" /> ภาษีขาย
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {salesTrendData
                    .filter((b) => b.docs.length > 0)
                    .slice(-6)
                    .map((b) => (
                      <button
                        key={b.bucketKey}
                        type="button"
                        onClick={() =>
                          openDrilldown(
                            `รายการเอกสารช่วง ${b.label}`,
                            `พบ ${b.docs.length} ฉบับ`,
                            b.docs,
                            `MiniTax_${b.bucketKey}`
                          )
                        }
                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 hover:text-[#2563EB] text-[10px] font-semibold transition-colors"
                      >
                        {b.label} ({b.docs.length})
                      </button>
                    ))}
                </div>
              </div>
            ) : undefined
          }
        >
          {salesTrendData.every((b) => b.docs.length === 0) ? (
            <div className="min-h-[240px] flex items-center justify-center">
              <EmptyState
                icon={BarChart3}
                title="ยังไม่มีข้อมูลยอดขายในช่วงเวลานี้"
                description="เมื่อออกใบกำกับภาษีหรือใบเสร็จรับเงินจริง กราฟยอดขายจะแสดงข้อมูลอัตโนมัติ"
                action={
                  <button
                    type="button"
                    onClick={onNavigateToIssueDoc}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#2563EB] hover:bg-blue-700 rounded-xl"
                  >
                    ออกบิลแรก
                  </button>
                }
              />
            </div>
          ) : (
            <div className="h-[260px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v))}
                  />
                  <Tooltip
                    formatter={(value: unknown, name: unknown) => [
                      `฿${Number(value || 0).toLocaleString('th-TH', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`,
                      name === 'salesBaht' ? 'ยอดขายรวม' : 'ภาษีขาย',
                    ]}
                    contentStyle={{
                      borderRadius: 12,
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 8px 20px rgba(15,23,42,0.08)',
                      fontSize: 12,
                    }}
                  />
                  <Bar
                    dataKey="salesBaht"
                    fill="#2563EB"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={38}
                    isAnimationActive={false}
                    className="cursor-pointer"
                    onClick={(data) => {
                      const payload = (data as { payload?: { label: string; bucketKey: string; docs: FinancialDocument[] } })?.payload;
                      if (payload && payload.docs.length > 0) {
                        openDrilldown(
                          `รายการยอดขายช่วง ${payload.label}`,
                          `พบเอกสาร ${payload.docs.length} ฉบับ`,
                          payload.docs,
                          `MiniTax_Sales_${payload.bucketKey}`
                        );
                      }
                    }}
                  />
                  <Bar
                    dataKey="vatBaht"
                    fill="#7C3AED"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                    isAnimationActive={false}
                    className="cursor-pointer"
                    onClick={(data) => {
                      const payload = (data as { payload?: { label: string; bucketKey: string; docs: FinancialDocument[] } })?.payload;
                      if (payload && payload.docs.length > 0) {
                        openDrilldown(
                          `รายการภาษีขายช่วง ${payload.label}`,
                          `เอกสารที่มีการคิด VAT ในช่วง ${payload.label}`,
                          payload.docs.filter((d) => d.recognizesOutputVat),
                          `MiniTax_Vat_${payload.bucketKey}`
                        );
                      }
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </InteractiveChart>

        <InteractiveChart
          className="lg:col-span-4"
          icon={PieChartIcon}
          iconClassName="text-[#0891B2]"
          title="สัดส่วนตามประเภทเอกสาร"
          subtitle="คลิกกราฟหรือรายการด้านล่างเพื่อเจาะลึก"
        >
          {salesByTypeData.length === 0 ? (
            <div className="min-h-[240px] flex items-center justify-center">
              <EmptyState
                icon={PieChartIcon}
                title="ยังไม่มีสัดส่วนยอดขาย"
                description="ข้อมูลจะแสดงตามประเภทเอกสารที่ออกจริง"
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-3">
              <div className="h-[180px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={salesByTypeData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={3}
                      isAnimationActive={false}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        const row = entry as { name?: string; docType?: string; docs?: FinancialDocument[] };
                        if (row?.docs && row.docs.length > 0) {
                          openDrilldown(
                            `เอกสารประเภท: ${row.name || row.docType}`,
                            `ช่วงเวลา: ${periodRange.label}`,
                            row.docs,
                            `MiniTax_Type_${row.docType || 'doc'}`
                          );
                        }
                      }}
                    >
                      {salesByTypeData.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: unknown) =>
                        `฿${Number(val || 0).toLocaleString('th-TH', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`
                      }
                      contentStyle={{
                        borderRadius: 10,
                        border: '1px solid #E2E8F0',
                        fontSize: 12,
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5">
                {salesByTypeData.map((entry, idx) => (
                  <button
                    key={entry.name}
                    type="button"
                    onClick={() =>
                      openDrilldown(
                        `เอกสารประเภท: ${entry.name}`,
                        `ช่วงเวลา: ${periodRange.label}`,
                        entry.docs,
                        `MiniTax_Type_${entry.docType}`
                      )
                    }
                    className="w-full flex items-center justify-between gap-2 text-xs px-2 py-1 rounded-lg hover:bg-blue-50/70 transition-colors"
                  >
                    <span className="flex items-center gap-2 min-w-0 text-[#334155]">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      <span className="truncate font-medium">
                        {entry.name} ({entry.docs.length})
                      </span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#0F172A] shrink-0">
                      ฿{entry.value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </InteractiveChart>
      </section>

      {/* Secondary Row: Tax Summary + Top Products + Top Brands + Quick Shortcuts */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 items-stretch">
        {/* VAT Summary */}
        <div className="xl:col-span-3 mt-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#7C3AED]" />
              <h2 className="text-sm font-bold text-[#0F172A]">สรุปภาษีมูลค่าเพิ่ม</h2>
            </div>
            <span className="text-[11px] font-semibold text-[#64748B]">{periodRange.label}</span>
          </div>

          <div className="divide-y divide-[#E2E8F0] text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#64748B]">ภาษีขาย (Output VAT)</span>
              <span className="font-mono font-bold tabular-nums text-[#7C3AED]">
                ฿{formatSatang(metrics.outputVatSatang)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-[#64748B]">ภาษีซื้อขอคืนได้ (Input VAT)</span>
              <span className="font-mono font-bold tabular-nums text-[#059669]">
                ฿{formatSatang(periodInputVatSatang)}
              </span>
            </div>
            <div className="pt-3 flex items-center justify-between">
              <span className="font-bold text-[#0F172A]">
                {netVatSatang >= 0 ? 'ภาษีสุทธิที่ต้องชำระ' : 'เครดิตภาษียกไป'}
              </span>
              <span
                className={`font-mono font-bold text-base tabular-nums ${
                  netVatSatang >= 0 ? 'text-[#2563EB]' : 'text-[#059669]'
                }`}
              >
                ฿{formatSatang(Math.abs(netVatSatang))}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateToReports}
            className="w-full py-2 px-3 rounded-xl bg-violet-50 hover:bg-violet-100 text-[#7C3AED] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>เปิดรายงานภาษีขาย / ภาษีซื้อ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() =>
              openDrilldown(
                `เอกสารทั้งหมดในรอบ (${periodRange.label})`,
                'รวมฉบับร่างและเอกสารทุกสถานะในช่วงเวลาที่เลือก',
                periodAllWithDrafts,
                'MiniTax_PeriodAll'
              )
            }
            className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200/70 text-[#334155] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <FileEdit className="w-3.5 h-3.5" />
            <span>ดูทุกเอกสารในช่วง ({periodAllWithDrafts.length})</span>
          </button>
        </div>

        {/* Top Selling Products (clickable) */}
        <div className="xl:col-span-3 mt-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#059669]" />
              <h2 className="text-sm font-bold text-[#0F172A]">สินค้าขายดี ({periodRange.label})</h2>
            </div>
          </div>

          {topProducts.length === 0 ? (
            <EmptyState
              icon={Smartphone}
              title="ยังไม่มีรายการสินค้า"
              description="แสดงสูงสุด 5 อันดับจากเอกสารที่ออกจริง"
            />
          ) : (
            <div className="space-y-1.5">
              {topProducts.map((item, idx) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    const matched = filterDocumentsSmart(periodDocuments, {
                      productDescription: item.name,
                      statuses: ['ISSUED'],
                    });
                    openDrilldown(
                      `ยอดขายสินค้า: ${item.name}`,
                      `ช่วงเวลา: ${periodRange.label} · ${item.qty} ชิ้น · ${item.docCount} บิล`,
                      matched,
                      'MiniTax_Product'
                    );
                  }}
                  className="w-full text-left flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-emerald-50/70 border border-transparent hover:border-emerald-200 transition-all"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-emerald-50 text-[#059669] text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#64748B] tabular-nums">
                        {item.qty} ชิ้น · {item.docCount} บิล
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-mono font-bold tabular-nums text-[#0F172A] whitespace-nowrap shrink-0">
                    ฿{formatSatang(item.totalSatang)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Top Selling Brands (clickable) */}
        <div className="xl:col-span-3 mt-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#0891B2]" />
              <h2 className="text-sm font-bold text-[#0F172A]">แบรนด์ขายดี ({periodRange.label})</h2>
            </div>
          </div>

          {topBrands.length === 0 ? (
            <EmptyState
              icon={Tag}
              title="ยังไม่มีข้อมูลแบรนด์"
              description="จัดกลุ่มจากแบรนด์สินค้าและรุ่นมือถือจริง"
            />
          ) : (
            <div className="space-y-1.5">
              {topBrands.map((entry, idx) => (
                <button
                  key={entry.brand}
                  type="button"
                  onClick={() => {
                    const matched = filterDocumentsSmart(periodDocuments, {
                      brand: entry.brand === 'ไม่ระบุแบรนด์' ? undefined : entry.brand,
                      statuses: ['ISSUED'],
                    }).filter((doc) =>
                      entry.brand === 'ไม่ระบุแบรนด์'
                        ? true
                        : doc.items.some((it) =>
                            `${it.description} ${(it.devices || []).map((d) => d.brand || '').join(' ')}`
                              .toLowerCase()
                              .includes(entry.brand.toLowerCase()) ||
                            entry.brand.toLowerCase() === 'apple' && it.description.toLowerCase().includes('iphone')
                          )
                    );
                    openDrilldown(
                      `ยอดขายแบรนด์: ${entry.brand}`,
                      `ช่วงเวลา: ${periodRange.label} · ${entry.qty} ชิ้น · ${entry.docCount} บิล`,
                      matched,
                      `MiniTax_Brand_${entry.brand}`
                    );
                  }}
                  className="w-full text-left flex items-center justify-between gap-2.5 p-2 rounded-xl hover:bg-cyan-50/70 border border-transparent hover:border-cyan-200 transition-all"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-cyan-50 text-[#0891B2] text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0F172A] truncate">
                        {entry.brand}
                      </div>
                      <div className="text-[11px] text-[#64748B] tabular-nums">
                        {entry.qty} ชิ้น · {entry.docCount} บิล
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-mono font-bold tabular-nums text-[#0F172A] whitespace-nowrap shrink-0">
                    ฿{formatSatang(entry.totalSatang)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Quick Shortcuts */}
        <div className="xl:col-span-3 mt-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0F172A]">เมนูทางลัด</h2>
          <div className="grid grid-cols-1 gap-2">
            <StatusCard
              title="ออกใบกำกับภาษี / ใบเสร็จ"
              description="สร้างบิลขายพร้อมข้อมูลเครื่องและ IMEI"
              icon={Plus}
              tone="emerald"
              onClick={onNavigateToIssueDoc}
            />
            <StatusCard
              title="ประวัติเอกสารทั้งหมด"
              description="ค้นหา แก้ไข พิมพ์ซ้ำ ยกเลิก หรือกู้คืน"
              icon={History}
              tone="blue"
              onClick={onNavigateToHistory}
            />
            <StatusCard
              title="รายงานและส่งออกภาษี"
              description="Excel, PDF และสรุปภาษีขาย–ซื้อ"
              icon={BarChart3}
              tone="purple"
              onClick={onNavigateToReports}
            />
            <StatusCard
              title="ตั้งค่าและสำรองข้อมูล"
              description="ข้อมูลร้านค้า ลูกค้า แบรนด์ และการพิมพ์"
              icon={Settings}
              tone="cyan"
              onClick={onNavigateToBackupSettings}
            />
          </div>
        </div>
      </section>

      {/* Latest Five Documents */}
      <DataTable>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#2563EB]" />
            <h2 className="text-sm font-bold text-[#0F172A]">เอกสารล่าสุด 5 รายการ</h2>
          </div>

          <button
            type="button"
            onClick={onNavigateToHistory}
            className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap"
          >
            ดูประวัติทั้งหมด &rarr;
          </button>
        </div>

        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
              <th className="py-3 px-5">เลขที่เอกสาร</th>
              <th className="py-3 px-4">ลูกค้า / รายการสินค้า</th>
              <th className="py-3 px-4">วันที่</th>
              <th className="py-3 px-4 text-right">ยอดรวม</th>
              <th className="py-3 px-5 text-right">สถานะ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {latestFiveDocuments.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <EmptyState
                    icon={FileText}
                    title="ยังไม่มีรายการเอกสารในระบบ"
                    description="กดปุ่ม &ldquo;ออกเอกสารใหม่&rdquo; เพื่อเริ่มออกใบกำกับภาษีหรือใบเสร็จรับเงินใบแรก"
                  />
                </td>
              </tr>
            ) : (
              latestFiveDocuments.map((doc) => {
                const firstItemDesc = doc.items[0]?.description || '';
                const extraItemsCount = Math.max(0, doc.items.length - 1);
                const productSummary =
                  extraItemsCount > 0
                    ? `${firstItemDesc} (+${extraItemsCount} รายการ)`
                    : firstItemDesc;

                return (
                  <tr
                    key={doc.id}
                    onClick={() => onSelectDocumentForPreview(doc)}
                    className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-5 font-mono font-bold text-[#2563EB] whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDocumentForPreview(doc);
                        }}
                        className="hover:underline text-left font-mono font-bold"
                      >
                        {doc.documentNumber}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#0F172A] truncate max-w-xs">
                        {doc.buyerSnapshot.name}
                      </div>
                      {productSummary && (
                        <div className="text-xs text-[#64748B] truncate max-w-xs">
                          {productSummary}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                      {formatThaiDateCompact(doc.issueDate)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-[#0F172A] whitespace-nowrap">
                      ฿{formatSatang(doc.grandTotalSatang)}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {doc.isDeleted ? (
                        <StatusBadge label="ซ่อนอยู่" tone="orange" />
                      ) : doc.status === 'ISSUED' ? (
                        <StatusBadge label="ปกติ" tone="emerald" />
                      ) : doc.status === 'CANCELLED' ? (
                        <StatusBadge label="ยกเลิกแล้ว" tone="red" />
                      ) : doc.status === 'REPLACED' ? (
                        <StatusBadge label="ออกใบเต็มแทนแล้ว" tone="purple" />
                      ) : (
                        <StatusBadge label="ฉบับร่าง" tone="amber" />
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </DataTable>

      {/* Centered Drill-Down Modal for Documents */}
      <DocumentDrilldownModal
        open={drilldown !== null}
        title={drilldown?.title || ''}
        subtitle={drilldown?.subtitle}
        documents={drilldown?.documents || []}
        settings={settings}
        exportFilePrefix={drilldown?.exportFilePrefix}
        onClose={() => setDrilldown(null)}
        onViewDocument={(doc) => onSelectDocumentForPreview(doc)}
      />

      {/* Centered Drill-Down Modal for Customers */}
      <CustomerDrilldownModal
        open={showCustomersModal}
        customers={customers}
        documents={documents}
        onClose={() => setShowCustomersModal(false)}
        onSelectCustomerDocs={(customerName) => {
          setShowCustomersModal(false);
          const customerDocs = filterDocumentsSmart(documents, { customerName });
          openDrilldown(
            `ประวัติเอกสารลูกค้า: ${customerName}`,
            `พบ ${customerDocs.length} รายการ`,
            customerDocs,
            `MiniTax_Customer_${customerName}`
          );
        }}
      />
    </div>
  );
};
