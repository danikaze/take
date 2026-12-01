import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

export type CueMoveMode = 'single' | 'all' | 'later' | 'earlier';
export type CueMoveTarget = Pick<SubtitleCue, 'start' | 'end'> & {
  index: number;
};
export type MoveCueGroup = (
  targets: readonly CueMoveTarget[],
  shift: Milliseconds
) => void;

/** Captures the affected cues and their times at the beginning of a drag. */
export function cueMoveTargets(
  cues: readonly SubtitleCue[],
  anchor: SubtitleCue,
  mode: Exclude<CueMoveMode, 'single'>
): CueMoveTarget[] {
  return cues.flatMap(({ start, end }, index) =>
    mode === 'all' ||
    (mode === 'earlier' ? start <= anchor.start : start >= anchor.start)
      ? [{ index, start, end }]
      : []
  );
}
