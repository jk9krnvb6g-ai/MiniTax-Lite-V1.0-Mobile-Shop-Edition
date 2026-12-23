import React from 'react';
import {
  Search,
  Database,
  Store,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
  Inbox,
  X,
} from 'lucide-react';

/**
 * V2.0 — CENTRAL DESIGN SYSTEM (DESIGN LOCK EDITION)
 * Exact palette & shared primitives used across every screen in MiniTax Lite V2.0.
 */
export const DESIGN_TOKENS = {
  primary: '#2563EB',
  sidebar: '#0B2860',
  background: '#F1F5F9',
  surface: '#FFFFFF',
  success: '#059669',
  warning: '#D97706',
  danger: '#DC2626',
  delete: '#EA580C',
  purple: '#7C3AED',
  cyan: '#0891B2',
  text: '#0F172A',
  secondaryText: '#64748B',
  border: '#E2E8F0',
} as const;

export type SemanticTone =
  | 'blue'
  | 'green'
  | 'emerald'
  | 'cyan'
  | 'purple'
  | 'amber'
  | 'red'
  | 'orange'
  | 'slate';

const SOLID_GRADIENT_BY_TONE: Record<SemanticTone, string> = {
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

const SOFT_BADGE_BY_TONE: Record<SemanticTone, string> = {
  blue: 'bg-blue-50 text-[#2563EB] border border-blue-200',
  green: 'bg-emerald-50 text-[#059669] border border-emerald-200',
  emerald: 'bg-emerald-50 text-[#059669] border border-emerald-200',
  cyan: 'bg-cyan-50 text-[#0891B2] border border-cyan-200',
  purple: 'bg-violet-50 text-[#7C3AED] border border-violet-200',
  amber: 'bg-amber-50 text-[#D97706] border border-amber-200',
  red: 'bg-red-50 text-[#DC2626] border border-red-200',
  orange: 'bg-orange-50 text-[#EA580C] border border-orange-200',
  slate: 'bg-slate-100 text-[#475569] border border-slate-200',
};

const ICON_SURFACE_BY_TONE: Record<SemanticTone, string> = {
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

/* ---------- 1. AppShell ---------- */
export interface AppShellProps {
  id?: string;
  hasActivePrintDoc?: boolean;
  sidebar: React.ReactNode;
  banner?: React.ReactNode;
  overlays?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  id = 'minitax-app-shell',
  hasActivePrintDoc = false,
  sidebar,
  banner,
  overlays,
  children,
}) => {
  return (
    <div
      id={id}
      className={`min-h-screen bg-[#F1F5F9] text-[#0F172A] flex flex-col md:flex-row font-sans ${
        hasActivePrintDoc ? 'has-active-print-doc' : ''
      }`}
    >
      {overlays}
      {sidebar}
      <div className="flex-1 flex flex-col min-w-0">
        {banner}
        <main className="flex-1 p-4 md:p-5 lg:p-6 overflow-y-auto overflow-x-hidden">
          <div className="max-w-[1600px] mx-auto w-full">{children}</div>
        </main>
      </div>
    </div>
  );
};

/* ---------- 2. Sidebar ---------- */
export interface SidebarNavItem<T extends string = string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface SidebarProps<T extends string = string> {
  shopName: string;
  subtitle?: string;
  items: SidebarNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  appVersion: string;
  runtimeLabel: 'DEV' | 'Production';
  databaseStatusLabel: string;
  databaseHealthy: boolean;
}

export function Sidebar<T extends string>({
  shopName,
  subtitle = 'ระบบออกใบกำกับภาษีมือถือ',
  items,
  activeId,
  onSelect,
  appVersion,
  runtimeLabel,
  databaseStatusLabel,
  databaseHealthy,
}: SidebarProps<T>) {
  return (
    <aside className="w-full md:w-60 lg:w-64 mt-sidebar-bg text-white shrink-0 flex flex-col justify-between no-print shadow-lg shadow-[#0B2860]/20">
      <div>
        {/* Brand Header */}
        <div className="px-4 py-4 md:px-5 md:py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#3B82F6] to-[#2563EB] flex items-center justify-center text-white shrink-0 shadow-md shadow-blue-950/40 ring-1 ring-white/20">
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-bold text-sm md:text-[15px] text-white leading-tight truncate">
              {shopName || 'MiniTax Lite'}
            </div>
            <div className="text-[11px] text-blue-200/85 truncate mt-0.5">
              {subtitle}
            </div>
          </div>
        </div>

        {/* Navigation (EXACTLY 5 Main Menus) */}
        <nav aria-label="เมนูหลัก" className="p-3 space-y-1 flex md:flex-col overflow-x-auto">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors duration-150 whitespace-nowrap md:w-full ${
                  isActive
                    ? 'bg-[#2563EB] text-white shadow-md shadow-blue-950/35 ring-1 ring-white/20'
                    : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 md:w-[18px] md:h-[18px] shrink-0 text-white" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Real Runtime & Database Footer */}
      <div className="hidden md:block p-4 border-t border-white/10 bg-[#071C47]/55 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-white tracking-tight">MiniTax Lite V2.0</span>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide ${
              runtimeLabel === 'Production'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
            }`}
          >
            {runtimeLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-blue-100/90">
          <Database
            className={`w-3.5 h-3.5 shrink-0 ${
              databaseHealthy ? 'text-emerald-300' : 'text-red-300'
            }`}
          />
          <span className="truncate">{databaseStatusLabel}</span>
        </div>

        <div className="flex items-center justify-between text-[10px] text-blue-200/70 pt-1 border-t border-white/10">
          <span>เวอร์ชันโปรแกรม</span>
          <span className="font-mono tabular-nums">v{appVersion}</span>
        </div>
      </div>
    </aside>
  );
}

/* ---------- 3. PageHeader ---------- */
export interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  iconTone?: SemanticTone;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  icon: Icon,
  iconTone = 'blue',
  actions,
}) => {
  return (
    <header className="mt-card px-5 py-4 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3.5 min-w-0">
        {Icon && (
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ICON_SURFACE_BY_TONE[iconTone]}`}
          >
            <Icon className="w-5 h-5" />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold text-[#0F172A] leading-tight truncate">
            {title}
          </h1>
          {description && (
            <p className="text-xs md:text-sm text-[#64748B] mt-0.5 truncate">
              {description}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </header>
  );
};

/* ---------- 4. StatCard ---------- */
export interface StatCardProps {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: React.ComponentType<{ className?: string }>;
  tone?: SemanticTone;
  variant?: 'solid' | 'surface';
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'blue',
  variant = 'solid',
  onClick,
}) => {
  const isSolid = variant === 'solid';
  const Wrapper: 'button' | 'div' = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full rounded-2xl p-4 md:p-5 transition-transform duration-150 ${
        onClick ? 'cursor-pointer hover:-translate-y-0.5' : ''
      } ${
        isSolid
          ? `${SOLID_GRADIENT_BY_TONE[tone]} shadow-md`
          : 'bg-white border border-[#E2E8F0] shadow-xs text-[#0F172A]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div
            className={`text-xs font-semibold truncate ${
              isSolid ? 'text-white/85' : 'text-[#64748B]'
            }`}
          >
            {label}
          </div>
          <div
            className={`mt-1.5 text-xl md:text-2xl font-bold font-mono tabular-nums leading-tight truncate ${
              isSolid ? 'text-white' : 'text-[#0F172A]'
            }`}
          >
            {value}
          </div>
          {subtext && (
            <div
              className={`mt-1 text-[11px] truncate ${
                isSolid ? 'text-white/80' : 'text-[#64748B]'
              }`}
            >
              {subtext}
            </div>
          )}
        </div>
        {Icon && (
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isSolid
                ? 'bg-white/18 text-white ring-1 ring-white/25'
                : ICON_SURFACE_BY_TONE[tone]
            }`}
          >
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </Wrapper>
  );
};

/* ---------- 5. StatusCard (Category / Shortcut / Settings Card) ---------- */
export interface StatusCardProps {
  title: string;
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: SemanticTone;
  active?: boolean;
  meta?: string;
  dataTestId?: string;
  onClick?: () => void;
}

export const StatusCard: React.FC<StatusCardProps> = ({
  title,
  description,
  icon: Icon,
  tone = 'blue',
  active = false,
  meta,
  dataTestId,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-testid={dataTestId}
      className={`text-left w-full rounded-xl p-3.5 md:p-4 border transition-colors duration-150 flex items-start gap-3 ${
        active
          ? 'bg-blue-50/70 border-[#2563EB] shadow-sm ring-1 ring-[#2563EB]/20'
          : 'bg-white border-[#E2E8F0] hover:border-blue-300 hover:bg-slate-50/80 shadow-xs'
      }`}
    >
      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${ICON_SURFACE_BY_TONE[tone]}`}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-bold text-[#0F172A] truncate">{title}</div>
          {meta && (
            <span className="text-[11px] font-semibold text-[#64748B] tabular-nums whitespace-nowrap shrink-0">
              {meta}
            </span>
          )}
        </div>
        {description && (
          <div className="text-xs text-[#64748B] mt-0.5 line-clamp-2 leading-snug">
            {description}
          </div>
        )}
      </div>
    </button>
  );
};

/* ---------- 6. StatusBadge ---------- */
export interface StatusBadgeProps {
  label: string;
  tone: SemanticTone;
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone,
  icon: Icon,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${SOFT_BADGE_BY_TONE[tone]} ${className}`}
    >
      {Icon && <Icon className="w-3 h-3 shrink-0" />}
      <span>{label}</span>
    </span>
  );
};

/* ---------- 7. DataTable ---------- */
export interface DataTableProps {
  children: React.ReactNode;
  className?: string;
}

export const DataTable: React.FC<DataTableProps> = ({ children, className = '' }) => {
  return (
    <div className={`mt-card overflow-hidden ${className}`}>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
};

/* ---------- 8. IconButton ---------- */
export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: SemanticTone;
  icon: React.ComponentType<{ className?: string }>;
  size?: 'sm' | 'md';
}

const ICON_BTN_BY_TONE: Record<SemanticTone, string> = {
  blue: 'text-[#2563EB] hover:bg-blue-50 hover:border-blue-200',
  green: 'text-[#059669] hover:bg-emerald-50 hover:border-emerald-200',
  emerald: 'text-[#059669] hover:bg-emerald-50 hover:border-emerald-200',
  cyan: 'text-[#0891B2] hover:bg-cyan-50 hover:border-cyan-200',
  purple: 'text-[#7C3AED] hover:bg-violet-50 hover:border-violet-200',
  amber: 'text-[#D97706] hover:bg-amber-50 hover:border-amber-200',
  red: 'text-[#DC2626] hover:bg-red-50 hover:border-red-200',
  orange: 'text-[#EA580C] hover:bg-orange-50 hover:border-orange-200',
  slate: 'text-[#475569] hover:bg-slate-100 hover:border-slate-300',
};

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  tone = 'slate',
  icon: Icon,
  size = 'sm',
  className = '',
  type = 'button',
  ...rest
}) => {
  const sizing = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  return (
    <button
      type={type}
      title={label}
      aria-label={label}
      className={`${sizing} inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed shrink-0 ${ICON_BTN_BY_TONE[tone]} ${className}`}
      {...rest}
    >
      <Icon className="w-4 h-4" />
    </button>
  );
};

/* ---------- 9. FormField ---------- */
export interface FormFieldProps {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  required = false,
  hint,
  error,
  htmlFor,
  children,
}) => {
  return (
    <div className="space-y-1">
      <label
        htmlFor={htmlFor}
        className="block text-xs font-semibold text-[#334155]"
      >
        {label}
        {required && <span className="text-[#DC2626] ml-0.5">*</span>}
      </label>
      {children}
      {error ? (
        <p className="text-[11px] text-[#DC2626] font-medium">{error}</p>
      ) : hint ? (
        <p className="text-[11px] text-[#64748B]">{hint}</p>
      ) : null}
    </div>
  );
};

/* ---------- 10. SearchInput ---------- */
export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder = 'ค้นหา...',
  className = '',
  ariaLabel,
}) => {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        aria-label={ariaLabel || placeholder}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-9 pr-8 py-2 bg-white border border-[#E2E8F0] rounded-xl text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
      />
      {value && (
        <button
          type="button"
          title="ล้างคำค้นหา"
          aria-label="ล้างคำค้นหา"
          onClick={() => onChange('')}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#475569]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

/* ---------- 11. ConfirmDialog ---------- */
export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  tone?: 'primary' | 'danger' | 'warning' | 'orange';
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
  disabled?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  tone = 'primary',
  confirmLabel = 'ยืนยัน',
  cancelLabel = 'ยกเลิก',
  onConfirm,
  onCancel,
  children,
  disabled = false,
}) => {
  if (!open) return null;
  const headerTone =
    tone === 'danger'
      ? 'bg-red-50 border-red-200 text-red-900'
      : tone === 'orange'
      ? 'bg-orange-50 border-orange-200 text-orange-900'
      : tone === 'warning'
      ? 'bg-amber-50 border-amber-200 text-amber-900'
      : 'bg-blue-50 border-blue-200 text-[#0B2860]';
  const btnTone =
    tone === 'danger'
      ? 'bg-[#DC2626] hover:bg-red-700'
      : tone === 'orange'
      ? 'bg-[#EA580C] hover:bg-orange-700'
      : tone === 'warning'
      ? 'bg-[#D97706] hover:bg-amber-700'
      : 'bg-[#2563EB] hover:bg-blue-700';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-[#E2E8F0] max-w-md w-full shadow-2xl overflow-hidden">
        <div className={`px-5 py-4 border-b flex items-start justify-between gap-3 ${headerTone}`}>
          <div>
            <h3 className="font-bold text-sm">{title}</h3>
            {description && <p className="text-xs mt-0.5 opacity-90">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ปิดหน้าต่าง"
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          {children}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-[#E2E8F0] text-[#334155] hover:bg-slate-50 text-xs font-semibold"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={onConfirm}
              className={`px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${btnTone}`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------- 12. Notification (Inline Alert) ---------- */
export interface NotificationProps {
  variant: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const Notification: React.FC<NotificationProps> = ({
  variant,
  title,
  description,
  action,
}) => {
  const styles =
    variant === 'success'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : variant === 'warning'
      ? 'bg-amber-50 border-amber-200 text-amber-900'
      : variant === 'error'
      ? 'bg-red-50 border-red-200 text-red-900'
      : 'bg-blue-50 border-blue-200 text-[#0B2860]';
  const Icon =
    variant === 'success'
      ? CheckCircle2
      : variant === 'warning'
      ? AlertTriangle
      : variant === 'error'
      ? XCircle
      : Info;
  const iconColor =
    variant === 'success'
      ? 'text-[#059669]'
      : variant === 'warning'
      ? 'text-[#D97706]'
      : variant === 'error'
      ? 'text-[#DC2626]'
      : 'text-[#2563EB]';

  return (
    <div
      role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
      className={`p-3.5 md:p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${styles}`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`} />
        <div className="min-w-0">
          <div className="text-xs md:text-sm font-bold">{title}</div>
          {description && <p className="text-xs mt-0.5 opacity-90">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

/* ---------- 13. EmptyState ---------- */
export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon: Icon = Inbox,
  action,
}) => {
  return (
    <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2">
      <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-[#E2E8F0] flex items-center justify-center text-[#64748B]">
        <Icon className="w-6 h-6" />
      </div>
      <div className="text-sm font-bold text-[#0F172A] mt-1">{title}</div>
      {description && (
        <p className="text-xs text-[#64748B] max-w-md leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
};

/* ---------- 14. LoadingState ---------- */
export interface LoadingStateProps {
  label?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = 'กำลังโหลดหน้าจอ...',
}) => {
  return (
    <div className="mt-card py-14 px-6 flex flex-col items-center justify-center gap-3 text-[#64748B]">
      <Loader2 className="w-6 h-6 text-[#2563EB] animate-spin" />
      <span className="text-xs font-semibold">{label}</span>
    </div>
  );
};
