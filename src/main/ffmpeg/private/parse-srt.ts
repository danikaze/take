import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

/** An SRT timing line: `00:00:12,400 --> 00:00:15,100` (a `.` fraction is tolerated). */
const TIMING_LINE =
  /^(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;

/** `hh`, `mm`, `ss`, `mmm` captures as milliseconds. */
function toMilliseconds(
  hours: string,
  minutes: string,
  seconds: string,
  fraction: string
): Milliseconds {
  return (
    Number(hours) * 3_600_000 +
    Number(minutes) * 60_000 +
    Number(seconds) * 1000 +
    Number(fraction.padEnd(3, '0'))
  );
}

/**
 * Parses SubRip text into cues: blocks separated by blank lines, each an
 * optional sequence number, a timing line and the text lines (kept
 * verbatim, tags included — see `parseSubtitleMarkup` for display).
 * Tolerant of a BOM, `\r\n` line endings, position hints after the timing
 * line, and blocks without a number; a block with no timing line is
 * skipped. Pure: unit-tested against the SRT fixtures ffmpeg wrote for the
 * test assets.
 *
 * @param text - The SRT document.
 * @returns The cues, in document order.
 * @example
 * ```ts
 * parseSrt('1\n00:00:00,500 --> 00:00:02,000\nWhere are we?\n');
 * // [{ start: 500, end: 2000, text: 'Where are we?' }]
 * ```
 */
export function parseSrt(text: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const blocks = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split('\n');
    const timingAt = lines.findIndex((line) => TIMING_LINE.test(line));
    if (timingAt === -1) continue;
    const timing = TIMING_LINE.exec(lines[timingAt] ?? '');
    if (!timing) continue;
    const [, h1, m1, s1, f1, h2, m2, s2, f2] = timing;
    cues.push({
      start: toMilliseconds(h1 ?? '0', m1 ?? '0', s1 ?? '0', f1 ?? '0'),
      end: toMilliseconds(h2 ?? '0', m2 ?? '0', s2 ?? '0', f2 ?? '0'),
      text: lines
        .slice(timingAt + 1)
        .join('\n')
        .replace(/\s+$/, ''),
    });
  }
  return cues;
}
