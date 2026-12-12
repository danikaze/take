import { atom } from 'jotai';

import type { Milliseconds } from '@shared/types';

import type { CueEdits } from './cue-edits';

/**
 * The subtitle-editing domain's raw atoms. They live in `private/` (not in
 * `subtitle-editing.ts`) because TWO domain modules need them without a
 * cycle: `subtitle-editing.ts` builds its derivations and hooks on them, and
 * `workspace.ts` writes them — selecting a subtitle stream targets the
 * editor, loading/closing a file resets it.
 */

/** Default width of the timeline's visible window. */
export const DEFAULT_TIMELINE_WINDOW: Milliseconds = 60_000;

/**
 * Index of the first selected embedded subtitle stream.
 */
export const primarySubtitleIndexAtom = atom<number | undefined>(undefined);

/** Whether the editor is following the Timeline's lower lane. */
export const editingSecondarySubtitleAtom = atom(false);

/**
 * The unapplied cue modifications, per embedded index or staged job ID. Streams
 * without an entry are unedited; entries are dropped when they become no-ops
 * (see `cue-edits.ts`).
 */
export const cueEditsAtom = atom<ReadonlyMap<number | string, CueEdits>>(
  new Map()
);

export type CueEditRevision = CueEdits | undefined;

/** Selected indices in the active track's full cue list. */
export const selectedCueIndicesAtom = atom<ReadonlySet<number>>(
  new Set<number>()
);

/** Range selection anchor and details cue, even when toggled out of the selection. */
export const selectedCueIndexAtom = atom<number | undefined>(undefined);

/** Text filter of the cue table. */
export const cueSearchAtom = atom('');

/** Width of the timeline's visible window (the zoom level). */
export const timelineWindowDurationAtom = atom<Milliseconds>(
  DEFAULT_TIMELINE_WINDOW
);

/** Cue revisions already written to an output for this workspace. */
export const appliedCueEditsAtom = atom<ReadonlyMap<number | string, CueEdits>>(
  new Map()
);

/**
 * Whether ANY subtitle stream has unapplied cue edits — the overlay drops
 * no-op entries (see `cue-edits.ts`), so presence is the whole check.
 * Deliberately broader than the editor's own "the edited stream has unsaved
 * edits" (`subtitle-editing.ts`): closing or replacing the file loses EVERY
 * stream's edits, not just the targeted one's, so that's what the
 * confirmation in `workspace.ts` must ask about.
 */
export const hasAnyCueEditsAtom = atom((get) => {
  const applied = get(appliedCueEditsAtom);
  return [...get(cueEditsAtom)].some(
    ([key, edits]) => applied.get(key) !== edits
  );
});

/** Resets the whole editing state — for the workspace's load/close actions. */
export const resetSubtitleEditingAtom = atom(null, (_get, set) => {
  set(primarySubtitleIndexAtom, undefined);
  set(editingSecondarySubtitleAtom, false);
  set(cueEditsAtom, new Map());
  set(appliedCueEditsAtom, new Map());
  set(selectedCueIndexAtom, undefined);
  set(selectedCueIndicesAtom, new Set());
  set(cueSearchAtom, '');
  set(timelineWindowDurationAtom, DEFAULT_TIMELINE_WINDOW);
});
