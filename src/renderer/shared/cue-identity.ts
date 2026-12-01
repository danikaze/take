import type { SubtitleCue } from '@shared/media';

const keys = new WeakMap<SubtitleCue, number>();
const timingSources = new WeakMap<
  readonly SubtitleCue[],
  readonly SubtitleCue[]
>();
let nextKey = 0;

/** A renderer key that follows a cue when its values or list position change. */
export function cueKey(cue: SubtitleCue): number {
  const key = keys.get(cue);
  if (key !== undefined) return key;
  keys.set(cue, nextKey);
  return nextKey++;
}

export function preserveCueKey(cue: SubtitleCue, edited: SubtitleCue): void {
  keys.set(edited, cueKey(cue));
}

/** The stable list used when a calculation only depends on cue times. */
export function cueTimingSource(
  cues: readonly SubtitleCue[]
): readonly SubtitleCue[] {
  return timingSources.get(cues) ?? cues;
}

export function preserveCueTimingSource(
  cues: readonly SubtitleCue[],
  previous: readonly SubtitleCue[]
): void {
  timingSources.set(cues, cueTimingSource(previous));
}
