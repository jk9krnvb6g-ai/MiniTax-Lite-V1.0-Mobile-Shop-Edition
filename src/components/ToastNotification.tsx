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
    wrapper:
      'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-300 dark:border-emerald-700 shadow-lg',
    title: 'text-emerald-950 dark:text-emerald-100',
    desc: 'text-emerald-800 dark:text-emerald-300',
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    closeBtn: 'text-emerald-600 hover:text-emerald-900 dark:text-emerald-400',
  },
  warning: {
    wrapper:
      'bg-amber-50 dark:bg-amber-950/90 border-amber-300 dark:border-amber-700 shadow-lg',
    title: 'text-amber-950 dark:text-amber-100',
    desc: 'text-amber-800 dark:text-amber-300',
    iconClass: 'text-amber-600 dark:text-amber-400',
    closeBtn: 'text-amber-700 hover:text-amber-950 dark:text-amber-400',
  },
  error: {
    wrapper:
      'bg-red-50 dark:bg-red-950/90 border-red-300 dark:border-red-700 shadow-lg',
    title: 'text-red-950 dark:text-red-100',
    desc: 'text-red-800 dark:text-red-300',
    iconClass: 'text-red-600 dark:text-red-400',
    closeBtn: 'text-red-600 hover:text-red-900 dark:text-red-400',
  },
  loading: {
    wrapper:
      'bg-blue-50 dark:bg-blue-950/90 border-blue-300 dark:border-blue-700 shadow-lg',
    title: 'text-blue-950 dark:text-blue-100',
    desc: 'text-blue-800 dark:text-blue-300',
    iconClass: 'text-blue-600 dark:text-blue-400',
    closeBtn: 'text-blue-600 hover:text-blue-900 dark:text-blue-400',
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
