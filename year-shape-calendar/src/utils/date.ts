/**
 * Date utilities for calendar calculations
 */

import type { CalendarEvent } from '../types';
import { t } from '../i18n';

/** The wheel's last week. It also holds Dec 30/31, so it has 8 or 9 days. */
const LAST_WEEK = 51;

/** Day of the year (0 = Jan 1), counted in calendar days, so daylight saving time can't shift it. */
const dayOfYear = (date: Date): number =>
  Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 1)) /
      86400000
  );

/**
 * Get the week number of a date (0-51): 7-day blocks from Jan 1, the wheel's weeks.
 */
export const getWeekNumber = (date: Date): number => Math.min(LAST_WEEK, Math.floor(dayOfYear(date) / 7));

/**
 * Parse an event's start or end. An all-day event has a bare "YYYY-MM-DD", which
 * `new Date()` reads as UTC midnight: the day before, west of UTC. Read it as local midnight.
 */
export const parseEventDate = (value: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
};

/** True for an all-day event's bare "YYYY-MM-DD" date. */
export const isAllDayDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * Get the day of week (0 = Sunday, 6 = Saturday)
 */
export const getDayOfWeek = (date: Date): number => {
  return date.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
};

/**
 * Get the start date of a week number (0-51)
 */
export const getWeekStartDate = (weekNumber: number, year?: number): Date => {
  const currentYear = year ?? new Date().getFullYear();
  // Calendar-day arithmetic: adding 24-hour steps lands on 23:00 of the day before
  // once daylight saving time ends (e.g. from April on in Sydney).
  return new Date(currentYear, 0, 1 + weekNumber * 7);
};

/**
 * Get the end date of a week number (0-51). The last week ends on Dec 31.
 */
export const getWeekEndDate = (weekNumber: number, year?: number): Date => {
  const startDate = getWeekStartDate(weekNumber, year);
  if (weekNumber >= LAST_WEEK) return new Date(startDate.getFullYear(), 11, 31);
  return new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6);
};

/**
 * Format date for display
 */
export const formatDate = (date: Date): string => {
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
  });
};

/**
 * Get month names (localized)
 */
export const getMonthNames = (): string[] => {
  const trans = t();
  return [
    trans.january, trans.february, trans.march, trans.april, 
    trans.may, trans.june, trans.july, trans.august,
    trans.september, trans.october, trans.november, trans.december
  ];
};

/**
 * Get abbreviated month names (localized, first 3 chars)
 */
export const getMonthNamesShort = (): string[] => {
  const months = getMonthNames();
  return months.map(m => m.substring(0, 3));
};

/**
 * Get the week number where a month starts (accurately)
 */
export const getMonthStartWeek = (monthIndex: number, year?: number): number => {
  const currentYear = year ?? new Date().getFullYear();
  // Get the first day of the month
  const firstDayOfMonth = new Date(currentYear, monthIndex, 1);
  // Calculate week number from start of year
  return getWeekNumber(firstDayOfMonth);
};

/**
 * Map Google Calendar events to our internal format
 */
export const mapGoogleCalendarEvent = (
  event: gapi.client.calendar.Event,
  weekIndex: number
): CalendarEvent => {
  const startStr = event.start?.dateTime || event.start?.date || '';
  const startDate = parseEventDate(startStr);
  
  return {
    summary: event.summary || 'Untitled Event',
    start: startStr,
    end: event.end?.dateTime || event.end?.date,
    _day: getDayOfWeek(startDate),
    _weekIndex: weekIndex,
  };
};

/**
 * Group events by week number
 */
export const groupEventsByWeek = (
  events: CalendarEvent[]
): Record<number, CalendarEvent[]> => {
  const grouped: Record<number, CalendarEvent[]> = {};
  
  events.forEach(event => {
    if (event._weekIndex !== undefined) {
      if (!grouped[event._weekIndex]) {
        grouped[event._weekIndex] = [];
      }
      grouped[event._weekIndex].push(event);
    }
  });
  
  return grouped;
};

/**
 * Open Google Calendar for a specific week
 */
export const openGoogleCalendarForWeek = (weekNumber: number, year?: number): void => {
  const startDate = getWeekStartDate(weekNumber, year);
  
  // Format: YYYY/MM/DD for Google Calendar URL
  const yearStr = startDate.getFullYear();
  const month = String(startDate.getMonth() + 1).padStart(2, '0');
  const day = String(startDate.getDate()).padStart(2, '0');
  
  // Open Google Calendar in week view for this date
  // Format: /r/week/YYYY/MM/DD
  const calendarUrl = `https://calendar.google.com/calendar/u/0/r/week/${yearStr}/${month}/${day}`;
  window.open(calendarUrl, '_blank');
};

