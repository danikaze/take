import type { SubtitleCue } from './index';

/** Whether independently timed cues require simultaneous display. */
export function hasOverlappingCues(cues: readonly SubtitleCue[]): boolean {
  let latestEnd = 0;
  for (const cue of cues.toSorted((a, b) => a.start - b.start)) {
    if (cue.start < latestEnd) return true;
    latestEnd = Math.max(latestEnd, cue.end);
  }
  return false;
}

/** Writes the active lines in start order, with stable order for equal starts. */
export function combineOverlappingCues(
  cues: readonly SubtitleCue[]
): SubtitleCue[] {
  const events = cues
    .toSorted((a, b) => a.start - b.start)
    .flatMap((cue, index) => [
      { time: cue.start, index, cue },
      { time: cue.end, index },
    ])
    .sort((a, b) => a.time - b.time);
  const active = new Map<number, SubtitleCue>();
  const segments: SubtitleCue[] = [];
  let start = events[0]?.time ?? 0;
  for (const { time, index, cue } of events) {
    if (time > start && active.size > 0) {
      segments.push({
        start,
        end: time,
        text: [...active.values()].map(({ text }) => text).join('\n'),
      });
    }
    start = time;
    if (cue) active.set(index, cue);
    else active.delete(index);
  }
  return segments;
}
