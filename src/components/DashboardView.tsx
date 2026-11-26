import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  FilePlus2,
  TrendingUp,
  Receipt,
  Users,
  Calculator,
  Calendar,
  ArrowUpRight,
} from 'lucide-react';
import {
  Customer,
  FinancialDocument,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatSatang,
  satangToBaht,
  toBuddhistYear,
} from '../utils/finance';

export type DashboardDateFilter =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'LAST_WEEK'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'HALF_YEAR'
  | 'THIS_YEAR'
  | 'LAST_YEAR'
  | 'ALL_YEARS'
  | 'CUSTOM';

const DATE_FILTER_OPTIONS: Array<{ id: DashboardDateFilter; label: string }> = [
  { id: 'TODAY', label: 'วันนี้' },
  { id: 'YESTERDAY', label: 'เมื่อวาน' },
  { id: 'THIS_WEEK', label: 'สัปดาห์นี้' },
  { id: 'LAST_WEEK', label: 'สัปดาห์ที่แล้ว' },
  { id: 'THIS_MONTH', label: 'เดือนนี้' },
  { id: 'LAST_MONTH', label: 'เดือนที่แล้ว' },
  { id: 'THIS_QUARTER', label: 'ไตรมาสนี้' },
  { id: 'HALF_YEAR', label: 'ครึ่งปี' },
  { id: 'THIS_YEAR', label: 'ปีนี้' },
  { id: 'LAST_YEAR', label: 'ปีที่แล้ว' },
  { id: 'ALL_YEARS', label: 'ทุกปี' },
  { id: 'CUSTOM', label: 'กำหนดช่วงวันที่เอง' },
];

interface DashboardViewProps {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  customers: Customer[];
  onNavigateToIssueDoc: () => void;
  onSelectDocumentForPreview: (doc: FinancialDocument) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  documents,
  purchaseVatRecords,
  customers,
  onNavigateToIssueDoc,
  onSelectDocumentForPreview,
}) => {
  const [dateFilter, setDateFilter] = useState<DashboardDateFilter>('ALL_YEARS');
  const [customStart, setCustomStart] = useState('2026-01-01');
  const [customEnd, setCustomEnd] = useState('2026-12-31');

  // Reference current date (2026-11-26 in container metadata or latest doc date)
  const referenceToday = '2026-11-26';

  const { startDate, endDate, prevStartDate, prevEndDate } = useMemo(() => {
    switch (dateFilter) {
      case 'TODAY':
        return {
          startDate: referenceToday,
          endDate: referenceToday,
          prevStartDate: '2026-11-25',
          prevEndDate: '2026-11-25',
        };
      case 'YESTERDAY':
        return {
          startDate: '2026-11-25',
          endDate: '2026-11-25',
          prevStartDate: '2026-11-24',
          prevEndDate: '2026-11-24',
        };
      case 'THIS_WEEK':
        return {
          startDate: '2026-11-22',
          endDate: '2026-11-28',
          prevStartDate: '2026-11-15',
          prevEndDate: '2026-11-21',
        };
      case 'LAST_WEEK':
        return {
          startDate: '2026-11-15',
          endDate: '2026-11-21',
          prevStartDate: '2026-11-08',
          prevEndDate: '2026-11-14',
        };
      case 'THIS_MONTH':
        return {
          startDate: '2026-11-01',
          endDate: '2026-11-30',
          prevStartDate: '2026-10-01',
          prevEndDate: '2026-10-31',
        };
      case 'LAST_MONTH':
        return {
          startDate: '2026-10-01',
          endDate: '2026-10-31',
          prevStartDate: '2026-09-01',
          prevEndDate: '2026-09-30',
        };
      case 'THIS_QUARTER':
        return {
          startDate: '2026-10-01',
          endDate: '2026-12-31',
          prevStartDate: '2026-07-01',
          prevEndDate: '2026-09-30',
        };
      case 'HALF_YEAR':
        return {
          startDate: '2026-07-01',
          endDate: '2026-12-31',
          prevStartDate: '2026-01-01',
          prevEndDate: '2026-06-30',
        };
      case 'THIS_YEAR':
        return {
          startDate: '2026-01-01',
          endDate: '2026-12-31',
          prevStartDate: '2025-01-01',
          prevEndDate: '2025-12-31',
        };
      case 'LAST_YEAR':
        return {
          startDate: '2025-01-01',
          endDate: '2025-12-31',
          prevStartDate: '2024-01-01',
          prevEndDate: '2024-12-31',
        };
      case 'CUSTOM':
        return {
          startDate: customStart,
          endDate: customEnd,
          prevStartDate: '2025-01-01',
          prevEndDate: '2025-12-31',
        };
      case 'ALL_YEARS':
      default:
        return {
          startDate: '1900-01-01',
          endDate: '2999-12-31',
          prevStartDate: '2025-01-01',
          prevEndDate: '2025-12-31',
        };
    }
  }, [dateFilter, customStart, customEnd]);

  const filteredDocs = useMemo(
    () =>
      documents.filter(
        (d) => d.issueDate >= startDate && d.issueDate <= endDate
      ),
    [documents, startDate, endDate]
  );

  const prevPeriodDocs = useMemo(
    () =>
      documents.filter(
        (d) => d.issueDate >= prevStartDate && d.issueDate <= prevEndDate
      ),
    [documents, prevStartDate, prevEndDate]
  );

  const filteredPurchaseVat = useMemo(
    () =>
      purchaseVatRecords.filter(
        (p) => p.invoiceDate >= startDate && p.invoiceDate <= endDate
      ),
    [purchaseVatRecords, startDate, endDate]
  );

  const metrics = useMemo(() => aggregateSalesAndVatMetrics(filteredDocs), [filteredDocs]);
  const prevMetrics = useMemo(() => aggregateSalesAndVatMetrics(prevPeriodDocs), [prevPeriodDocs]);

  const totalPurchaseVatSatang = useMemo(
    () => filteredPurchaseVat.reduce((acc, r) => acc + r.vatAmountSatang, 0),
    [filteredPurchaseVat]
  );
  const deductiblePurchaseVatSatang = useMemo(
    () => filteredPurchaseVat.reduce((acc, r) => acc + r.deductibleVatSatang, 0),
    [filteredPurchaseVat]
  );

  const estimatedNetVatSatang = metrics.outputVatSatang - deductiblePurchaseVatSatang;

  // Automatically detect all available Buddhist Era years from recorded documents & purchase VAT
  const multiYearChartData = useMemo(() => {
    const yearSet = new Set<number>();
    documents.forEach((d) => {
      if (d.status !== 'DRAFT') {
        const y = Number(d.issueDate.slice(0, 4));
        if (Number.isFinite(y)) yearSet.add(y);
      }
    });
    purchaseVatRecords.forEach((p) => {
      const y = Number(p.invoiceDate.slice(0, 4));
      if (Number.isFinite(y)) yearSet.add(y);
    });

    const sortedYears = Array.from(yearSet).sort();
    return sortedYears.map((gregYear) => {
      const yearDocs = documents.filter((d) => d.issueDate.startsWith(String(gregYear)));
      const yearPvat = purchaseVatRecords.filter((p) =>
        p.invoiceDate.startsWith(String(gregYear))
      );
      const m = aggregateSalesAndVatMetrics(yearDocs);
      const deductibleVat = yearPvat.reduce((s, r) => s + r.deductibleVatSatang, 0);
      return {
        yearLabel: `พ.ศ. ${toBuddhistYear(gregYear)}`,
        ยอดขายรวมVAT: satangToBaht(m.grossSalesSatang),
        ยอดขายก่อนVAT: satangToBaht(m.salesExclVatSatang),
        ภาษีขาย: satangToBaht(m.outputVatSatang),
        ภาษีซื้อขอคืนได้: satangToBaht(deductibleVat),
      };
    });
  }, [documents, purchaseVatRecords]);

  // Sales by Mobile Shop Category
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filteredDocs.forEach((doc) => {
      if (doc.status !== 'ISSUED' || !doc.countsAsPrimarySale) return;
      doc.items.forEach((it) => {
        map.set(it.category, (map.get(it.category) || 0) + it.lineGrandTotalSatang);
      });
    });
    return Array.from(map.entries())
      .map(([category, amountSatang]) => ({ category, amountSatang }))
      .sort((a, b) => b.amountSatang - a.amountSatang);
  }, [filteredDocs]);

  // Payment method breakdown
  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    filteredDocs.forEach((doc) => {
      if (doc.status !== 'ISSUED' || !doc.countsAsPrimarySale) return;
      map.set(doc.paymentMethod, (map.get(doc.paymentMethod) || 0) + doc.grandTotalSatang);
    });
    return Array.from(map.entries())
      .map(([method, amountSatang]) => ({ method, amountSatang }))
      .sort((a, b) => b.amountSatang - a.amountSatang);
  }, [filteredDocs]);

  // Top customers
  const topCustomers = useMemo(() => {
    const map = new Map<string, { name: string; totalSatang: number; count: number }>();
    filteredDocs.forEach((doc) => {
      if (doc.status !== 'ISSUED' || !doc.countsAsPrimarySale) return;
      const key = doc.buyerSnapshot.taxId || doc.buyerSnapshot.name;
      const cur = map.get(key) || { name: doc.buyerSnapshot.name, totalSatang: 0, count: 0 };
      cur.totalSatang += doc.grandTotalSatang;
      cur.count += 1;
      map.set(key, cur);
    });
    return Array.from(map.values())
      .sort((a, b) => b.totalSatang - a.totalSatang)
      .slice(0, 5);
  }, [filteredDocs]);

  const growthPercent =
    prevMetrics.grossSalesSatang > 0
      ? (
          ((metrics.grossSalesSatang - prevMetrics.grossSalesSatang) /
            prevMetrics.grossSalesSatang) *
          100
        ).toFixed(1)
      : null;

  return (
    <div className="space-y-6">
      {/* Page Header & Quick Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            ภาพรวมและสถิติธุรกิจร้านโทรศัพท์มือถือ
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            สรุปยอดขาย ภาษีขาย ภาษีซื้อ และเปรียบเทียบข้อมูลหลายปีจากฐานข้อมูล SQLite ในเครื่อง (ไม่นับซ้ำใบกำกับภาษีและใบเสร็จของรายการขายเดียวกัน)
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateToIssueDoc}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          ออกใบกำกับภาษี / ใบเสร็จรับเงินใหม่
        </button>
      </div>

      {/* 12 Date Filter Buttons */}
      <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 mr-2">
            <Calendar className="w-3.5 h-3.5" />
            ช่วงเวลา:
          </span>
          {DATE_FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDateFilter(opt.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                dateFilter === opt.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {dateFilter === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <label className="flex items-center gap-2">
              <span>ตั้งแต่วันที่:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </label>
            <label className="flex items-center gap-2">
              <span>ถึงวันที่:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </label>
          </div>
        )}
      </div>

      {/* 11 KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>ยอดขายรวมภาษี (Gross Sales)</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            ฿{formatSatang(metrics.grossSalesSatang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {growthPercent !== null
              ? `เทียบงวดก่อนหน้า: ${Number(growthPercent) >= 0 ? '+' : ''}${growthPercent}%`
              : `ธุรกรรมขายหลัก ${metrics.primarySalesCount} รายการ`}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>ยอดขายไม่รวม VAT (Tax Base)</span>
            <Receipt className="w-4 h-4 text-slate-500" />
          </div>
          <p className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            ฿{formatSatang(metrics.salesExclVatSatang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            ค่าเฉลี่ยต่อบิล: ฿{formatSatang(metrics.averageTransactionSatang)}
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>ภาษีขายสุทธิ (Output VAT)</span>
            <Calculator className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            ฿{formatSatang(metrics.outputVatSatang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            หักใบลดหนี้ {metrics.creditNoteCount} ใบ · เพิ่มหนี้ {metrics.debitNoteCount} ใบ
          </p>
        </div>

        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>ประมาณการภาษีมูลค่าเพิ่มสุทธิ</span>
            <Users className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            ฿{formatSatang(estimatedNetVatSatang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            ภาษีซื้อทั้งหมด ฿{formatSatang(totalPurchaseVatSatang)} · ขอคืนได้ ฿
            {formatSatang(deductiblePurchaseVatSatang)}
          </p>
        </div>
      </div>

      {/* Secondary KPI Summary Bar (covering all remaining required KPI metrics) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
        <div>
          <span className="text-slate-500 block">ภาษีซื้อทั้งหมด</span>
          <span className="font-mono font-bold text-sm tabular-nums">
            ฿{formatSatang(totalPurchaseVatSatang)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">ภาษีซื้อขอคืนได้</span>
          <span className="font-mono font-bold text-sm text-emerald-600 tabular-nums">
            ฿{formatSatang(deductiblePurchaseVatSatang)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">ยอดรับชำระเงินจริง</span>
          <span className="font-mono font-bold text-sm text-emerald-700 dark:text-emerald-400 tabular-nums">
            ฿{formatSatang(metrics.paymentsReceivedSatang)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">ยอดค้างชำระ (ขายเชื่อ)</span>
          <span className="font-mono font-bold text-sm text-amber-600 tabular-nums">
            ฿{formatSatang(metrics.outstandingSatang)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">จำนวนเอกสารที่ออก</span>
          <span className="font-mono font-bold text-sm tabular-nums">
            {metrics.activeIssuedCount} ฉบับ (ยกเลิก {metrics.cancelledCount})
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">จำนวนลูกค้าในระบบ</span>
          <span className="font-mono font-bold text-sm tabular-nums">
            {customers.length} ราย
          </span>
        </div>
      </div>

      {/* Multi-Year Comparison & Sales by Category Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                เปรียบเทียบยอดขายและภาษีมูลค่าเพิ่มหลายปี (Multi-Year Comparison)
              </h2>
              <p className="text-xs text-slate-500">
                ตรวจพบปี พ.ศ. อัตโนมัติจากข้อมูลที่บันทึกในฐานข้อมูลเดียวกันโดยไม่ต้องล้างข้อมูลข้ามปี
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={multiYearChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.4} />
                <XAxis dataKey="yearLabel" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip
                  formatter={(value: unknown) => [
                    `฿${Number(value).toLocaleString('th-TH', { minimumFractionDigits: 2 })}`,
                    '',
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="ยอดขายรวมVAT" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ภาษีขาย" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ภาษีซื้อขอคืนได้" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              ยอดขายแยกตามหมวดหมู่ร้านโทรศัพท์มือถือ
            </h2>
            {categoryBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500">ไม่มีข้อมูลในช่วงเวลาที่เลือก</p>
            ) : (
              <div className="space-y-2.5">
                {categoryBreakdown.map((item) => {
                  const pct =
                    metrics.grossSalesSatang > 0
                      ? Math.round((item.amountSatang / metrics.grossSalesSatang) * 100)
                      : 0;
                  return (
                    <div key={item.category} className="text-xs">
                      <div className="flex justify-between mb-1">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {item.category}
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          ฿{formatSatang(item.amountSatang)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 mb-2">
              สัดส่วนช่องทางการชำระเงิน
            </h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {paymentBreakdown.map((p) => (
                <div
                  key={p.method}
                  className="flex items-center justify-between p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <span className="text-slate-600 dark:text-slate-400">{p.method}</span>
                  <span className="font-mono font-semibold tabular-nums">
                    ฿{formatSatang(p.amountSatang)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Documents & Top Customers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            เอกสารล่าสุดในช่วงเวลาที่เลือก
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">เลขที่เอกสาร</th>
                  <th className="py-2 px-3">ประเภท</th>
                  <th className="py-2 px-3">วันที่</th>
                  <th className="py-2 px-3">ลูกค้า</th>
                  <th className="py-2 px-3 text-right">ยอดรวม (บาท)</th>
                  <th className="py-2 pl-3 text-right">ดูเอกสาร</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredDocs.slice(0, 6).map((doc) => (
                  <tr
                    key={doc.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 pr-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                      {doc.documentNumber}
                    </td>
                    <td className="py-2.5 px-3">{doc.documentType}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {formatBuddhistDate(doc.issueDate)}
                    </td>
                    <td className="py-2.5 px-3 truncate max-w-[200px]">
                      {doc.buyerSnapshot.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                      {formatSatang(doc.grandTotalSatang)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectDocumentForPreview(doc)}
                        className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                      >
                        เปิดดู A4
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            ลูกค้าที่มียอดซื้อสูงสุด (Top Customers)
          </h2>
          <div className="space-y-3">
            {topCustomers.map((c, idx) => (
              <div
                key={c.name + idx}
                className="flex items-center justify-between text-xs pb-2.5 border-b border-slate-100 dark:border-slate-800 last:border-none"
              >
                <div className="pr-2">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[190px]">
                    {idx + 1}. {c.name}
                  </p>
                  <p className="text-slate-500">จำนวน {c.count} บิล</p>
                </div>
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  ฿{formatSatang(c.totalSatang)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
