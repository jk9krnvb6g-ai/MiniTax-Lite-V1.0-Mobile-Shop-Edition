import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import {
  buildCalendarMonthGrid,
  formatThaiDateFull,
  formatThaiMonthYear,
  fromBuddhistYear,
  getDaysInMonth,
  getTodayBangkokIso,
  parseIsoDateParts,
  THAI_MONTHS_FULL,
  THAI_WEEKDAYS_SHORT_MON,
  toBuddhistYear,
} from '../../utils/thaiDate';

export interface ThaiCalendarProps {
  selectedDate: string;
  viewYear: number; // Gregorian CE
  viewMonth: number; // 1..12
  onChangeView: (ceYear: number, month1To12: number) => void;
  onSelectDate: (isoDate: string) => void;
  onClose?: () => void;
  minDate?: string;
  maxDate?: string;
  clearable?: boolean;
  onClear?: () => void;
  todayIso?: string;
  className?: string;
}

function isDateDisabled(isoDate: string, minDate?: string, maxDate?: string): boolean {
  if (minDate && isoDate < minDate) return true;
  if (maxDate && isoDate > maxDate) return true;
  return false;
}

export const ThaiCalendar: React.FC<ThaiCalendarProps> = React.memo(
  ({
    selectedDate,
    viewYear,
    viewMonth,
    onChangeView,
    onSelectDate,
    onClose,
    minDate,
    maxDate,
    clearable = false,
    onClear,
    todayIso: todayIsoProp,
    className = '',
  }) => {
    const todayIso = todayIsoProp || getTodayBangkokIso();
    const todayDisabled = isDateDisabled(todayIso, minDate, maxDate);

    const gridCells = useMemo(
      () => buildCalendarMonthGrid(viewYear, viewMonth),
      [viewYear, viewMonth]
    );

    const yearOptions = useMemo(() => {
      const currentCe = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
      const minCe = minDate ? parseIsoDateParts(minDate)?.year ?? currentCe - 50 : currentCe - 50;
      const maxCe = maxDate ? parseIsoDateParts(maxDate)?.year ?? currentCe + 20 : currentCe + 20;
      const start = Math.min(minCe, viewYear - 5);
      const end = Math.max(maxCe, viewYear + 5);
      const list: number[] = [];
      for (let ce = end; ce >= start; ce--) {
        list.push(ce);
      }
      return list;
    }, [todayIso, minDate, maxDate, viewYear]);

    const [focusedDate, setFocusedDate] = useState<string>(() => {
      if (selectedDate && parseIsoDateParts(selectedDate)) return selectedDate;
      if (todayIso.startsWith(`${viewYear}-${String(viewMonth).padStart(2, '0')}`)) return todayIso;
      return `${String(viewYear).padStart(4, '0')}-${String(viewMonth).padStart(2, '0')}-01`;
    });

    const cellRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());

    useEffect(() => {
      if (selectedDate && parseIsoDateParts(selectedDate)) {
        const p = parseIsoDateParts(selectedDate)!;
        if (p.year === viewYear && p.month === viewMonth) {
          setFocusedDate(selectedDate);
          return;
        }
      }
      const prefix = `${String(viewYear).padStart(4, '0')}-${String(viewMonth).padStart(2, '0')}`;
      if (!focusedDate.startsWith(prefix)) {
        setFocusedDate(`${prefix}-01`);
      }
    }, [viewYear, viewMonth, selectedDate]);

    const goPrevMonth = () => {
      if (viewMonth === 1) onChangeView(viewYear - 1, 12);
      else onChangeView(viewYear, viewMonth - 1);
    };

    const goNextMonth = () => {
      if (viewMonth === 12) onChangeView(viewYear + 1, 1);
      else onChangeView(viewYear, viewMonth + 1);
    };

    const moveFocusByDays = (baseIso: string, delta: number) => {
      const parts = parseIsoDateParts(baseIso);
      if (!parts) return;
      const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
      dt.setUTCDate(dt.getUTCDate() + delta);
      const nextYear = dt.getUTCFullYear();
      const nextMonth = dt.getUTCMonth() + 1;
      const nextDay = dt.getUTCDate();
      const nextIso = `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`;
      if (nextYear !== viewYear || nextMonth !== viewMonth) {
        onChangeView(nextYear, nextMonth);
      }
      setFocusedDate(nextIso);
      requestAnimationFrame(() => {
        cellRefs.current.get(nextIso)?.focus();
      });
    };

    const handleGridKeyDown = (e: React.KeyboardEvent, cellIso: string) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveFocusByDays(cellIso, -1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveFocusByDays(cellIso, 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocusByDays(cellIso, -7);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocusByDays(cellIso, 7);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        goPrevMonth();
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        goNextMonth();
      } else if (e.key === 'Home') {
        e.preventDefault();
        const firstIso = `${String(viewYear).padStart(4, '0')}-${String(viewMonth).padStart(2, '0')}-01`;
        setFocusedDate(firstIso);
        requestAnimationFrame(() => cellRefs.current.get(firstIso)?.focus());
      } else if (e.key === 'End') {
        e.preventDefault();
        const lastDay = String(getDaysInMonth(viewYear, viewMonth)).padStart(2, '0');
        const lastIso = `${String(viewYear).padStart(4, '0')}-${String(viewMonth).padStart(2, '0')}-${lastDay}`;
        setFocusedDate(lastIso);
        requestAnimationFrame(() => cellRefs.current.get(lastIso)?.focus());
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!isDateDisabled(cellIso, minDate, maxDate)) {
          onSelectDate(cellIso);
        }
      }
    };

    const headingText = formatThaiMonthYear(viewYear, viewMonth);

    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label={`ปฏิทินเลือกวันที่ ${headingText}`}
        className={`w-[308px] max-w-[calc(100vw-16px)] rounded-2xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 text-[#0F172A] dark:text-slate-100 select-none ${className}`}
        style={{
          boxShadow: 'var(--mt-shadow-elevated)',
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose?.();
          }
        }}
      >
        {/* Header: Prev button, Thai month dropdown, Buddhist year dropdown, Next button */}
        <div className="flex items-center gap-1.5 mb-3">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="เดือนก่อนหน้า"
            title="เดือนก่อนหน้า"
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-[#E2E8F0] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[var(--mt-primary)] transition-colors shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex-1 flex items-center gap-1.5 min-w-0">
            <select
              aria-label="เลือกเดือนภาษาไทย"
              value={viewMonth}
              onChange={(e) => onChangeView(viewYear, Number(e.target.value))}
              className="flex-1 min-w-0 px-2 py-1.5 text-xs font-bold rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 hover:border-[var(--mt-primary)] transition-colors cursor-pointer"
            >
              {THAI_MONTHS_FULL.map((name, idx) => (
                <option key={name} value={idx + 1}>
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="เลือกปี พ.ศ."
              value={toBuddhistYear(viewYear)}
              onChange={(e) => onChangeView(fromBuddhistYear(Number(e.target.value)), viewMonth)}
              className="w-[84px] px-2 py-1.5 text-xs font-bold tabular-nums rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 hover:border-[var(--mt-primary)] transition-colors cursor-pointer shrink-0"
            >
              {yearOptions.map((ce) => (
                <option key={ce} value={toBuddhistYear(ce)}>
                  {toBuddhistYear(ce)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={goNextMonth}
            aria-label="เดือนถัดไป"
            title="เดือนถัดไป"
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-[#E2E8F0] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-[var(--mt-primary)] transition-colors shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Accessible current month-year heading */}
        <div className="sr-only" aria-live="polite">
          {headingText}
        </div>

        {/* Weekday headers: Monday first, Sat & Sun soft red */}
        <div className="grid grid-cols-7 gap-0.5 mb-1" role="row">
          {THAI_WEEKDAYS_SHORT_MON.map((wd, idx) => (
            <div
              key={wd}
              role="columnheader"
              className={`h-7 flex items-center justify-center text-[11px] font-bold ${
                idx >= 5
                  ? 'text-red-500 dark:text-red-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {wd}
            </div>
          ))}
        </div>

        {/* 6x7 day grid */}
        <div className="grid grid-cols-7 gap-0.5" role="grid" aria-label={headingText}>
          {gridCells.map((cell) => {
            const isSelected = selectedDate === cell.isoDate;
            const isToday = todayIso === cell.isoDate;
            const disabled = isDateDisabled(cell.isoDate, minDate, maxDate);
            const isTabTarget = focusedDate === cell.isoDate;

            let stateClass = '';
            if (isSelected) {
              stateClass =
                'bg-[#2563EB] text-white font-bold shadow-xs hover:bg-[#1D4ED8]';
            } else if (disabled) {
              stateClass =
                'opacity-35 cursor-not-allowed line-through text-slate-400 dark:text-slate-600';
            } else if (!cell.isCurrentMonth) {
              stateClass = cell.isWeekend
                ? 'text-red-300 dark:text-red-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                : 'text-slate-300 dark:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800';
            } else if (cell.isWeekend) {
              stateClass =
                'text-red-500 dark:text-red-400 font-medium hover:bg-red-50 dark:hover:bg-red-950/40';
            } else {
              stateClass =
                'text-[#0F172A] dark:text-slate-100 font-medium hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-[#2563EB] dark:hover:text-blue-300';
            }

            const todayRing =
              isToday && !isSelected
                ? 'ring-1.5 ring-[#2563EB] dark:ring-blue-400 font-bold'
                : '';

            return (
              <button
                key={cell.isoDate}
                ref={(el) => {
                  cellRefs.current.set(cell.isoDate, el);
                }}
                type="button"
                role="gridcell"
                tabIndex={isTabTarget ? 0 : -1}
                disabled={disabled}
                aria-selected={isSelected}
                aria-current={isToday ? 'date' : undefined}
                aria-label={formatThaiDateFull(cell.isoDate)}
                data-iso={cell.isoDate}
                onClick={() => {
                  if (!disabled) onSelectDate(cell.isoDate);
                }}
                onKeyDown={(e) => handleGridKeyDown(e, cell.isoDate)}
                className={`h-9 w-full rounded-lg text-xs tabular-nums flex items-center justify-center transition-colors duration-100 ${stateClass} ${todayRing}`}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        {/* Footer actions: Today & optional Clear */}
        <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-[#E2E8F0] dark:border-slate-800">
          <button
            type="button"
            disabled={todayDisabled}
            onClick={() => {
              if (!todayDisabled) {
                const p = parseIsoDateParts(todayIso);
                if (p) onChangeView(p.year, p.month);
                onSelectDate(todayIso);
              }
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#2563EB] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            วันนี้ ({formatThaiDateFull(todayIso)})
          </button>

          {clearable && onClear && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              ล้างวันที่
            </button>
          )}
        </div>
      </div>
    );
  }
);

ThaiCalendar.displayName = 'ThaiCalendar';
