import type { Milliseconds } from '@shared/types';

/**
 * Accepted shapes: optional `hh:` and `mm:` parts, seconds, and an optional
 * 1–3 digit fraction after `.` or `,` (SRT style) — `00:04:21.300`, `4:21`,
 * `21,3`, `90`. Minutes/seconds must stay below 60 when a larger unit is
 * present (`1:90` is a typo, plain `90` is 90 seconds).
 */
const TIMECODE_PATTERN = /^(?:(?:(\d+):)?(\d{1,2}):)?(\d+)(?:[.,](\d{1,3}))?$/;

/**
 * Parses a typed timecode into milliseconds — the inverse of
 * `formatTimecode`, but lenient about what users actually type (see
 * {@link TIMECODE_PATTERN}). Used by the cue details editor.
 *
 * @param text - The typed timecode.
 * @returns The parsed time, or `undefined` when `text` isn't a timecode.
 */
export function parseTimecode(text: string): Milliseconds | undefined {
  const match = TIMECODE_PATTERN.exec(text.trim());
  if (!match) return undefined;
  const [, hours, minutes, seconds = '', fraction] = match;
  if (minutes !== undefined && Number(seconds) >= 60) return undefined;
  if (hours !== undefined && Number(minutes) >= 60) return undefined;
  const wholeSeconds =
    (Number(hours ?? 0) * 60 + Number(minutes ?? 0)) * 60 + Number(seconds);
  return wholeSeconds * 1000 + Number((fraction ?? '').padEnd(3, '0') || '0');
}
