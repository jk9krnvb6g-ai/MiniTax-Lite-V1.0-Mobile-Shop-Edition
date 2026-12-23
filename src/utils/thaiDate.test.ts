import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  addDaysToIso,
  buildCalendarMonthGrid,
  detectMatchingDateRangePreset,
  formatThaiDate,
  formatThaiDateCompact,
  formatThaiDateFull,
  formatThaiDateShortMonth,
  formatThaiMonthYear,
  formatThaiPeriodFull,
  formatThaiTimestampBangkok,
  fromBuddhistYear,
  getDaysInMonth,
  getMondayFirstWeekday,
  getTodayBangkokIso,
  isLeapYear,
  isValidIsoDate,
  isValidIsoMonth,
  parseThaiManualDateInput,
  resolveThaiDateRangePreset,
  THAI_DATE_RANGE_PRESETS,
  THAI_WEEKDAYS_SHORT_MON,
  toBuddhistYear,
  validateThaiDate,
  validateThaiDateRange,
} from './thaiDate';

test('Thai Date Formatting: full, compact, short, and calendar heading with Arabic digits & BE year', () => {
  assert.equal(formatThaiDateFull('2026-12-24'), '24 ธันวาคม 2569');
  assert.equal(formatThaiDateCompact('2026-12-24'), '24/12/2569');
  assert.equal(formatThaiDateShortMonth('2026-12-24'), '24 ธ.ค. 2569');
  assert.equal(formatThaiDate('2026-01-05', 'full'), '5 มกราคม 2569');
  assert.equal(formatThaiDate('2026-01-05', 'compact'), '05/01/2569');
  assert.equal(formatThaiMonthYear(2026, 12), 'ธันวาคม 2569');
  assert.equal(formatThaiPeriodFull('2026-11'), 'พฤศจิกายน 2569');
  assert.equal(toBuddhistYear(2026), 2569);
  assert.equal(fromBuddhistYear(2569), 2026);
  // Arabic digits only (no Thai numerals ๐-๙)
  assert.equal(/[๐-๙]/.test(formatThaiDateFull('2026-12-24')), false);
  assert.equal(/[๐-๙]/.test(formatThaiDateCompact('2026-12-24')), false);
});

test('Manual Thai Date Input: parses DD/MM/BBBB and strict ISO without silent auto-correction', () => {
  assert.deepEqual(parseThaiManualDateInput('24/12/2569'), { ok: true, isoDate: '2026-12-24' });
  assert.deepEqual(parseThaiManualDateInput('5/1/2569'), { ok: true, isoDate: '2026-01-05' });
  assert.deepEqual(parseThaiManualDateInput('24-12-2569'), { ok: true, isoDate: '2026-12-24' });
  assert.deepEqual(parseThaiManualDateInput('2026-12-24'), { ok: true, isoDate: '2026-12-24' });

  // Rejects CE year in DD/MM/YYYY with Thai guidance instead of silently converting
  const ceInDm = parseThaiManualDateInput('24/12/2026');
  assert.equal(ceInDm.ok, false);
  if (!ceInDm.ok) assert.ok(ceInDm.error.includes('2569'));

  // Rejects nonexistent calendar dates
  assert.equal(parseThaiManualDateInput('29/02/2569').ok, false);
  assert.equal(parseThaiManualDateInput('31/04/2569').ok, false);
  assert.equal(parseThaiManualDateInput('32/01/2569').ok, false);
  assert.equal(parseThaiManualDateInput('10/13/2569').ok, false);
  assert.equal(parseThaiManualDateInput('abc').ok, false);
  assert.equal(parseThaiManualDateInput('').ok, false);
});

test('Leap Year & Month Day Count: handles Gregorian 4/100/400 rules accurately', () => {
  assert.equal(isLeapYear(2024), true); // พ.ศ. 2567
  assert.equal(isLeapYear(2026), false); // พ.ศ. 2569
  assert.equal(isLeapYear(2028), true); // พ.ศ. 2571
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2000), true);

  assert.equal(getDaysInMonth(2024, 2), 29);
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.equal(getDaysInMonth(2026, 4), 30);
  assert.equal(getDaysInMonth(2026, 12), 31);

  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2026-04-31'), false);
  assert.equal(isValidIsoMonth('2026-12'), true);
  assert.equal(isValidIsoMonth('2026-13'), false);

  assert.deepEqual(parseThaiManualDateInput('29/02/2567'), { ok: true, isoDate: '2024-02-29' });
  assert.deepEqual(parseThaiManualDateInput('29/02/2571'), { ok: true, isoDate: '2028-02-29' });
});

test('Validation: required, minDate, maxDate, and start/end date range', () => {
  assert.ok(validateThaiDate('', { required: true }));
  assert.equal(validateThaiDate('', { required: false }), null);
  assert.ok(validateThaiDate('2026-12-01', { minDate: '2026-12-10' }));
  assert.ok(validateThaiDate('2026-12-25', { maxDate: '2026-12-20' }));
  assert.equal(
    validateThaiDate('2026-12-15', { minDate: '2026-12-10', maxDate: '2026-12-20' }),
    null
  );

  const badRange = validateThaiDateRange('2026-12-25', '2026-12-20');
  assert.equal(badRange.valid, false);
  assert.ok(badRange.rangeError?.includes('วันเริ่มต้นต้องไม่มากกว่าวันสิ้นสุด'));

  const okRange = validateThaiDateRange('2026-12-20', '2026-12-25');
  assert.equal(okRange.valid, true);
  assert.equal(okRange.rangeError, null);
});

test('Calendar Grid: Monday-first (จ.-อา.), 42 cells, Dec 2026 starts on Tuesday, weekends flagged', () => {
  assert.deepEqual([...THAI_WEEKDAYS_SHORT_MON], ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.']);
  // 2026-12-01 is Tuesday (Mon=0, Tue=1)
  assert.equal(getMondayFirstWeekday(2026, 12, 1), 1);

  const grid = buildCalendarMonthGrid(2026, 12);
  assert.equal(grid.length, 42);
  assert.equal(grid[0].isoDate, '2026-11-30'); // Mon of leading week
  assert.equal(grid[0].isCurrentMonth, false);
  assert.equal(grid[1].isoDate, '2026-12-01');
  assert.equal(grid[1].isCurrentMonth, true);
  assert.equal(grid[5].isWeekend, true); // Sat 2026-12-05
  assert.equal(grid[6].isWeekend, true); // Sun 2026-12-06
  assert.equal(grid[4].isWeekend, false); // Fri 2026-12-04
});

test('Date Range Presets: all 8 Thai presets resolve deterministically without timezone shift', () => {
  assert.equal(THAI_DATE_RANGE_PRESETS.length, 8);
  const ref = '2026-12-23';

  assert.deepEqual(resolveThaiDateRangePreset('TODAY', ref), { startDate: '2026-12-23', endDate: '2026-12-23' });
  assert.deepEqual(resolveThaiDateRangePreset('YESTERDAY', ref), { startDate: '2026-12-22', endDate: '2026-12-22' });
  assert.deepEqual(resolveThaiDateRangePreset('LAST_7_DAYS', ref), { startDate: '2026-12-17', endDate: '2026-12-23' });
  assert.deepEqual(resolveThaiDateRangePreset('LAST_30_DAYS', ref), { startDate: '2026-11-24', endDate: '2026-12-23' });
  assert.deepEqual(resolveThaiDateRangePreset('THIS_MONTH', ref), { startDate: '2026-12-01', endDate: '2026-12-31' });
  assert.deepEqual(resolveThaiDateRangePreset('LAST_MONTH', ref), { startDate: '2026-11-01', endDate: '2026-11-30' });
  assert.deepEqual(resolveThaiDateRangePreset('THIS_YEAR', ref), { startDate: '2026-01-01', endDate: '2026-12-31' });
  assert.deepEqual(detectMatchingDateRangePreset('2026-12-17', '2026-12-23', ref), 'LAST_7_DAYS');
  assert.equal(addDaysToIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToIso('2024-02-28', 1), '2024-02-29');
});

test('Timezone Safety: Asia/Bangkok conversion prevents off-by-one day shift around UTC midnight', () => {
  // 2026-12-23T18:00:00Z is 2026-12-24 01:00:00 in Asia/Bangkok (UTC+7)
  const bangkokIso = getTodayBangkokIso(new Date('2026-12-23T18:00:00.000Z'));
  assert.equal(bangkokIso, '2026-12-24');

  const formattedTs = formatThaiTimestampBangkok('2026-12-23T18:00:00.000Z');
  assert.ok(formattedTs.includes('24 ธันวาคม 2569'), `Expected 24 ธันวาคม 2569, got: ${formattedTs}`);
  assert.ok(formattedTs.includes('01:00:00'), `Expected 01:00:00, got: ${formattedTs}`);
});

test('Application-wide Guard: zero native HTML date/month inputs remain in src/components', () => {
  const componentsDir = path.join(process.cwd(), 'src', 'components');
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });

  const violations: string[] = [];
  for (const file of walk(componentsDir)) {
    if (!/\.(tsx|ts)$/.test(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    // Match JSX attribute type="date" or type="month" (ignore comments)
    const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/type\s*=\s*["'](date|month|datetime-local|week)["']/.test(stripped)) {
      violations.push(path.relative(process.cwd(), file));
    }
  }
  assert.deepEqual(violations, [], `Found native date inputs in: ${violations.join(', ')}`);
});
