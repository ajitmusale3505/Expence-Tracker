import { describe, expect, it } from 'vitest';
import {
  formatMinorCurrency,
  minorToMajorNumber,
  parseMajorToMinor,
  sumMinorSafe,
} from '../money.js';
import {
  advanceByRecurrence,
  diffCalendarDaysInclusive,
  isValidDateString,
  resolvePeriodRange,
} from '../dates.js';

describe('money utilities', () => {
  it('parses decimal amounts to minor units without floating point drift', () => {
    expect(parseMajorToMinor('19.99', 'INR')).toBe(1999);
    expect(parseMajorToMinor('1,250.5', 'INR')).toBe(125050);
    expect(parseMajorToMinor(100, 'INR')).toBe(10000);
    expect(minorToMajorNumber(1999, 'INR')).toBe(19.99);
    expect(formatMinorCurrency(123456, 'INR')).toContain('1,234.56');
  });

  it('rejects zero, negative, non-numeric, and overly precise amounts', () => {
    expect(() => parseMajorToMinor('0', 'INR')).toThrow();
    expect(() => parseMajorToMinor('-10', 'INR')).toThrow();
    expect(() => parseMajorToMinor('abc', 'INR')).toThrow();
    expect(() => parseMajorToMinor('12.345', 'INR')).toThrow();
  });

  it('sums mixed numbers and bigints safely', () => {
    expect(sumMinorSafe([1000n, 2500, 350n])).toBe(3850);
  });
});

describe('date and timezone utilities', () => {
  it('validates real calendar dates', () => {
    expect(isValidDateString('2026-02-28')).toBe(true);
    expect(isValidDateString('2026-02-29')).toBe(false);
    expect(isValidDateString('2024-02-29')).toBe(true);
  });

  it('resolves Asia/Kolkata period boundaries cleanly around midnight UTC', () => {
    // 2026-11-30T20:00:00Z is 2026-12-01 01:30 IST
    const now = new Date('2026-11-30T20:00:00.000Z');
    const period = resolvePeriodRange('this_month', 'Asia/Kolkata', undefined, undefined, now);
    expect(period.from).toBe('2026-12-01');
    expect(period.to).toBe('2026-12-31');
    expect(period.elapsedDays).toBe(1);
    expect(period.previousFrom).toBe('2026-11-01');
    expect(period.previousTo).toBe('2026-11-30');
  });

  it('advances recurrence dates with month-end clamping', () => {
    expect(advanceByRecurrence('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(advanceByRecurrence('2026-11-28', 'weekly')).toBe('2026-12-05');
    expect(diffCalendarDaysInclusive('2026-11-01', '2026-11-30')).toBe(30);
  });
});
