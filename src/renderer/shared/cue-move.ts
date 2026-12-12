import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

export type CueSelectionModifiers = {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};
export type CueMoveTarget = Pick<SubtitleCue, 'start' | 'end'> & {
  index: number;
  /** When set, only this edge receives the shared shift. */
  edge?: 'start' | 'end';
};
export type MoveCueGroup = (
  targets: readonly CueMoveTarget[],
  shift: Milliseconds,
  gesture: object
) => void;
export type ChangeTimelineCue = (
  index: number,
  cue: SubtitleCue,
  gesture: object
) => void;

export type CueDragMode = 'move' | 'start' | 'end';

/** Finds the nearest nonoverlapping cue on the grabbed side and locks in the gap. */
export function findLinkedCueEdges(
  lane: readonly Pick<SubtitleCue, 'start' | 'end'>[],
  index: number,
  edge: 'start' | 'end',
  threshold: Milliseconds,
  duration: Milliseconds,
  minimumDuration: Milliseconds
) {
  const cue = lane[index];
  if (!cue) return;
  let neighborIndex: number | undefined;
  let nearest = Infinity;
  for (const [otherIndex, other] of lane.entries()) {
    if (otherIndex === index) continue;
    const gap =
      edge === 'start' ? cue.start - other.end : other.start - cue.end;
    if (gap >= 0 && gap <= threshold && gap < nearest) {
      nearest = gap;
      neighborIndex = otherIndex;
    }
  }
  if (neighborIndex === undefined) return;
  const neighbor = lane[neighborIndex]!;
  const left = edge === 'start' ? neighbor : cue;
  const right = edge === 'start' ? cue : neighbor;
  const leftMinimum = Math.min(minimumDuration, left.end - left.start);
  const rightMinimum = Math.min(minimumDuration, right.end - right.start);
  const minShift = Math.max(-left.end, left.start + leftMinimum - left.end);
  const maxShift = Math.min(
    duration - right.start,
    right.end - rightMinimum - right.start
  );
  if (minShift > maxShift) return;
  const targets: CueMoveTarget[] = [
    { ...cue, index, edge },
    {
      ...neighbor,
      index: neighborIndex,
      edge: edge === 'start' ? 'end' : 'start',
    },
  ];
  return { targets, minShift, maxShift };
}

/** Captures same-track gaps and exact cross-track alignments for a cue drag. */
export function createCueSnap(
  lane: readonly Pick<SubtitleCue, 'start' | 'end'>[],
  targets: readonly CueMoveTarget[],
  threshold: Milliseconds,
  mode: CueDragMode = 'move',
  otherLane: readonly Pick<SubtitleCue, 'start' | 'end'>[] = []
) {
  const moving = new Set(targets.map(({ index }) => index));
  const stationary = lane.filter((_, index) => !moving.has(index));
  const otherEdges = otherLane.flatMap(({ start, end }) => [start, end]);
  const startPositions = otherEdges
    .concat(stationary.map(({ end }) => end + 1))
    .sort((a, b) => a - b);
  const endPositions = otherEdges
    .concat(stationary.map(({ start }) => start - 1))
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
      if (mode !== 'end') consider(start, startPositions);
      if (mode !== 'start') consider(end, endPositions);
    }
    return bestShift;
  };
}
