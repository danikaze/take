import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

export type CueSelectionModifiers = {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};
export type CueMoveTarget = Pick<SubtitleCue, 'start' | 'end'> & {
  index: number;
};
export type MoveCueGroup = (
  targets: readonly CueMoveTarget[],
  shift: Milliseconds
) => void;
