import { fromBuddhistYear, toBuddhistYear } from './finance';

export const BANGKOK_TIMEZONE = 'Asia/Bangkok';

export const THAI_MONTHS_FULL = [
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
] as const;

export const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

/** Monday-first short Thai weekday headers (จ. - อา.) */
export const THAI_WEEKDAYS_SHORT_MON = [
  'จ.',
  'อ.',
  'พ.',
  'พฤ.',
  'ศ.',
  'ส.',
  'อา.',
] as const;

export type ThaiDateDisplayFormat = 'full' | 'short' | 'compact';

export type ThaiDateRangePresetId =
  | 'TODAY'
  | 'YESTERDAY'
  | 'LAST_7_DAYS'
  | 'LAST_30_DAYS'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_YEAR'
  | 'CUSTOM';

export interface ThaiDateRangePresetOption {
  id: ThaiDateRangePresetId;
  label: string;
}

export const THAI_DATE_RANGE_PRESETS: readonly ThaiDateRangePresetOption[] = [
  { id: 'TODAY', label: 'วันนี้' },
  { id: 'YESTERDAY', label: 'เมื่อวาน' },
  { id: 'LAST_7_DAYS', label: '7 วันล่าสุด' },
  { id: 'LAST_30_DAYS', label: '30 วันล่าสุด' },
  { id: 'THIS_MONTH', label: 'เดือนนี้' },
  { id: 'LAST_MONTH', label: 'เดือนที่แล้ว' },
  { id: 'THIS_YEAR', label: 'ปีนี้' },
  { id: 'CUSTOM', label: 'กำหนดช่วงวันที่เอง' },
] as const;

export interface IsoDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface CalendarGridCell {
  isoDate: string;
  year: number;
  month: number; // 1..12
  day: number;
  isCurrentMonth: boolean;
  dayOfWeekMon0: number; // 0=Mon .. 5=Sat, 6=Sun
  isWeekend: boolean;
}

export { fromBuddhistYear, toBuddhistYear };

export function isLeapYear(ceYear: number): boolean {
  return (ceYear % 4 === 0 && ceYear % 100 !== 0) || ceYear % 400 === 0;
}

export function getDaysInMonth(ceYear: number, month1To12: number): number {
  if (month1To12 < 1 || month1To12 > 12) return 0;
  if (month1To12 === 2) return isLeapYear(ceYear) ? 29 : 28;
  if (month1To12 === 4 || month1To12 === 6 || month1To12 === 9 || month1To12 === 11) return 30;
  return 31;
}

export function formatIsoDateParts(year: number, month1To12: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month1To12).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIsoDateParts(isoDate: string | null | undefined): IsoDateParts | null {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1000 || year > 2500) return null;
  if (month < 1 || month > 12) return null;
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

export function isValidIsoDate(isoDate: string | null | undefined): boolean {
  return parseIsoDateParts(isoDate) !== null;
}

export function isValidIsoMonth(isoMonth: string | null | undefined): boolean {
  if (!isoMonth || typeof isoMonth !== 'string') return false;
  const match = /^(\d{4})-(\d{2})$/.exec(isoMonth.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return year >= 1000 && year <= 2500 && month >= 1 && month <= 12;
}

/**
 * Returns today's date in Asia/Bangkok as YYYY-MM-DD (Gregorian CE) without timezone shifting.
 */
export function getTodayBangkokIso(now: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: BANGKOK_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const formatted = formatter.format(now);
    if (isValidIsoDate(formatted)) return formatted;
  } catch {
    // Fallback below if Intl timeZone is unavailable
  }
  return formatIsoDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getTodayBangkokMonth(now: Date = new Date()): string {
  return getTodayBangkokIso(now).slice(0, 7);
}

/**
 * Add/subtract days purely on Gregorian calendar parts using UTC noon to avoid DST/timezone shifts.
 */
export function addDaysToIso(isoDate: string, deltaDays: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return formatIsoDateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Returns 0 for Monday .. 6 for Sunday, computed purely in UTC to avoid local timezone shifts.
 */
export function getMondayFirstWeekday(ceYear: number, month1To12: number, day: number): number {
  const jsDay = new Date(Date.UTC(ceYear, month1To12 - 1, day, 12, 0, 0)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

export function formatThaiDateFull(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const parts = parseIsoDateParts(isoDate.slice(0, 10));
  if (!parts) return String(isoDate);
  return `${parts.day} ${THAI_MONTHS_FULL[parts.month - 1]} ${toBuddhistYear(parts.year)}`;
}

export function formatThaiDateShortMonth(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const parts = parseIsoDateParts(isoDate.slice(0, 10));
  if (!parts) return String(isoDate);
  return `${parts.day} ${THAI_MONTHS_SHORT[parts.month - 1]} ${toBuddhistYear(parts.year)}`;
}

/** Compact table date format: DD/MM/BBBB using Arabic digits (e.g. 24/12/2569) */
export function formatThaiDateCompact(isoDate: string | null | undefined): string {
  if (!isoDate) return '-';
  const parts = parseIsoDateParts(isoDate.slice(0, 10));
  if (!parts) return String(isoDate);
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${toBuddhistYear(parts.year)}`;
}

export function formatThaiDate(
  isoDate: string | null | undefined,
  displayFormat: ThaiDateDisplayFormat = 'full'
): string {
  if (!isoDate) return '';
  if (displayFormat === 'compact') return formatThaiDateCompact(isoDate);
  if (displayFormat === 'short') return formatThaiDateShortMonth(isoDate);
  return formatThaiDateFull(isoDate);
}

export function formatThaiMonthYear(ceYear: number, month1To12: number): string {
  if (month1To12 < 1 || month1To12 > 12) return '';
  return `${THAI_MONTHS_FULL[month1To12 - 1]} ${toBuddhistYear(ceYear)}`;
}

export function formatThaiPeriodFull(isoMonth: string | null | undefined): string {
  if (!isoMonth) return '';
  const match = /^(\d{4})-(\d{2})$/.exec(isoMonth.trim());
  if (!match) return isoMonth;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return isoMonth;
  return formatThaiMonthYear(year, month);
}

/**
 * Formats an ISO timestamp into Asia/Bangkok date & time using Buddhist Era and Arabic digits.
 */
export function formatThaiTimestampBangkok(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return '-';
  const dateObj = new Date(isoTimestamp);
  if (Number.isNaN(dateObj.getTime())) {
    const datePart = isoTimestamp.slice(0, 10);
    const timePart = isoTimestamp.slice(11, 19);
    const formattedDate = formatThaiDateFull(datePart);
    return formattedDate ? `${formattedDate}${timePart ? ` เวลา ${timePart} น.` : ''}` : isoTimestamp;
  }
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: BANGKOK_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(dateObj);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const year = Number(get('year'));
    const month = Number(get('month'));
    const day = Number(get('day'));
    const hh = get('hour');
    const mm = get('minute');
    const ss = get('second');
    if (year && month >= 1 && month <= 12 && day) {
      return `${day} ${THAI_MONTHS_FULL[month - 1]} ${toBuddhistYear(year)} เวลา ${hh}:${mm}:${ss} น.`;
    }
  } catch {
    // Fallback below
  }
  const fallbackDate = isoTimestamp.slice(0, 10);
  const fallbackTime = isoTimestamp.slice(11, 19);
  return `${formatThaiDateFull(fallbackDate)}${fallbackTime ? ` เวลา ${fallbackTime} น.` : ''}`;
}

export type ParseThaiManualDateResult =
  | { ok: true; isoDate: string }
  | { ok: false; error: string };

/**
 * Parses manual Thai date input strictly without silently changing invalid dates.
 * Accepted formats:
 * - DD/MM/BBBB (also accepts `-` or `.` separators) where BBBB is Buddhist Era (พ.ศ., e.g. 24/12/2569)
 * - YYYY-MM-DD strict Gregorian ISO (for pasting from DB/spreadsheet exports)
 */
export function parseThaiManualDateInput(raw: string): ParseThaiManualDateResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'กรุณาระบุวันที่' };
  }

  // Allow explicit Gregorian ISO paste: YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month < 1 || month > 12) {
      return { ok: false, error: 'เดือนต้องอยู่ระหว่าง 1 ถึง 12' };
    }
    const maxDay = getDaysInMonth(year, month);
    if (day < 1 || day > maxDay) {
      return {
        ok: false,
        error: `วันที่ไม่มีอยู่จริง (${THAI_MONTHS_FULL[month - 1]} ${toBuddhistYear(year)} มี ${maxDay} วัน)`,
      };
    }
    if (year < 1800 || year > 2200) {
      return { ok: false, error: 'ปีไม่ถูกต้อง กรุณาระบุปี พ.ศ. เช่น 24/12/2569' };
    }
    return { ok: true, isoDate: formatIsoDateParts(year, month, day) };
  }

  // DD/MM/BBBB (Buddhist Era)
  const dmMatch = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(trimmed);
  if (!dmMatch) {
    return {
      ok: false,
      error: 'รูปแบบวันที่ไม่ถูกต้อง กรุณาใช้ วว/ดด/พ.ศ. เช่น 24/12/2569',
    };
  }

  const day = Number(dmMatch[1]);
  const month = Number(dmMatch[2]);
  const enteredYear = Number(dmMatch[3]);

  if (month < 1 || month > 12) {
    return { ok: false, error: 'เดือนต้องอยู่ระหว่าง 01 ถึง 12' };
  }

  // Require Buddhist Era year for DD/MM/YYYY — do NOT silently convert CE year without telling user
  if (enteredYear < 2343 || enteredYear > 2743) {
    const hintBe = enteredYear >= 1800 && enteredYear <= 2200 ? toBuddhistYear(enteredYear) : 2569;
    return {
      ok: false,
      error: `กรุณาระบุปีเป็น พ.ศ. 4 หลัก (เช่น ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${hintBe})`,
    };
  }

  const ceYear = fromBuddhistYear(enteredYear);
  const maxDay = getDaysInMonth(ceYear, month);
  if (day < 1 || day > maxDay) {
    return {
      ok: false,
      error: `วันที่ไม่มีอยู่จริง (${THAI_MONTHS_FULL[month - 1]} ${enteredYear} มี ${maxDay} วัน)`,
    };
  }

  return { ok: true, isoDate: formatIsoDateParts(ceYear, month, day) };
}

export interface DateValidationOptions {
  required?: boolean;
  minDate?: string;
  maxDate?: string;
  label?: string;
}

export function validateThaiDate(
  isoDate: string | null | undefined,
  opts: DateValidationOptions = {}
): string | null {
  const { required = false, minDate, maxDate, label = 'วันที่' } = opts;
  const trimmed = (isoDate || '').trim();
  if (!trimmed) {
    return required ? `กรุณาระบุ${label}` : null;
  }
  if (!isValidIsoDate(trimmed)) {
    return `${label}ไม่ถูกต้อง กรุณาเลือกหรือกรอกในรูปแบบ วว/ดด/พ.ศ.`;
  }
  if (minDate && isValidIsoDate(minDate) && trimmed < minDate) {
    return `${label}ต้องไม่น้อยกว่า ${formatThaiDateFull(minDate)}`;
  }
  if (maxDate && isValidIsoDate(maxDate) && trimmed > maxDate) {
    return `${label}ต้องไม่เกิน ${formatThaiDateFull(maxDate)}`;
  }
  return null;
}

export function validateThaiDateRange(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
  opts: { required?: boolean; minDate?: string; maxDate?: string } = {}
): { startError: string | null; endError: string | null; rangeError: string | null; valid: boolean } {
  const startError = validateThaiDate(startIso, {
    required: opts.required,
    minDate: opts.minDate,
    maxDate: opts.maxDate,
    label: 'วันเริ่มต้น',
  });
  const endError = validateThaiDate(endIso, {
    required: opts.required,
    minDate: opts.minDate,
    maxDate: opts.maxDate,
    label: 'วันสิ้นสุด',
  });
  let rangeError: string | null = null;
  if (!startError && !endError && startIso && endIso && startIso > endIso) {
    rangeError = 'วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด';
  }
  return {
    startError,
    endError,
    rangeError,
    valid: !startError && !endError && !rangeError,
  };
}

/**
 * Generates a fixed 42-cell (6-week, Monday-first) calendar grid for the given CE year & month (1..12).
 */
export function buildCalendarMonthGrid(ceYear: number, month1To12: number): CalendarGridCell[] {
  const firstDow = getMondayFirstWeekday(ceYear, month1To12, 1); // 0=Mon..6=Sun
  const daysInMonth = getDaysInMonth(ceYear, month1To12);

  const prevYear = month1To12 === 1 ? ceYear - 1 : ceYear;
  const prevMonth = month1To12 === 1 ? 12 : month1To12 - 1;
  const daysInPrevMonth = getDaysInMonth(prevYear, prevMonth);

  const nextYear = month1To12 === 12 ? ceYear + 1 : ceYear;
  const nextMonth = month1To12 === 12 ? 1 : month1To12 + 1;

  const cells: CalendarGridCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dayOfWeekMon0 = i % 7;
    const isWeekend = dayOfWeekMon0 === 5 || dayOfWeekMon0 === 6;

    if (i < firstDow) {
      const day = daysInPrevMonth - (firstDow - 1 - i);
      cells.push({
        isoDate: formatIsoDateParts(prevYear, prevMonth, day),
        year: prevYear,
        month: prevMonth,
        day,
        isCurrentMonth: false,
        dayOfWeekMon0,
        isWeekend,
      });
    } else if (i < firstDow + daysInMonth) {
      const day = i - firstDow + 1;
      cells.push({
        isoDate: formatIsoDateParts(ceYear, month1To12, day),
        year: ceYear,
        month: month1To12,
        day,
        isCurrentMonth: true,
        dayOfWeekMon0,
        isWeekend,
      });
    } else {
      const day = i - (firstDow + daysInMonth) + 1;
      cells.push({
        isoDate: formatIsoDateParts(nextYear, nextMonth, day),
        year: nextYear,
        month: nextMonth,
        day,
        isCurrentMonth: false,
        dayOfWeekMon0,
        isWeekend,
      });
    }
  }

  return cells;
}

export function resolveThaiDateRangePreset(
  preset: ThaiDateRangePresetId,
  referenceToday: string = getTodayBangkokIso(),
  customStart = '',
  customEnd = ''
): { startDate: string; endDate: string } {
  const parts = parseIsoDateParts(referenceToday) || parseIsoDateParts(getTodayBangkokIso())!;
  const todayIso = formatIsoDateParts(parts.year, parts.month, parts.day);

  switch (preset) {
    case 'TODAY':
      return { startDate: todayIso, endDate: todayIso };
    case 'YESTERDAY': {
      const y = addDaysToIso(todayIso, -1);
      return { startDate: y, endDate: y };
    }
    case 'LAST_7_DAYS':
      return { startDate: addDaysToIso(todayIso, -6), endDate: todayIso };
    case 'LAST_30_DAYS':
      return { startDate: addDaysToIso(todayIso, -29), endDate: todayIso };
    case 'THIS_MONTH':
      return {
        startDate: formatIsoDateParts(parts.year, parts.month, 1),
        endDate: formatIsoDateParts(parts.year, parts.month, getDaysInMonth(parts.year, parts.month)),
      };
    case 'LAST_MONTH': {
      const prevYear = parts.month === 1 ? parts.year - 1 : parts.year;
      const prevMonth = parts.month === 1 ? 12 : parts.month - 1;
      return {
        startDate: formatIsoDateParts(prevYear, prevMonth, 1),
        endDate: formatIsoDateParts(prevYear, prevMonth, getDaysInMonth(prevYear, prevMonth)),
      };
    }
    case 'THIS_YEAR':
      return {
        startDate: formatIsoDateParts(parts.year, 1, 1),
        endDate: formatIsoDateParts(parts.year, 12, 31),
      };
    case 'CUSTOM':
    default:
      return { startDate: customStart, endDate: customEnd };
  }
}

export function detectMatchingDateRangePreset(
  startDate: string,
  endDate: string,
  referenceToday: string = getTodayBangkokIso()
): ThaiDateRangePresetId {
  if (!startDate || !endDate) return 'CUSTOM';
  for (const opt of THAI_DATE_RANGE_PRESETS) {
    if (opt.id === 'CUSTOM') continue;
    const range = resolveThaiDateRangePreset(opt.id, referenceToday);
    if (range.startDate === startDate && range.endDate === endDate) {
      return opt.id;
    }
  }
  return 'CUSTOM';
}
