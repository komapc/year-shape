/**
 * fetchEvents must read every page of the Calendar API and file all-day events
 * under their own day's week, whatever the timezone.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { googleCalendarService } from '../googleCalendar';

const summaries = (events: { summary: string }[] | undefined): string[] => (events || []).map((e) => e.summary);

describe('googleCalendarService.fetchEvents', () => {
  let list: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(new Date(2026, 2, 12).getTimezoneOffset()).toBe(240); // the zone took effect: EDT
    list = vi
      .fn()
      .mockResolvedValueOnce({
        result: { items: [{ summary: 'Thursday 12', start: { date: '2026-03-12' } }], nextPageToken: 'p2' },
      })
      .mockResolvedValueOnce({
        result: { items: [{ summary: 'Year end', start: { date: '2026-12-31' } }] },
      });
    vi.stubGlobal('gapi', { client: { calendar: { events: { list } } } });
    (googleCalendarService as unknown as { isAuthenticated: boolean }).isAuthenticated = true;
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('follows nextPageToken until the last page', async () => {
    const byWeek = await googleCalendarService.fetchEvents(2026);
    expect(list).toHaveBeenCalledTimes(2);
    expect(list.mock.calls[0][0]).not.toHaveProperty('pageToken');
    expect(list.mock.calls[1][0]).toMatchObject({ pageToken: 'p2' });
    expect(Object.values(byWeek).flat()).toHaveLength(2);
  });

  it('files all-day events under their local day', async () => {
    const byWeek = await googleCalendarService.fetchEvents(2026);
    // Mar 12 is day 70 (week 10); read as UTC midnight it was Mar 11 in New York, week 9.
    expect(summaries(byWeek[10])).toEqual(['Thursday 12']);
    // Dec 31 is in the last week of the wheel (51), not a week 52 that the wheel doesn't have.
    expect(summaries(byWeek[51])).toEqual(['Year end']);
    expect(byWeek[52]).toBeUndefined();
  });
});
