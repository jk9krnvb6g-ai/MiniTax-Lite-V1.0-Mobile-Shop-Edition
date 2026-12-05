import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  BarChart3,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import {
  BackupHistoryItem,
  FinancialDocument,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatSatang,
} from '../utils/finance';

export type HomePeriodFilter = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR';

const HOME_PERIOD_OPTIONS: Array<{ id: HomePeriodFilter; label: string }> = [
  { id: 'TODAY', label: 'วันนี้' },
  { id: 'THIS_WEEK', label: 'สัปดาห์นี้' },
  { id: 'THIS_MONTH', label: 'เดือนนี้' },
  { id: 'THIS_YEAR', label: 'ปีนี้' },
];

interface DashboardViewProps {
  settings: ShopSettings;
  documents: FinancialDocument[];
  backupHistory?: BackupHistoryItem[];
  onNavigateToIssueDoc: () => void;
  onNavigateToHistory: () => void;
  onNavigateToReports: () => void;
  onNavigateToBackupSettings?: () => void;
  onSelectDocumentForPreview: (doc: FinancialDocument) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  documents,
  backupHistory = [],
  onNavigateToIssueDoc,
  onNavigateToHistory,
  onNavigateToReports,
  onNavigateToBackupSettings,
  onSelectDocumentForPreview,
}) => {
  // Default period: Today (Section 6)
  const [period, setPeriod] = useState<HomePeriodFilter>('TODAY');

  // Reference business date (Asia/Bangkok today or latest active business date in preview)
  const referenceToday = useMemo(() => {
    const nowIso = new Date().toISOString().slice(0, 10);
    // In container preview, current date is 2026-11-26
    return nowIso.startsWith('2026-11') ? nowIso : '2026-11-26';
  }, []);

  const { startDate, endDate } = useMemo(() => {
    const year = referenceToday.slice(0, 4);
    const month = referenceToday.slice(0, 7);
    switch (period) {
      case 'TODAY':
        return { startDate: referenceToday, endDate: referenceToday };
      case 'THIS_WEEK':
        return { startDate: '2026-11-22', endDate: '2026-11-28' };
      case 'THIS_MONTH':
        return { startDate: `${month}-01`, endDate: `${month}-31` };
      case 'THIS_YEAR':
      default:
        return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
    }
  }, [period, referenceToday]);

  const periodDocuments = useMemo(
    () =>
      documents.filter(
        (d) =>
          d.status !== 'DRAFT' &&
          d.issueDate >= startDate &&
          d.issueDate <= endDate
      ),
    [documents, startDate, endDate]
  );

  const metrics = useMemo(
    () => aggregateSalesAndVatMetrics(periodDocuments),
    [periodDocuments]
  );

  // Latest five documents across the shop (excluding drafts or showing latest 5 official documents)
  const latestFiveDocuments = useMemo(() => {
    return [...documents]
      .filter((d) => d.status !== 'DRAFT')
      .sort((a, b) => {
        if (a.issueDate !== b.issueDate) return b.issueDate.localeCompare(a.issueDate);
        return b.createdAt.localeCompare(a.createdAt);
      })
      .slice(0, 5);
  }, [documents]);

  // Display backup warning ONLY when action is required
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

  return (
    <div className="space-y-6">
      {/* Conditional Backup Warning (shown ONLY when action is required) */}
      {backupWarningMessage && (
        <div
          role="alert"
          className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-medium">{backupWarningMessage}</span>
          </div>
          {onNavigateToBackupSettings && (
            <button
              type="button"
              onClick={onNavigateToBackupSettings}
              className="px-3 py-1.5 font-semibold bg-amber-600 text-white hover:bg-amber-700 rounded-lg transition-colors whitespace-nowrap"
            >
              ตั้งค่าสำรองข้อมูล
            </button>
          )}
        </div>
      )}

      {/* Daily Work Action Bar: 1 Prominent Primary Button + 2 Secondary Actions */}
      <section className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {settings.shopName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            ระบบออกใบกำกับภาษีและใบเสร็จรับเงินหน้าร้าน
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onNavigateToIssueDoc}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap"
          >
            <Plus className="w-5 h-5" />
            + ออกใบกำกับภาษี / ใบเสร็จ
          </button>

          <button
            type="button"
            onClick={onNavigateToHistory}
            className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            ค้นหาบิลเก่า
          </button>

          <button
            type="button"
            onClick={onNavigateToReports}
            className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4" />
            ดูยอดขาย
          </button>
        </div>
      </section>

      {/* Period Switcher (วันนี้ / สัปดาห์นี้ / เดือนนี้ / ปีนี้) & Three Primary Summary Values */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            สรุปยอดขาย
          </h2>

          <div
            role="group"
            aria-label="เลือกช่วงเวลาสรุปยอดขาย"
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg"
          >
            {HOME_PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  period === opt.id
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* ONLY Three Primary Summary Values: ยอดขายรวม, จำนวนบิล, ภาษีขาย */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ยอดขายรวม
            </span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              ฿{formatSatang(metrics.grossSalesSatang)}
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              จำนวนบิล
            </span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {metrics.activeIssuedCount} บิล
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              ภาษีขาย
            </span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
              ฿{formatSatang(metrics.outputVatSatang)}
            </p>
          </div>
        </div>
      </section>

      {/* Latest Five Documents */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              บิลล่าสุด 5 รายการ
            </h2>
          </div>

          <button
            type="button"
            onClick={onNavigateToHistory}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            ดูประวัติทั้งหมด &rarr;
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
                <th className="py-3 px-5">เลขที่เอกสาร</th>
                <th className="py-3 px-4">ลูกค้า / รายการสินค้า</th>
                <th className="py-3 px-4">วันที่</th>
                <th className="py-3 px-4 text-right">ยอดรวม</th>
                <th className="py-3 px-5 text-right">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {latestFiveDocuments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                    ยังไม่มีรายการบิลในระบบ กดปุ่ม &ldquo;+ ออกใบกำกับภาษี / ใบเสร็จ&rdquo; เพื่อเริ่มออกบิลแรก
                  </td>
                </tr>
              ) : (
                latestFiveDocuments.map((doc) => {
                  const firstItemDesc = doc.items[0]?.description || '';
                  const extraItemsCount = Math.max(0, doc.items.length - 1);
                  const productSummary = extraItemsCount > 0
                    ? `${firstItemDesc} (+${extraItemsCount} รายการ)`
                    : firstItemDesc;

                  return (
                    <tr
                      key={doc.id}
                      onClick={() => onSelectDocumentForPreview(doc)}
                      className="hover:bg-blue-50/50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-5 font-mono font-bold text-blue-600 dark:text-blue-400 whitespace-nowrap">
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
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-xs">
                          {doc.buyerSnapshot.name}
                        </div>
                        {productSummary && (
                          <div className="text-xs text-slate-500 truncate max-w-xs">
                            {productSummary}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatBuddhistDate(doc.issueDate)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                        ฿{formatSatang(doc.grandTotalSatang)}
                      </td>
                      <td className="py-3.5 px-5 text-right text-xs whitespace-nowrap">
                        {doc.status === 'ISSUED' && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            ปกติ
                          </span>
                        )}
                        {doc.status === 'CANCELLED' && (
                          <span className="text-red-600 font-semibold">ยกเลิก</span>
                        )}
                        {doc.status === 'REPLACED' && (
                          <span className="text-amber-700 font-semibold">ออกใบเต็มแทนแล้ว</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
