import { formatMediaDuration } from './format-media-duration';

/** Estimates remaining wall-clock time at the average pace so far. */
export function formatRunRemainingTime(
  percent: number | undefined,
  startedAt: number | undefined,
  now: number
): string {
  if (percent === undefined || !Number.isFinite(percent) || percent <= 0) {
    return 'Estimating time remaining…';
  }
  if (percent >= 100) return 'Finishing…';
  const elapsed = startedAt === undefined ? 0 : now - startedAt;
  const remaining = (elapsed * (100 - percent)) / percent;
  if (!Number.isFinite(remaining) || remaining <= 0) {
    return 'Estimating time remaining…';
  }
  return `About ${formatMediaDuration(Math.ceil(remaining / 1000) * 1000)} remaining`;
}
