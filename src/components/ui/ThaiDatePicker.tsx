import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ThaiCalendar } from './ThaiCalendar';
import {
  detectMatchingDateRangePreset,
  formatThaiDate,
  formatThaiDateCompact,
  formatThaiDateFull,
  formatThaiPeriodFull,
  fromBuddhistYear,
  getTodayBangkokIso,
  isValidIsoDate,
  isValidIsoMonth,
  parseIsoDateParts,
  parseThaiManualDateInput,
  resolveThaiDateRangePreset,
  THAI_DATE_RANGE_PRESETS,
  THAI_MONTHS_FULL,
  THAI_MONTHS_SHORT,
  ThaiDateDisplayFormat,
  ThaiDateRangePresetId,
  toBuddhistYear,
  validateThaiDate,
  validateThaiDateRange,
} from '../../utils/thaiDate';

interface PopoverCoords {
  top: number;
  left: number;
  openAbove: boolean;
}

function computePopoverCoords(
  anchorRect: DOMRect,
  popoverWidth: number,
  popoverHeight: number
): PopoverCoords {
  const margin = 8;
  const gap = 6;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const spaceBelow = vh - anchorRect.bottom - margin;
  const spaceAbove = anchorRect.top - margin;
  const openAbove = spaceBelow < popoverHeight && spaceAbove > spaceBelow;

  let top = openAbove
    ? Math.max(margin, anchorRect.top - popoverHeight - gap)
    : Math.min(vh - popoverHeight - margin, anchorRect.bottom + gap);
  if (top < margin) top = margin;

  let left = anchorRect.left;
  if (left + popoverWidth > vw - margin) {
    left = vw - popoverWidth - margin;
  }
  if (left < margin) left = margin;

  return { top, left, openAbove };
}

export interface ThaiDatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  minDate?: string;
  maxDate?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  clearable?: boolean;
  placeholder?: string;
  error?: string | null;
  displayFormat?: ThaiDateDisplayFormat;
  id?: string;
  name?: string;
  ariaLabel?: string;
  className?: string;
  inputClassName?: string;
  size?: 'sm' | 'md';
  dataTestId?: string;
}

export const ThaiDatePicker: React.FC<ThaiDatePickerProps> = React.memo(
  ({
    value,
    onChange,
    minDate,
    maxDate,
    required = false,
    disabled = false,
    readOnly = false,
    clearable = false,
    placeholder = 'เลือกวันที่ (วว/ดด/พ.ศ.)',
    error,
    displayFormat = 'full',
    id,
    name,
    ariaLabel,
    className = '',
    inputClassName = '',
    size = 'md',
    dataTestId,
  }) => {
    const autoId = useId();
    const inputId = id || autoId;
    const errorId = `${inputId}-error`;
    const todayIso = useMemo(() => getTodayBangkokIso(), []);

    const [isOpen, setIsOpen] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [textInput, setTextInput] = useState('');
    const [localError, setLocalError] = useState<string | null>(null);
    const [coords, setCoords] = useState<PopoverCoords | null>(null);

    const anchorRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const initialViewParts = useMemo(() => {
      return parseIsoDateParts(value) || parseIsoDateParts(todayIso)!;
    }, [value, todayIso]);

    const [viewYear, setViewYear] = useState<number>(initialViewParts.year);
    const [viewMonth, setViewMonth] = useState<number>(initialViewParts.month);

    useEffect(() => {
      if (isOpen) {
        const p = parseIsoDateParts(value) || parseIsoDateParts(todayIso)!;
        setViewYear(p.year);
        setViewMonth(p.month);
      }
    }, [isOpen, value, todayIso]);

    // Sync local error when external value changes to valid/empty
    useEffect(() => {
      if (!isEditing) {
        setLocalError(null);
      }
    }, [value, isEditing]);

    const updatePosition = useCallback(() => {
      if (!anchorRef.current) return;
      const rect = anchorRef.current.getBoundingClientRect();
      const popWidth = popoverRef.current?.offsetWidth || 308;
      const popHeight = popoverRef.current?.offsetHeight || 368;
      setCoords(computePopoverCoords(rect, popWidth, popHeight));
    }, []);

    useLayoutEffect(() => {
      if (!isOpen) return;
      updatePosition();
      const onScrollOrResize = () => updatePosition();
      window.addEventListener('resize', onScrollOrResize);
      window.addEventListener('scroll', onScrollOrResize, true);
      return () => {
        window.removeEventListener('resize', onScrollOrResize);
        window.removeEventListener('scroll', onScrollOrResize, true);
      };
    }, [isOpen, updatePosition]);

    useEffect(() => {
      if (!isOpen) return;
      const handleOutside = (e: MouseEvent) => {
        const target = e.target as Node;
        if (
          anchorRef.current?.contains(target) ||
          popoverRef.current?.contains(target)
        ) {
          return;
        }
        setIsOpen(false);
      };
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setIsOpen(false);
          inputRef.current?.focus();
        }
      };
      document.addEventListener('mousedown', handleOutside);
      document.addEventListener('keydown', handleEsc);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        document.removeEventListener('keydown', handleEsc);
      };
    }, [isOpen]);

    const formattedDisplay = useMemo(
      () => (value && isValidIsoDate(value) ? formatThaiDate(value, displayFormat) : ''),
      [value, displayFormat]
    );

    const displayedValue = isEditing ? textInput : formattedDisplay;
    const activeError = error || localError;

    const commitManualText = useCallback(
      (raw: string): boolean => {
        const trimmed = raw.trim();
        if (!trimmed) {
          if (required) {
            setLocalError('กรุณาระบุวันที่');
            return false;
          }
          setLocalError(null);
          onChange('');
          return true;
        }
        const parsed = parseThaiManualDateInput(trimmed);
        if (parsed.ok === false) {
          // Do NOT silently auto-correct invalid input!
          setLocalError(parsed.error);
          return false;
        }
        const boundErr = validateThaiDate(parsed.isoDate, { required, minDate, maxDate });
        if (boundErr) {
          setLocalError(boundErr);
          return false;
        }
        setLocalError(null);
        onChange(parsed.isoDate);
        return true;
      },
      [required, minDate, maxDate, onChange]
    );

    const handleSelectFromCalendar = useCallback(
      (isoDate: string) => {
        setLocalError(null);
        setIsEditing(false);
        onChange(isoDate);
        setIsOpen(false);
      },
      [onChange]
    );

    const handleClear = useCallback(() => {
      if (disabled || readOnly) return;
      setLocalError(null);
      setIsEditing(false);
      setTextInput('');
      onChange('');
      setIsOpen(false);
    }, [disabled, readOnly, onChange]);

    const handleFocus = () => {
      if (disabled || readOnly) return;
      if (!isEditing) {
        setTextInput(value && isValidIsoDate(value) ? formatThaiDateCompact(value) : '');
        setIsEditing(true);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      // Skip validation if clicking inside the calendar popover
      const next = e.relatedTarget as Node | null;
      if (next && popoverRef.current?.contains(next)) {
        return;
      }
      if (isEditing) {
        const ok = commitManualText(textInput);
        if (ok) setIsEditing(false);
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (disabled || readOnly) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        if (isEditing) {
          const ok = commitManualText(textInput);
          if (ok) {
            setIsEditing(false);
            setIsOpen(false);
          }
        } else {
          setIsOpen((prev) => !prev);
        }
      } else if (e.key === 'Escape') {
        if (isOpen) {
          e.preventDefault();
          setIsOpen(false);
        }
        if (isEditing) {
          setLocalError(null);
          setIsEditing(false);
        }
      } else if (e.key === 'ArrowDown' && e.altKey) {
        e.preventDefault();
        setIsOpen(true);
      }
    };

    const sizeClass =
      size === 'sm'
        ? 'py-1.5 pl-3 text-xs rounded-xl'
        : 'py-2.5 pl-3.5 text-sm rounded-xl';
    const rightPad = clearable && value && !disabled && !readOnly ? 'pr-16' : 'pr-9';

    return (
      <div className={`relative w-full ${className}`}>
        <div ref={anchorRef} className="relative flex items-center w-full">
          <input
            ref={inputRef}
            id={inputId}
            name={name}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={displayedValue}
            disabled={disabled}
            readOnly={readOnly}
            required={required}
            placeholder={placeholder}
            aria-label={ariaLabel || placeholder}
            aria-invalid={Boolean(activeError)}
            aria-describedby={activeError ? errorId : undefined}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            data-testid={dataTestId}
            data-iso-value={value}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={(e) => {
              if (disabled || readOnly) return;
              if (!isEditing) setIsEditing(true);
              setTextInput(e.target.value);
              if (localError) setLocalError(null);
            }}
            onClick={() => {
              if (!disabled && !readOnly && !isOpen) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            className={`w-full border font-medium transition-colors duration-150 bg-white dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 ${sizeClass} ${rightPad} ${
              activeError
                ? 'border-red-500 dark:border-red-500 ring-2 ring-red-100 dark:ring-red-950/60'
                : isOpen
                ? 'border-[#2563EB] dark:border-blue-500 ring-2 ring-blue-100 dark:ring-blue-950/60'
                : 'border-[#CBD5E1] dark:border-slate-700 hover:border-[#94A3B8] dark:hover:border-slate-500'
            } ${
              disabled
                ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-900'
                : readOnly
                ? 'bg-slate-50 dark:bg-slate-900 cursor-default'
                : ''
            } ${inputClassName}`}
          />

          <div className="absolute right-1.5 flex items-center gap-0.5">
            {clearable && value && !disabled && !readOnly && (
              <button
                type="button"
                aria-label="ล้างวันที่"
                title="ล้างวันที่"
                onClick={handleClear}
                className="p-1 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              aria-label="เปิดปฏิทินเลือกวันที่"
              title="เปิดปฏิทิน"
              disabled={disabled || readOnly}
              onClick={() => {
                if (disabled || readOnly) return;
                setIsOpen((prev) => !prev);
              }}
              className={`p-1.5 rounded-lg transition-colors ${
                isOpen
                  ? 'text-[#2563EB] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                  : 'text-slate-500 dark:text-slate-400 hover:text-[#2563EB] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              } disabled:opacity-40 disabled:cursor-not-allowed`}
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </div>

        {activeError && (
          <p
            id={errorId}
            role="alert"
            className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{activeError}</span>
          </p>
        )}

        {isOpen &&
          !disabled &&
          !readOnly &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={popoverRef}
              style={{
                position: 'fixed',
                top: coords ? `${coords.top}px` : '-9999px',
                left: coords ? `${coords.left}px` : '-9999px',
                zIndex: 9999,
              }}
              className="max-w-[calc(100vw-16px)] transition-opacity duration-100"
            >
              <ThaiCalendar
                selectedDate={value}
                viewYear={viewYear}
                viewMonth={viewMonth}
                onChangeView={(y, m) => {
                  setViewYear(y);
                  setViewMonth(m);
                }}
                onSelectDate={handleSelectFromCalendar}
                onClose={() => {
                  setIsOpen(false);
                  inputRef.current?.focus();
                }}
                minDate={minDate}
                maxDate={maxDate}
                clearable={clearable}
                onClear={handleClear}
                todayIso={todayIso}
              />
            </div>,
            document.body
          )}
      </div>
    );
  }
);

ThaiDatePicker.displayName = 'ThaiDatePicker';

/* -------------------------------------------------------------------------- */
/* ThaiDateRangePicker — Presets + Synchronized Start/End Thai Date Pickers   */
/* -------------------------------------------------------------------------- */

export interface ThaiDateRangePickerProps {
  startDate: string;
  endDate: string;
  onChange: (next: { startDate: string; endDate: string; preset: ThaiDateRangePresetId }) => void;
  minDate?: string;
  maxDate?: string;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  showPresets?: boolean;
  displayFormat?: ThaiDateDisplayFormat;
  size?: 'sm' | 'md';
  startLabel?: string;
  endLabel?: string;
  className?: string;
  dataTestId?: string;
}

export const ThaiDateRangePicker: React.FC<ThaiDateRangePickerProps> = React.memo(
  ({
    startDate,
    endDate,
    onChange,
    minDate,
    maxDate,
    required = false,
    disabled = false,
    clearable = true,
    showPresets = true,
    displayFormat = 'full',
    size = 'sm',
    startLabel = 'ตั้งแต่วันที่',
    endLabel = 'ถึงวันที่',
    className = '',
    dataTestId,
  }) => {
    const todayIso = useMemo(() => getTodayBangkokIso(), []);
    const activePreset = useMemo(
      () => detectMatchingDateRangePreset(startDate, endDate, todayIso),
      [startDate, endDate, todayIso]
    );

    const validation = useMemo(
      () => validateThaiDateRange(startDate, endDate, { required, minDate, maxDate }),
      [startDate, endDate, required, minDate, maxDate]
    );

    const handlePresetClick = (presetId: ThaiDateRangePresetId) => {
      if (disabled) return;
      if (presetId === 'CUSTOM') {
        onChange({ startDate, endDate, preset: 'CUSTOM' });
        return;
      }
      const range = resolveThaiDateRangePreset(presetId, todayIso);
      onChange({ startDate: range.startDate, endDate: range.endDate, preset: presetId });
    };

    return (
      <div className={`space-y-2.5 ${className}`} data-testid={dataTestId}>
        {showPresets && (
          <div
            role="group"
            aria-label="เลือกช่วงวันที่ด่วน"
            className="flex flex-wrap gap-1.5"
          >
            {THAI_DATE_RANGE_PRESETS.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handlePresetClick(preset.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    active
                      ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] dark:hover:text-blue-400'
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {startLabel}
            </label>
            <ThaiDatePicker
              value={startDate}
              onChange={(nextStart) =>
                onChange({ startDate: nextStart, endDate, preset: 'CUSTOM' })
              }
              minDate={minDate}
              maxDate={maxDate}
              required={required}
              disabled={disabled}
              clearable={clearable}
              displayFormat={displayFormat}
              size={size}
              error={validation.startError}
              placeholder="วันเริ่มต้น (วว/ดด/พ.ศ.)"
              dataTestId={dataTestId ? `${dataTestId}-start` : undefined}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {endLabel}
            </label>
            <ThaiDatePicker
              value={endDate}
              onChange={(nextEnd) =>
                onChange({ startDate, endDate: nextEnd, preset: 'CUSTOM' })
              }
              minDate={minDate}
              maxDate={maxDate}
              required={required}
              disabled={disabled}
              clearable={clearable}
              displayFormat={displayFormat}
              size={size}
              error={validation.endError}
              placeholder="วันสิ้นสุด (วว/ดด/พ.ศ.)"
              dataTestId={dataTestId ? `${dataTestId}-end` : undefined}
            />
          </div>
        </div>

        {validation.rangeError ? (
          <p
            role="alert"
            className="flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{validation.rangeError}</span>
          </p>
        ) : (
          (startDate || endDate) && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              ช่วงที่เลือก:{' '}
              <span className="font-semibold text-[#0F172A] dark:text-slate-200">
                {startDate ? formatThaiDateFull(startDate) : 'ไม่จำกัด'} –{' '}
                {endDate ? formatThaiDateFull(endDate) : 'ไม่จำกัด'}
              </span>
            </div>
          )
        )}
      </div>
    );
  }
);

ThaiDateRangePicker.displayName = 'ThaiDateRangePicker';

/* -------------------------------------------------------------------------- */
/* ThaiMonthPicker — Replaces native <input type="month"> (stores YYYY-MM CE) */
/* -------------------------------------------------------------------------- */

export interface ThaiMonthPickerProps {
  value: string; // YYYY-MM (Gregorian CE)
  onChange: (isoMonth: string) => void;
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  error?: string | null;
  dataTestId?: string;
}

export const ThaiMonthPicker: React.FC<ThaiMonthPickerProps> = React.memo(
  ({
    value,
    onChange,
    disabled = false,
    required = false,
    clearable = false,
    placeholder = 'เลือกเดือน/ปี พ.ศ.',
    id,
    ariaLabel,
    size = 'md',
    error,
    dataTestId,
  }) => {
    const autoId = useId();
    const controlId = id || autoId;
    const todayIso = useMemo(() => getTodayBangkokIso(), []);
    const [isOpen, setIsOpen] = useState(false);
    const [coords, setCoords] = useState<PopoverCoords | null>(null);
    const anchorRef = useRef<HTMLDivElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const parsed = useMemo(() => {
      if (isValidIsoMonth(value)) {
        const [y, m] = value.split('-').map(Number);
        return { year: y, month: m };
      }
      return { year: Number(todayIso.slice(0, 4)), month: Number(todayIso.slice(5, 7)) };
    }, [value, todayIso]);

    const [viewYear, setViewYear] = useState<number>(parsed.year);

    useEffect(() => {
      if (isOpen) setViewYear(parsed.year);
    }, [isOpen, parsed.year]);

    const updatePosition = useCallback(() => {
      if (!anchorRef.current) return;
      const rect = anchorRef.current.getBoundingClientRect();
      setCoords(computePopoverCoords(rect, 272, 240));
    }, []);

    useLayoutEffect(() => {
      if (!isOpen) return;
      updatePosition();
      window.addEventListener('resize', updatePosition);
      window.addEventListener('scroll', updatePosition, true);
      return () => {
        window.removeEventListener('resize', updatePosition);
        window.removeEventListener('scroll', updatePosition, true);
      };
    }, [isOpen, updatePosition]);

    useEffect(() => {
      if (!isOpen) return;
      const onDown = (e: MouseEvent) => {
        const target = e.target as Node;
        if (anchorRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
        setIsOpen(false);
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setIsOpen(false);
      };
      document.addEventListener('mousedown', onDown);
      document.addEventListener('keydown', onKey);
      return () => {
        document.removeEventListener('mousedown', onDown);
        document.removeEventListener('keydown', onKey);
      };
    }, [isOpen]);

    const yearOptions = useMemo(() => {
      const currentCe = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
      const start = Math.min(currentCe - 20, viewYear - 5);
      const end = Math.max(currentCe + 10, viewYear + 5);
      const list: number[] = [];
      for (let ce = end; ce >= start; ce--) list.push(ce);
      return list;
    }, [todayIso, viewYear]);

    const displayText = isValidIsoMonth(value) ? formatThaiPeriodFull(value) : '';
    const sizeClass =
      size === 'sm' ? 'py-1.5 pl-3 text-xs rounded-xl' : 'py-2.5 pl-3.5 text-sm rounded-xl';

    return (
      <div className="relative w-full">
        <div ref={anchorRef} className="relative flex items-center w-full">
          <button
            id={controlId}
            type="button"
            disabled={disabled}
            aria-label={ariaLabel || placeholder}
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            aria-required={required}
            data-testid={dataTestId}
            data-iso-value={value}
            onClick={() => !disabled && setIsOpen((p) => !p)}
            className={`w-full text-left border font-medium transition-colors bg-white dark:bg-slate-950 flex items-center justify-between gap-2 ${sizeClass} pr-2.5 ${
              error
                ? 'border-red-500 ring-2 ring-red-100 dark:ring-red-950/60'
                : isOpen
                ? 'border-[#2563EB] ring-2 ring-blue-100 dark:ring-blue-950/60'
                : 'border-[#CBD5E1] dark:border-slate-700 hover:border-[#94A3B8]'
            } ${
              displayText
                ? 'text-[#0F172A] dark:text-slate-100'
                : 'text-slate-400 dark:text-slate-500'
            } disabled:opacity-60 disabled:cursor-not-allowed`}
          >
            <span className="truncate">{displayText || placeholder}</span>
            <Calendar className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}

        {isOpen &&
          !disabled &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="เลือกเดือนและปีภาษี พ.ศ."
              style={{
                position: 'fixed',
                top: coords ? `${coords.top}px` : '-9999px',
                left: coords ? `${coords.left}px` : '-9999px',
                zIndex: 9999,
                boxShadow: 'var(--mt-shadow-elevated)',
              }}
              className="w-[272px] max-w-[calc(100vw-16px)] rounded-2xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-3"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <button
                  type="button"
                  aria-label="ปีก่อนหน้า"
                  onClick={() => setViewYear((y) => y - 1)}
                  className="w-8 h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  aria-label="เลือกปี พ.ศ."
                  value={toBuddhistYear(viewYear)}
                  onChange={(e) => setViewYear(fromBuddhistYear(Number(e.target.value)))}
                  className="px-2.5 py-1 text-xs font-bold tabular-nums rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
                >
                  {yearOptions.map((ce) => (
                    <option key={ce} value={toBuddhistYear(ce)}>
                      พ.ศ. {toBuddhistYear(ce)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-label="ปีถัดไป"
                  onClick={() => setViewYear((y) => y + 1)}
                  className="w-8 h-8 rounded-lg border border-[#E2E8F0] dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {THAI_MONTHS_SHORT.map((label, idx) => {
                  const mNum = idx + 1;
                  const isoMonth = `${String(viewYear).padStart(4, '0')}-${String(mNum).padStart(2, '0')}`;
                  const active = value === isoMonth;
                  return (
                    <button
                      key={label}
                      type="button"
                      title={THAI_MONTHS_FULL[idx]}
                      onClick={() => {
                        onChange(isoMonth);
                        setIsOpen(false);
                      }}
                      className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#2563EB] text-white shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-slate-700 hover:text-[#2563EB]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayIso.slice(0, 7));
                    setIsOpen(false);
                  }}
                  className="text-xs font-bold text-[#2563EB] dark:text-blue-400 hover:underline"
                >
                  เดือนนี้
                </button>
                {clearable && value && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setIsOpen(false);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-red-600"
                  >
                    ล้างค่า
                  </button>
                )}
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }
);

ThaiMonthPicker.displayName = 'ThaiMonthPicker';
