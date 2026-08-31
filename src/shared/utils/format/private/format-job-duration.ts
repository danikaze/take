import type { Seconds } from '@shared/types';

/**
 * Formats how long a job took, in seconds with up to two decimals below one
 * minute, or minutes plus the remaining seconds from one minute up (`2.1` →
 * `2.1s`, `45` → `45s`, `90` → `1m:30s`).
 *
 * @param duration - The elapsed time to format, or `undefined` when absent.
 * @returns The formatted duration, or `''` when `duration` is `undefined`.
 */
export function formatJobDuration(duration: Seconds | undefined): string {
  if (duration === undefined) {
    return '';
  }
  if (duration < 60) {
    return `${Number(duration.toFixed(2))}s`;
  }
  const minutes = Math.floor(duration / 60);
  const seconds = Number((duration - minutes * 60).toFixed(2));
  return `${minutes}m:${seconds}s`;
}
