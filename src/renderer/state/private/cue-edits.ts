import type { SubtitleCue } from '@renderer/shared/media';
import type { Milliseconds } from '@shared/types';

/**
 * The unapplied modifications to one subtitle stream's cues, kept as a
 * sparse overlay over the pristine cues so the original is never overwritten
 * and the diff IS the state (nothing to compute). With cue-text editing and
 * the global offset in scope, this is the complete edit space; per-cue time
 * edits arrive with the subtitle-sync action and extend it.
 */
export type CueEdits = {
  /** Global time shift applied to every cue of the stream. */
  offset: Milliseconds;
  /** Replacement text per cue index (indexes into the pristine cue list). */
  textOverrides: ReadonlyMap<number, string>;
};

/** The no-op edit overlay. */
export const EMPTY_CUE_EDITS: CueEdits = {
  offset: 0,
  textOverrides: new Map(),
};

/**
 * Whether an overlay changes nothing — used to drop empty entries so
 * "has unsaved edits" is a simple presence check.
 *
 * @param edits - The overlay to inspect.
 * @returns `true` when the overlay is a no-op.
 */
export function isEmptyCueEdits(edits: CueEdits): boolean {
  return edits.offset === 0 && edits.textOverrides.size === 0;
}

/**
 * The edited view of a stream's cues: the pristine cues with the overlay's
 * offset and text overrides applied. Pure; returns `cues` unchanged (same
 * reference) when there is nothing to apply.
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
  return cues.map((cue, index) => ({
    start: Math.max(0, cue.start + edits.offset),
    end: Math.max(0, cue.end + edits.offset),
    text: edits.textOverrides.get(index) ?? cue.text,
  }));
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
