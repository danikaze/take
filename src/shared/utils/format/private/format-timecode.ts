import type { Milliseconds } from '@shared/types';

/**
 * Formats a playback position or cue time as an `hh:mm:ss.mmm` timecode
 * (`261_300` → `00:04:21.300`) — the millisecond-precision form used by the
 * transport bar, the cue table, and the timeline ruler.
 *
 * @param time - The time to format, or `undefined` when absent.
 * @returns The formatted timecode, or `''` when `time` is `undefined`.
 */
export function formatTimecode(time: Milliseconds | undefined): string {
  if (time === undefined) {
    return '';
  }
  const pad = (n: number, width = 2): string => String(n).padStart(width, '0');
  const totalMs = Math.round(time);
  const ms = totalMs % 1000;
  const seconds = Math.floor(totalMs / 1000) % 60;
  const minutes = Math.floor(totalMs / 60_000) % 60;
  const hours = Math.floor(totalMs / 3_600_000);
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${pad(ms, 3)}`;
}
