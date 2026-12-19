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

/** Resets the whole editing state — for the workspace's load/close actions. */
export const resetSubtitleEditingAtom = atom(null, (_get, set) => {
  set(primarySubtitleIndexAtom, undefined);
  set(editingSecondarySubtitleAtom, false);
  set(cueEditsAtom, new Map());
  set(selectedCueIndexAtom, undefined);
  set(selectedCueIndicesAtom, new Set());
  set(cueSearchAtom, '');
  set(timelineWindowDurationAtom, DEFAULT_TIMELINE_WINDOW);
});
