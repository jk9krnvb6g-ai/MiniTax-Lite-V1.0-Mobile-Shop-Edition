import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Filter,
  Loader2,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { SemanticTone } from './DesignSystem';
import type { ActiveFilterChip } from '../../utils/analyticsFilter';

/* ---------- 1. InteractiveStatCard ---------- */
const SOLID_GRADIENT_MAP: Record<SemanticTone, string> = {
  blue: 'mt-stat-blue text-white',
  green: 'mt-stat-emerald text-white',
  emerald: 'mt-stat-emerald text-white',
  cyan: 'mt-stat-cyan text-white',
  purple: 'mt-stat-purple text-white',
  amber: 'mt-stat-amber text-white',
  red: 'mt-stat-red text-white',
  orange: 'mt-stat-orange text-white',
  slate: 'bg-slate-800 text-white',
};

const ICON_SURFACE_MAP: Record<SemanticTone, string> = {
  blue: 'bg-[#2563EB] text-white shadow-sm shadow-blue-600/25',
  green: 'bg-[#059669] text-white shadow-sm shadow-emerald-600/25',
  emerald: 'bg-[#059669] text-white shadow-sm shadow-emerald-600/25',
  cyan: 'bg-[#0891B2] text-white shadow-sm shadow-cyan-600/25',
  purple: 'bg-[#7C3AED] text-white shadow-sm shadow-violet-600/25',
  amber: 'bg-[#D97706] text-white shadow-sm shadow-amber-600/25',
  red: 'bg-[#DC2626] text-white shadow-sm shadow-red-600/25',
  orange: 'bg-[#EA580C] text-white shadow-sm shadow-orange-600/25',
  slate: 'bg-slate-600 text-white shadow-sm shadow-slate-600/20',
};

export interface InteractiveStatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: SemanticTone;
  variant?: 'solid' | 'surface';
  onClick?: () => void;
  tooltip?: string;
  clickHint?: string;
  loading?: boolean;
  compact?: boolean;
}

export const InteractiveStatCard: React.FC<InteractiveStatCardProps> = ({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'blue',
  variant = 'solid',
  onClick,
  tooltip,
  clickHint,
  loading = false,
  compact = false,
}) => {
  const isSolid = variant === 'solid';
  const isInteractive = Boolean(onClick);
  const Wrapper: 'button' | 'div' = isInteractive ? 'button' : 'div';

  return (
    <Wrapper
      type={isInteractive ? 'button' : undefined}
      onClick={onClick}
      title={tooltip || (isInteractive ? `คลิกเพื่อดูรายละเอียด: ${label}` : undefined)}
      aria-label={isInteractive ? `${label}: ${value} — คลิกเพื่อดูรายละเอียด` : undefined}
      className={`group text-left w-full rounded-2xl transition-all duration-150 focus:outline-none ${
        compact ? 'p-3.5' : 'p-4 md:p-5'
      } ${
        isInteractive
          ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 active:translate-y-0'
          : ''
      } ${
        isSolid
          ? `${SOLID_GRADIENT_MAP[tone]} shadow-md`
          : 'bg-white border border-[#E2E8F0] hover:border-blue-300 shadow-xs text-[#0F172A]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div
            className={`text-xs font-semibold truncate ${
              isSolid ? 'text-white/90' : 'text-[#64748B]'
            }`}
          >
            {label}
          </div>
          <div
            className={`mt-1.5 font-bold font-mono tabular-nums leading-tight truncate ${
              compact ? 'text-lg md:text-xl' : 'text-xl md:text-2xl'
            } ${isSolid ? 'text-white' : 'text-[#0F172A]'}`}
          >
            {loading ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-sans opacity-80">
                <Loader2 className="w-4 h-4 animate-spin" />
                กำลังคำนวณ...
              </span>
            ) : (
              value
            )}
          </div>
          {(subtext || isInteractive) && (
            <div
              className={`mt-1.5 flex items-center justify-between gap-2 text-[11px] ${
                isSolid ? 'text-white/85' : 'text-[#64748B]'
              }`}
            >
              <span className="truncate">{subtext || ''}</span>
              {isInteractive && (
                <span
                  className={`inline-flex items-center gap-0.5 font-semibold shrink-0 opacity-85 group-hover:opacity-100 transition-opacity ${
                    isSolid ? 'text-white' : 'text-[#2563EB]'
                  }`}
                >
                  <span>{clickHint || 'ดูรายการ'}</span>
                  <ExternalLink className="w-3 h-3" />
                </span>
              )}
            </div>
          )}
        </div>
        {Icon && (
          <div
            className={`rounded-xl flex items-center justify-center shrink-0 transition-transform duration-150 ${
              compact ? 'w-9 h-9' : 'w-10 h-10'
            } ${isInteractive ? 'group-hover:scale-105' : ''} ${
              isSolid
                ? 'bg-white/18 text-white ring-1 ring-white/25'
                : ICON_SURFACE_MAP[tone]
            }`}
          >
            <Icon className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          </div>
        )}
      </div>
    </Wrapper>
  );
};

/* ---------- 2. StatusTabs ---------- */
export interface StatusTabItem<T extends string = string> {
  id: T;
  label: string;
  count: number;
  tone?: SemanticTone;
}

const ACTIVE_TAB_BY_TONE: Record<SemanticTone, string> = {
  blue: 'bg-[#2563EB] text-white border-[#2563EB]',
  green: 'bg-[#059669] text-white border-[#059669]',
  emerald: 'bg-[#059669] text-white border-[#059669]',
  cyan: 'bg-[#0891B2] text-white border-[#0891B2]',
  purple: 'bg-[#7C3AED] text-white border-[#7C3AED]',
  amber: 'bg-[#D97706] text-white border-[#D97706]',
  red: 'bg-[#DC2626] text-white border-[#DC2626]',
  orange: 'bg-[#EA580C] text-white border-[#EA580C]',
  slate: 'bg-slate-800 text-white border-slate-800',
};

export function StatusTabs<T extends string>({
  items,
  activeId,
  onChange,
  ariaLabel = 'กรองตามสถานะ',
}: {
  items: StatusTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1.5"
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        const tone = item.tone || 'blue';
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
              isActive
                ? `${ACTIVE_TAB_BY_TONE[tone]} shadow-xs`
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-slate-50 hover:text-[#0F172A]'
            }`}
          >
            <span>{item.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums ${
                isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#475569]'
              }`}
            >
              {item.count.toLocaleString('th-TH')}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- 3. InteractiveChart ---------- */
export interface InteractiveChartProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconClassName?: string;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const InteractiveChart: React.FC<InteractiveChartProps> = ({
  title,
  subtitle,
  icon: Icon,
  iconClassName = 'text-[#2563EB]',
  action,
  footer,
  children,
  className = '',
}) => {
  return (
    <div className={`mt-card p-5 flex flex-col ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {Icon && <Icon className={`w-4 h-4 shrink-0 ${iconClassName}`} />}
            <h2 className="text-sm font-bold text-[#0F172A] truncate">{title}</h2>
          </div>
          {subtitle && (
            <p className="text-[11px] text-[#64748B] mt-0.5">{subtitle}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="flex-1 min-w-0">{children}</div>
      {footer && (
        <div className="mt-3 pt-3 border-t border-slate-100">{footer}</div>
      )}
    </div>
  );
};

/* ---------- 4. FilterBar ---------- */
export const FilterBar: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  return (
    <div className={`mt-card p-4 space-y-3 ${className}`}>
      {children}
    </div>
  );
};

/* ---------- 5. FilterPopover ---------- */
export interface FilterPopoverProps {
  label?: string;
  activeCount?: number;
  onReset?: () => void;
  children: React.ReactNode;
}

export const FilterPopover: React.FC<FilterPopoverProps> = ({
  label = 'ตัวกรองเพิ่มเติม',
  activeCount = 0,
  onReset,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
          activeCount > 0 || open
            ? 'bg-blue-50 border-[#2563EB] text-[#2563EB]'
            : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-slate-50'
        }`}
      >
        <Filter className="w-3.5 h-3.5" />
        <span>{label}</span>
        {activeCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-bold font-mono tabular-nums">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute right-0 mt-2 z-40 w-[320px] sm:w-[440px] max-w-[92vw] bg-white rounded-2xl border border-[#E2E8F0] shadow-xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <span className="text-xs font-bold text-[#0F172A]">{label}</span>
            <div className="flex items-center gap-2">
              {onReset && activeCount > 0 && (
                <button
                  type="button"
                  onClick={onReset}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  ล้างตัวกรอง
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="ปิดหน้าต่างตัวกรอง"
                className="text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-0.5">{children}</div>
          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-bold"
            >
              ตกลง
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ---------- 6. ActiveFilterChips ---------- */
export const ActiveFilterChips: React.FC<{
  chips: ActiveFilterChip[];
  onRemoveChip: (id: string) => void;
  onClearAll: () => void;
}> = ({ chips, onRemoveChip, onClearAll }) => {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-[11px] font-semibold text-[#64748B] mr-1">ตัวกรองที่ใช้งาน:</span>
      {chips.map((chip) => (
        <span
          key={chip.id}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1D4ED8] text-[11px] font-semibold"
        >
          <span className="opacity-80">{chip.label}:</span>
          <span className="max-w-[160px] truncate">{chip.valueLabel}</span>
          <button
            type="button"
            onClick={() => onRemoveChip(chip.id)}
            aria-label={`ลบตัวกรอง ${chip.label}`}
            className="ml-0.5 hover:text-[#DC2626] focus:outline-none"
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onClearAll}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#DC2626] hover:bg-red-50 transition-colors"
      >
        <RotateCcw className="w-3 h-3" />
        ล้างทั้งหมด
      </button>
    </div>
  );
};

/* ---------- 7. Pagination ---------- */
export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalItems,
  startIndex,
  endIndex,
  pageSize,
  pageSizeOptions = [10, 25, 50, 100],
  onPageChange,
  onPageSizeChange,
}) => {
  if (totalItems === 0) return null;
  const fromDisplay = startIndex + 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#E2E8F0] bg-[#F8FAFC] text-xs text-[#475569]">
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums">
          แสดง <strong className="text-[#0F172A]">{fromDisplay}–{endIndex}</strong> จาก{' '}
          <strong className="text-[#0F172A]">{totalItems.toLocaleString('th-TH')}</strong> รายการ
        </span>
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5">
            <span>ต่อหน้า</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="px-2 py-1 rounded-lg border border-[#E2E8F0] bg-white text-xs font-semibold text-[#0F172A]"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(1)}
          aria-label="หน้าแรก"
          className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronsLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="หน้าก่อนหน้า"
          className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <span className="px-2.5 font-semibold text-[#0F172A] tabular-nums">
          หน้า {currentPage} / {totalPages}
        </span>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="หน้าถัดไป"
          className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label="หน้าสุดท้าย"
          className="w-7 h-7 inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronsRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

/* ---------- 8. ExportButton ---------- */
export interface ExportButtonProps {
  format: 'excel' | 'pdf' | 'print';
  label?: string;
  disabled?: boolean;
  loading?: boolean;
  onClick: () => void;
}

export const ExportButton: React.FC<ExportButtonProps> = ({
  format,
  label,
  disabled = false,
  loading = false,
  onClick,
}) => {
  const styles =
    format === 'excel'
      ? 'bg-[#059669] hover:bg-emerald-700 text-white'
      : format === 'pdf'
      ? 'bg-[#DC2626] hover:bg-red-700 text-white'
      : 'bg-[#2563EB] hover:bg-blue-700 text-white';
  const Icon =
    loading
      ? Loader2
      : format === 'excel'
      ? FileSpreadsheet
      : format === 'pdf'
      ? FileDown
      : Printer;
  const defaultLabel =
    format === 'excel' ? 'ส่งออก Excel' : format === 'pdf' ? 'ส่งออก PDF' : 'พิมพ์';

  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap ${styles}`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />
      <span>{label || defaultLabel}</span>
    </button>
  );
};

/* ---------- 9. ErrorState ---------- */
export const ErrorState: React.FC<{
  title: string;
  description?: string;
  onRetry?: () => void;
}> = ({ title, description, onRetry }) => {
  return (
    <div
      role="alert"
      className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2 bg-red-50/60 border border-red-200 rounded-2xl"
    >
      <div className="w-11 h-11 rounded-2xl bg-red-100 text-[#DC2626] flex items-center justify-center">
        <AlertCircle className="w-6 h-6" />
      </div>
      <div className="text-sm font-bold text-red-900">{title}</div>
      {description && <p className="text-xs text-red-800/85 max-w-md">{description}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 px-4 py-1.5 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-xs font-bold"
        >
          ลองใหม่อีกครั้ง
        </button>
      )}
    </div>
  );
};

/* ---------- 10. DetailModal (Centered Drill-Down Modal) ---------- */
export interface DetailModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  badgeText?: string;
  summaryBar?: React.ReactNode;
  toolbar?: React.ReactNode;
  footerLeft?: React.ReactNode;
  footerRight?: React.ReactNode;
  onClose: () => void;
  size?: 'lg' | 'xl';
  children: React.ReactNode;
}

export const DetailModal: React.FC<DetailModalProps> = ({
  open,
  title,
  subtitle,
  badgeText,
  summaryBar,
  toolbar,
  footerLeft,
  footerRight,
  onClose,
  size = 'xl',
  children,
}) => {
  // Body scroll lock & ESC close handler
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-[1.5px] flex items-center justify-center p-3 sm:p-5 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl flex flex-col w-full overflow-hidden max-h-[90vh] ${
          size === 'xl' ? 'max-w-[92vw] xl:max-w-[1280px]' : 'max-w-4xl'
        }`}
      >
        {/* Sticky Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#0B2860] to-[#1D4ED8] text-white flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base md:text-lg font-bold leading-tight truncate">{title}</h2>
              {badgeText && (
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-semibold whitespace-nowrap">
                  {badgeText}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-xs text-blue-100/90 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรายละเอียด"
            title="ปิดหน้าต่าง (ESC)"
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Toolbar */}
        {(summaryBar || toolbar) && (
          <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-3 shrink-0">
            {summaryBar}
            {toolbar}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overflow-x-auto bg-white">{children}</div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[#475569]">{footerLeft}</div>
          <div className="flex flex-wrap items-center gap-2">
            {footerRight}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-100 text-[#334155] text-xs font-bold transition-colors"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
