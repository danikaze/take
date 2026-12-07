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

export type CueDragMode = 'move' | 'start' | 'end';

/** Captures same-track snap positions for the cue edges being dragged. */
export function createCueSnap(
  lane: readonly Pick<SubtitleCue, 'start' | 'end'>[],
  targets: readonly CueMoveTarget[],
  threshold: Milliseconds,
  mode: CueDragMode = 'move'
) {
  const moving = new Set(targets.map(({ index }) => index));
  const stationary = lane.filter((_, index) => !moving.has(index));
  const afterEnds = stationary.map(({ end }) => end + 1).sort((a, b) => a - b);
  const beforeStarts = stationary
    .map(({ start }) => start - 1)
    .sort((a, b) => a - b);

  return (
    delta: Milliseconds,
    minShift: Milliseconds,
    maxShift: Milliseconds
  ) => {
    let bestShift: Milliseconds | undefined;
    let bestDistance = Infinity;

    const consider = (
      edge: Milliseconds,
      positions: readonly Milliseconds[]
    ) => {
      const desired = edge + Math.min(Math.max(delta, minShift), maxShift);
      let low = 0;
      let high = positions.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (positions[mid]! < desired) low = mid + 1;
        else high = mid;
      }
      for (const position of [positions[low - 1], positions[low]]) {
        if (position === undefined) continue;
        const shift = position - edge;
        const distance = Math.abs(shift - delta);
        if (
          shift >= minShift &&
          shift <= maxShift &&
          distance <= threshold &&
          distance < bestDistance
        ) {
          bestShift = shift;
          bestDistance = distance;
        }
      }
    };

    for (const { start, end } of targets) {
      if (mode !== 'end') consider(start, afterEnds);
      if (mode !== 'start') consider(end, beforeStarts);
    }
    return bestShift;
  };
}
