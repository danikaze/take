import type { Milliseconds } from '@shared/types';

/**
 * Formats a media file/stream duration as `m:ss`, or `h:mm:ss` from one hour
 * up (`1_452_000` → `24:12`).
 *
 * @param duration - The duration to format, or `undefined` when absent.
 * @returns The formatted duration, or `''` when `duration` is `undefined`.
 */
export function formatMediaDuration(
  duration: Milliseconds | undefined
): string {
  if (duration === undefined) {
    return '';
  }
  const pad = (n: number): string => String(n).padStart(2, '0');
  const totalSeconds = Math.floor(duration / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}
