/**
 * Event dates and the wheel's weeks (7-day blocks from Jan 1) must not depend on
 * the timezone or on daylight saving time, and the year's last days need a week.
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  getWeekNumber,
  getWeekStartDate,
  getWeekEndDate,
  parseEventDate,
  isAllDayDate,
  mapGoogleCalendarEvent,
} from '../date';

/** Run in a timezone and check that it took effect, so a test can't pass by running in UTC. */
const inZone = (zone: string, offsetOn: [Date, number]): void => {
  vi.stubEnv('TZ', zone);
  expect(offsetOn[0].getTimezoneOffset()).toBe(offsetOn[1]);
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the last days of the year', () => {
  it('puts Dec 24-31 in the last week (51)', () => {
    expect(getWeekNumber(new Date(2026, 11, 23))).toBe(50);
    expect(getWeekNumber(new Date(2026, 11, 24))).toBe(51);
    expect(getWeekNumber(new Date(2026, 11, 31, 23, 30))).toBe(51);
  });

  it('puts Dec 30 and 31 of a leap year in the last week', () => {
    expect(getWeekNumber(new Date(2028, 11, 30))).toBe(51);
    expect(getWeekNumber(new Date(2028, 11, 31))).toBe(51);
  });

  it('ends the last week on Dec 31', () => {
    expect(getWeekStartDate(51, 2026)).toEqual(new Date(2026, 11, 24));
    expect(getWeekEndDate(51, 2026)).toEqual(new Date(2026, 11, 31));
    expect(getWeekEndDate(51, 2028)).toEqual(new Date(2028, 11, 31));
    expect(getWeekEndDate(50, 2026)).toEqual(new Date(2026, 11, 23));
  });
});

describe('daylight saving time', () => {
  it('does not move a midnight after the spring change into the week before (New York)', () => {
    inZone('America/New_York', [new Date(2026, 3, 2), 240]);
    // Apr 2 2026 is day 91 of the year: the first day of week 13.
    expect(getWeekNumber(new Date(2026, 3, 2))).toBe(13);
    expect(getWeekStartDate(13, 2026)).toEqual(new Date(2026, 3, 2));
  });

  it('keeps week start dates on their day after DST ends (Sydney)', () => {
    inZone('Australia/Sydney', [new Date(2026, 4, 21), -600]);
    // Jan 1 + 140 days = May 21; 24-hour steps from Jan 1 (AEDT) land on May 20, 23:00 (AEST).
    const start = getWeekStartDate(20, 2026);
    expect([start.getMonth(), start.getDate(), start.getHours()]).toEqual([4, 21, 0]);
    const end = getWeekEndDate(20, 2026);
    expect([end.getMonth(), end.getDate()]).toEqual([4, 27]);
  });
});

describe('all-day events', () => {
  it('reads a bare date as that local day, west of UTC too', () => {
    inZone('America/New_York', [new Date(2026, 2, 12), 240]);
    const d = parseEventDate('2026-03-12');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 12, 0]);
    expect(mapGoogleCalendarEvent({ summary: 'x', start: { date: '2026-03-12' } }, 10)._day).toBe(4); // Thursday
  });

  it('still reads a date-time with its offset', () => {
    expect(parseEventDate('2026-03-12T10:00:00Z').getTime()).toBe(Date.UTC(2026, 2, 12, 10));
  });

  it('tells all-day dates from date-times', () => {
    expect(isAllDayDate('2026-03-12')).toBe(true);
    expect(isAllDayDate('2026-03-12T10:00:00')).toBe(false);
  });
});
