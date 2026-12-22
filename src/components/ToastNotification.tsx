import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';

export type ToastVariant = 'success' | 'warning' | 'error' | 'loading';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

interface ToastNotificationContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    wrapper: string;
    title: string;
    desc: string;
    iconClass: string;
    closeBtn: string;
  }
> = {
  success: {
    wrapper: 'bg-white border-[#059669]/40 ring-1 ring-[#059669]/15 shadow-xl',
    title: 'text-[#065F46]',
    desc: 'text-[#475569]',
    iconClass: 'text-[#059669]',
    closeBtn: 'text-[#64748B] hover:text-[#0F172A]',
  },
  warning: {
    wrapper: 'bg-white border-[#D97706]/40 ring-1 ring-[#D97706]/15 shadow-xl',
    title: 'text-[#92400E]',
    desc: 'text-[#475569]',
    iconClass: 'text-[#D97706]',
    closeBtn: 'text-[#64748B] hover:text-[#0F172A]',
  },
  error: {
    wrapper: 'bg-white border-[#DC2626]/40 ring-1 ring-[#DC2626]/15 shadow-xl',
    title: 'text-[#991B1B]',
    desc: 'text-[#475569]',
    iconClass: 'text-[#DC2626]',
    closeBtn: 'text-[#64748B] hover:text-[#0F172A]',
  },
  loading: {
    wrapper: 'bg-white border-[#2563EB]/40 ring-1 ring-[#2563EB]/15 shadow-xl',
    title: 'text-[#0B2860]',
    desc: 'text-[#475569]',
    iconClass: 'text-[#2563EB]',
    closeBtn: 'text-[#64748B] hover:text-[#0F172A]',
  },
};

export const ToastNotificationContainer: React.FC<ToastNotificationContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed top-4 right-4 z-[80] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      aria-live="polite"
      aria-label="การแจ้งเตือนระบบ"
    >
      {toasts.map((toast) => {
        const style = VARIANT_STYLES[toast.variant];
        return (
          <div
            key={toast.id}
            role={toast.variant === 'error' ? 'alert' : 'status'}
            data-toast-variant={toast.variant}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border ${style.wrapper} transition-all`}
          >
            <div className="shrink-0 mt-0.5">
              {toast.variant === 'success' && (
                <CheckCircle2 className={`w-5 h-5 ${style.iconClass}`} />
              )}
              {toast.variant === 'warning' && (
                <AlertTriangle className={`w-5 h-5 ${style.iconClass}`} />
              )}
              {toast.variant === 'error' && (
                <AlertCircle className={`w-5 h-5 ${style.iconClass}`} />
              )}
              {toast.variant === 'loading' && (
                <Loader2 className={`w-5 h-5 animate-spin ${style.iconClass}`} />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p className={`text-xs font-bold leading-snug ${style.title}`}>
                {toast.title}
              </p>
              {toast.description && (
                <p className={`text-xs mt-1 leading-relaxed break-words ${style.desc}`}>
                  {toast.description}
                </p>
              )}
            </div>

            {toast.variant !== 'loading' && (
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="ปิดการแจ้งเตือน"
                className={`p-0.5 rounded shrink-0 ${style.closeBtn}`}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
