import type { FfmpegUpdateSchedule } from '@shared/api';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Monthly checks follow the user's local calendar, including across years. */
export function isFfmpegUpdateDue(
  schedule: FfmpegUpdateSchedule,
  lastCheckedAt: number | undefined,
  now: number,
  startup: boolean
): boolean {
  switch (schedule) {
    case 'never':
      return false;
    case 'startup':
      return startup;
    case 'weekly':
      return (
        lastCheckedAt === undefined ||
        lastCheckedAt > now ||
        now - lastCheckedAt >= WEEK_MS
      );
    case 'monthly': {
      if (lastCheckedAt === undefined || lastCheckedAt > now) return true;
      const last = new Date(lastCheckedAt);
      const current = new Date(now);
      return (
        last.getFullYear() !== current.getFullYear() ||
        last.getMonth() !== current.getMonth()
      );
    }
  }
}
