import {
  preserveCueKey,
  preserveCueTimingSource,
} from '@renderer/shared/cue-identity';
import type { CueMoveTarget } from '@renderer/shared/cue-move';
import type { SubtitleCue } from '@shared/media';
import type { SubtitleEncoding } from '@shared/media/subtitle-encodings';
import type { Milliseconds } from '@shared/types';

/**
 * One cue's time edit, stored as signed shifts over the pristine times (the
 * global offset applies on top): `edited = pristine + offset + shift`. Kept
 * relative so a later global offset nudge still moves edited cues along with
 * the rest of the stream.
 */
export type CueTimeShift = {
  /** Shift of the cue's start over `pristine.start + offset`. */
  start: Milliseconds;
  /** Shift of the cue's end over `pristine.end + offset`. */
  end: Milliseconds;
};

/**
 * The unapplied modifications to one subtitle stream's cues, kept as a
 * sparse overlay over the pristine cues so the original is never overwritten
 * and the diff IS the state (nothing to compute). The edit space today:
 * the global offset, per-cue text and time overrides, and a replacement
 * cue list for insertions, removals, and retiming.
 */
export type CueEdits = {
  /** Embedded source decoding retained with the replacement and its undo entry. */
  encoding?: {
    value: SubtitleEncoding;
    source: string;
    cues: readonly SubtitleCue[];
  };
  /** Cue list after a whole-list edit, before subsequent overrides. */
  cueList?: readonly SubtitleCue[];
  /** The target frame rate of the most recent conversion. */
  frameRate?: number;
  /** Snapshot used to detect timing changes after the last distribution. */
  distributionSource?: readonly SubtitleCue[];
  /** Global time shift applied to every cue of the stream. */
  offset: Milliseconds;
  /** Replacement text per cue index (indexes into the pristine cue list). */
  textOverrides: ReadonlyMap<number, string>;
  /** Per-cue time shifts (indexes into the pristine cue list). */
  timeShifts: ReadonlyMap<number, CueTimeShift>;
};

/** The no-op edit overlay. */
export const EMPTY_CUE_EDITS: CueEdits = {
  offset: 0,
  textOverrides: new Map(),
  timeShifts: new Map(),
};

/** Writes a group's timing changes in one overlay update. */
export function withCueGroupShift(
  edits: CueEdits,
  pristine: readonly SubtitleCue[],
  targets: readonly CueMoveTarget[],
  shift: Milliseconds
): CueEdits {
  const base = edits.cueList ?? pristine;
  const timeShifts = new Map(edits.timeShifts);
  let changed = false;
  for (const target of targets) {
    const original = base[target.index];
    if (!original) continue;
    const start =
      target.start +
      (target.edge === 'end' ? 0 : shift) -
      original.start -
      edits.offset;
    const end =
      target.end +
      (target.edge === 'start' ? 0 : shift) -
      original.end -
      edits.offset;
    const previous = timeShifts.get(target.index);
    if (start === (previous?.start ?? 0) && end === (previous?.end ?? 0))
      continue;
    changed = true;
    if (start === 0 && end === 0) timeShifts.delete(target.index);
    else timeShifts.set(target.index, { start, end });
  }
  return changed ? { ...edits, timeShifts } : edits;
}

const projectedCues = new WeakMap<SubtitleCue, SubtitleCue>();
const lastProjection = new WeakMap<
  readonly SubtitleCue[],
  readonly SubtitleCue[]
>();
const projectedLists = new WeakMap<
  readonly SubtitleCue[],
  WeakMap<CueEdits, readonly SubtitleCue[]>
>();

/**
 * Whether an overlay changes nothing — used to drop empty entries so
 * "has unsaved edits" is a simple presence check.
 *
 * @param edits - The overlay to inspect.
 * @returns `true` when the overlay is a no-op.
 */
export function isEmptyCueEdits(edits: CueEdits): boolean {
  return (
    edits.cueList === undefined &&
    edits.offset === 0 &&
    edits.textOverrides.size === 0 &&
    edits.timeShifts.size === 0
  );
}

/** Compares cue content in source order, independently of renderer keys. */
export function haveSameCues(
  a: readonly SubtitleCue[],
  b: readonly SubtitleCue[]
): boolean {
  return (
    a.length === b.length &&
    a.every((cue, index) => {
      const other = b[index];
      return (
        other &&
        cue.text === other.text &&
        cue.start === other.start &&
        cue.end === other.end
      );
    })
  );
}

/**
 * The edited view of a stream's cues: the pristine cues with the overlay's
 * offset, time shifts, and text overrides applied. Pure; returns `cues`
 * unchanged (same reference) when there is nothing to apply.
 *
 * @param cues - The pristine cues, in file order.
 * @param edits - The overlay to apply, if any.
 * @returns The cues as edited.
 */
export function applyCueEdits(
  cues: readonly SubtitleCue[],
  edits: CueEdits | undefined
): readonly SubtitleCue[] {
  if (edits === undefined || isEmptyCueEdits(edits)) return cues;
  const base = edits.cueList ?? cues;
  if (!edits.offset && !edits.textOverrides.size && !edits.timeShifts.size)
    return base;
  let projections = projectedLists.get(base);
  if (!projections) {
    projections = new WeakMap();
    projectedLists.set(base, projections);
  }
  const previous = projections.get(edits);
  if (previous) return previous;
  const result = base.map((cue, index) => {
    const shift = edits.timeShifts.get(index);
    const start = Math.max(0, cue.start + edits.offset + (shift?.start ?? 0));
    const end = Math.max(0, cue.end + edits.offset + (shift?.end ?? 0));
    const text = edits.textOverrides.get(index) ?? cue.text;
    if (cue.start === start && cue.end === end && cue.text === text) return cue;
    const cached = projectedCues.get(cue);
    if (cached?.start === start && cached.end === end && cached.text === text)
      return cached;
    const edited = { start, end, text };
    preserveCueKey(cue, edited);
    projectedCues.set(cue, edited);
    return edited;
  });
  const last = lastProjection.get(base) ?? base;
  if (
    result.every(
      ({ start, end }, index) =>
        start === last[index]?.start && end === last[index]?.end
    )
  ) {
    preserveCueTimingSource(result, last);
  }
  lastProjection.set(base, result);
  projections.set(edits, result);
  return result;
}

/**
 * An overlay with one cue's text override changed. Setting a cue back to its
 * original text REMOVES the override, keeping the diff minimal.
 *
 * @param edits - The current overlay.
 * @param cueIndex - Index of the cue in the pristine list.
 * @param text - The new text.
 * @param originalText - The cue's pristine text.
 * @returns The updated overlay.
 */
export function withTextOverride(
  edits: CueEdits,
  cueIndex: number,
  text: string,
  originalText: string
): CueEdits {
  if ((edits.textOverrides.get(cueIndex) ?? originalText) === text)
    return edits;
  const textOverrides = new Map(edits.textOverrides);
  if (text === originalText) textOverrides.delete(cueIndex);
  else textOverrides.set(cueIndex, text);
  return { ...edits, textOverrides };
}

/**
 * An overlay with one cue's time shift changed so the cue lands exactly on
 * `start`/`end` under the current global offset. A cue moved back onto its
 * pristine times REMOVES the shift, keeping the diff minimal.
 *
 * @param edits - The current overlay.
 * @param cueIndex - Index of the cue in the pristine list.
 * @param start - The desired edited start.
 * @param end - The desired edited end.
 * @param original - The cue's pristine times.
 * @returns The updated overlay.
 */
export function withTimeShift(
  edits: CueEdits,
  cueIndex: number,
  start: Milliseconds,
  end: Milliseconds,
  original: SubtitleCue
): CueEdits {
  const shift: CueTimeShift = {
    start: start - (original.start + edits.offset),
    end: end - (original.end + edits.offset),
  };
  const previous = edits.timeShifts.get(cueIndex);
  if (
    (previous?.start ?? 0) === shift.start &&
    (previous?.end ?? 0) === shift.end
  )
    return edits;
  const timeShifts = new Map(edits.timeShifts);
  if (shift.start === 0 && shift.end === 0) timeShifts.delete(cueIndex);
  else timeShifts.set(cueIndex, shift);
  return { ...edits, timeShifts };
}
