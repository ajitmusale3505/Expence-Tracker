import type { DashboardRangePreset, DateFormat, RecurrenceInterval } from './constants.js';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidDateString(value: string): boolean {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidMonthString(value: string): boolean {
  return MONTH_RE.test(value);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getTodayInTimeZone(timeZone = 'Asia/Kolkata', now = new Date()): string {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'Asia/Kolkata';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getCurrentMonthInTimeZone(timeZone = 'Asia/Kolkata', now = new Date()): string {
  return getTodayInTimeZone(timeZone, now).slice(0, 7);
}

function parseUtcDate(dateStr: string): Date {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid YYYY-MM-DD date: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseUtcDate(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDate(dt);
}

export function addMonths(dateStr: string, months: number): string {
  const dt = parseUtcDate(dateStr);
  const origDay = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + months);
  const lastDayOfTargetMonth = new Date(
    Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)
  ).getUTCDate();
  dt.setUTCDate(Math.min(origDay, lastDayOfTargetMonth));
  return formatUtcDate(dt);
}

export function addYears(dateStr: string, years: number): string {
  return addMonths(dateStr, years * 12);
}

export function advanceByRecurrence(dateStr: string, interval: RecurrenceInterval): string {
  switch (interval) {
    case 'weekly':
      return addDays(dateStr, 7);
    case 'monthly':
      return addMonths(dateStr, 1);
    case 'yearly':
      return addYears(dateStr, 1);
  }
}

export function diffCalendarDaysInclusive(from: string, to: string): number {
  const start = parseUtcDate(from).getTime();
  const end = parseUtcDate(to).getTime();
  if (end < start) return 0;
  return Math.floor((end - start) / 86_400_000) + 1;
}

export function enumerateDateRange(from: string, to: string): string[] {
  const count = diffCalendarDaysInclusive(from, to);
  const days: string[] = [];
  for (let i = 0; i < count; i++) {
    days.push(addDays(from, i));
  }
  return days;
}

export function getMonthRange(monthStr: string): { from: string; to: string } {
  if (!isValidMonthString(monthStr)) {
    throw new Error(`Invalid YYYY-MM month: ${monthStr}`);
  }
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return {
    from: `${monthStr}-01`,
    to: `${monthStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function shiftMonth(monthStr: string, deltaMonths: number): string {
  return addMonths(`${monthStr}-01`, deltaMonths).slice(0, 7);
}

export interface ResolvedPeriod {
  preset: DashboardRangePreset;
  from: string;
  to: string;
  elapsedDays: number;
  totalDays: number;
  previousFrom: string;
  previousTo: string;
}

export function resolvePeriodRange(
  preset: DashboardRangePreset,
  timeZone = 'Asia/Kolkata',
  customFrom?: string,
  customTo?: string,
  now = new Date()
): ResolvedPeriod {
  const today = getTodayInTimeZone(timeZone, now);

  let from: string;
  let to: string;
  let previousFrom: string;
  let previousTo: string;

  if (preset === 'today') {
    from = today;
    to = today;
    previousFrom = addDays(today, -1);
    previousTo = previousFrom;
  } else if (preset === '7d') {
    to = today;
    from = addDays(today, -6);
    previousTo = addDays(from, -1);
    previousFrom = addDays(previousTo, -6);
  } else if (preset === 'this_month') {
    const thisMonth = today.slice(0, 7);
    const range = getMonthRange(thisMonth);
    from = range.from;
    to = range.to;
    const prevRange = getMonthRange(shiftMonth(thisMonth, -1));
    previousFrom = prevRange.from;
    previousTo = prevRange.to;
  } else if (preset === 'last_month') {
    const prevMonth = shiftMonth(today.slice(0, 7), -1);
    const range = getMonthRange(prevMonth);
    from = range.from;
    to = range.to;
    const beforeRange = getMonthRange(shiftMonth(prevMonth, -1));
    previousFrom = beforeRange.from;
    previousTo = beforeRange.to;
  } else {
    if (!customFrom || !customTo || !isValidDateString(customFrom) || !isValidDateString(customTo)) {
      throw new Error('Custom range requires valid from and to dates (YYYY-MM-DD).');
    }
    if (customFrom > customTo) {
      throw new Error('Start date must be on or before end date.');
    }
    from = customFrom;
    to = customTo;
    const spanDays = diffCalendarDaysInclusive(from, to);
    previousTo = addDays(from, -1);
    previousFrom = addDays(previousTo, -(spanDays - 1));
  }

  const totalDays = diffCalendarDaysInclusive(from, to);
  const effectiveElapsedEnd = to > today ? today : to;
  const elapsedDays = from > today ? 0 : diffCalendarDaysInclusive(from, effectiveElapsedEnd);

  return {
    preset,
    from,
    to,
    elapsedDays,
    totalDays,
    previousFrom,
    previousTo,
  };
}

export function formatDisplayDate(dateStr: string, format: DateFormat = 'DD/MM/YYYY'): string {
  if (!isValidDateString(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-');
  switch (format) {
    case 'DD/MM/YYYY':
      return `${d}/${m}/${y}`;
    case 'MM/DD/YYYY':
      return `${m}/${d}/${y}`;
    case 'YYYY-MM-DD':
      return dateStr;
  }
}
