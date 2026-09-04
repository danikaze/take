import type { SubtitleCue } from '@renderer/shared/media';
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
 * the global offset, per-cue text overrides, and per-cue time shifts (the
 * details editor); the subtitle-sync action extends it later.
 */
export type CueEdits = {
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

/**
 * Whether an overlay changes nothing — used to drop empty entries so
 * "has unsaved edits" is a simple presence check.
 *
 * @param edits - The overlay to inspect.
 * @returns `true` when the overlay is a no-op.
 */
export function isEmptyCueEdits(edits: CueEdits): boolean {
  return (
    edits.offset === 0 &&
    edits.textOverrides.size === 0 &&
    edits.timeShifts.size === 0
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
  return cues.map((cue, index) => {
    const shift = edits.timeShifts.get(index);
    return {
      start: Math.max(0, cue.start + edits.offset + (shift?.start ?? 0)),
      end: Math.max(0, cue.end + edits.offset + (shift?.end ?? 0)),
      text: edits.textOverrides.get(index) ?? cue.text,
    };
  });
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
  const timeShifts = new Map(edits.timeShifts);
  if (shift.start === 0 && shift.end === 0) timeShifts.delete(cueIndex);
  else timeShifts.set(cueIndex, shift);
  return { ...edits, timeShifts };
}
