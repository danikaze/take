import { describe, expect, it } from 'vitest';

import { isUpdateDue } from '@shared/utils/update-schedule';

describe('FFmpeg update schedule', () => {
  const last = new Date(2026, 11, 31, 23, 59).getTime();
  const nextMonth = new Date(2027, 0, 1).getTime();
  const weekMs = 7 * 24 * 60 * 60 * 1000;

  it('checks at startup only for the startup schedule and never for Never', () => {
    expect(isUpdateDue('never', undefined, last, true)).toBe(false);
    expect(isUpdateDue('startup', last, last, true)).toBe(true);
    expect(isUpdateDue('startup', undefined, last, false)).toBe(false);
  });

  it('checks weekly once seven full days have passed since a successful lookup', () => {
    expect(isUpdateDue('weekly', undefined, last, true)).toBe(true);
    expect(isUpdateDue('weekly', last, last + weekMs - 1, true)).toBe(false);
    expect(isUpdateDue('weekly', last, last + weekMs, false)).toBe(true);
  });

  it('checks monthly at a local calendar boundary even when the last check was recent', () => {
    expect(isUpdateDue('monthly', undefined, last, true)).toBe(true);
    expect(isUpdateDue('monthly', last, nextMonth - 1, true)).toBe(false);
    expect(isUpdateDue('monthly', last, nextMonth, false)).toBe(true);
    expect(
      isUpdateDue('monthly', last, new Date(2027, 11, 1).getTime(), true)
    ).toBe(true);
  });
});
