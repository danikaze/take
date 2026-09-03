import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';

import type {
  SubtitleCue,
  SubtitleStreamDescriptor,
} from '@renderer/shared/media';
import type { Milliseconds } from '@shared/types';

import { enqueueJob } from './jobs';
import {
  applyCueEdits,
  EMPTY_CUE_EDITS,
  isEmptyCueEdits,
  withTextOverride,
  type CueEdits,
} from './private/cue-edits';
import {
  makeAddStreamJob,
  makeExtractStreamJob,
} from './private/job-factories';
import {
  cueEditsAtom,
  cueSearchAtom,
  editedSubtitleIndexAtom,
  selectedCueIndexAtom,
  timelineWindowDurationAtom,
} from './private/subtitle-editing-atoms';
import {
  loadedMediaAtom,
  overlaySubtitleIndexAtom,
  positionAtom,
  seek,
} from './workspace';

/**
 * Subtitle-editing state: which stream the editor targets, the cue-edit
 * overlay (offset + text overrides — the diff IS the state, the pristine
 * cues in `loadedMediaAtom` are never touched), cue selection/search, and
 * the timeline window. "Save as stream" converts the overlay into a pending
 * add-stream job — the moment a work-in-progress edit becomes a declared
 * intent owned by `state/jobs.ts`.
 */

export type { CueEdits };

/** Narrowest/widest the timeline window zooms to. */
const MIN_TIMELINE_WINDOW: Milliseconds = 5_000;
const MAX_TIMELINE_WINDOW: Milliseconds = 600_000;

/** Reused empty cue list, so "no stream" renders stably. */
const NO_CUES: readonly SubtitleCue[] = [];

/**
 * The edited view of one stream's cues: pristine cues ⊕ overlay. Family per
 * stream index so the editor and the preview overlay can target different
 * streams; returns the pristine array untouched while there are no edits.
 */
const editedCuesFamily = atomFamily((streamIndex: number) =>
  atom((get) => {
    const media = get(loadedMediaAtom);
    const cues = media?.cuesByStream.get(streamIndex) ?? NO_CUES;
    return applyCueEdits(cues, get(cueEditsAtom).get(streamIndex));
  })
);

/** The subtitle stream the editor targets, if any. */
const editedStreamAtom = atom<SubtitleStreamDescriptor | undefined>((get) => {
  const index = get(editedSubtitleIndexAtom);
  const stream = get(loadedMediaAtom)?.streams.find(
    (entry) => entry.index === index
  );
  return stream?.type === 'subtitle' ? stream : undefined;
});

/** The edited stream's cues, as edited (empty with no target). */
const editedCuesAtom = atom<readonly SubtitleCue[]>((get) => {
  const index = get(editedSubtitleIndexAtom);
  return index === undefined ? NO_CUES : get(editedCuesFamily(index));
});

/** The cue selection, clamped: `undefined` when it outlived the cue list. */
const clampedSelectedCueAtom = atom<number | undefined>((get) => {
  const index = get(selectedCueIndexAtom);
  return index !== undefined && index < get(editedCuesAtom).length
    ? index
    : undefined;
});

/** Whether the edited stream has unapplied cue edits. */
const hasUnsavedCueEditsAtom = atom((get) => {
  const index = get(editedSubtitleIndexAtom);
  const edits = index === undefined ? undefined : get(cueEditsAtom).get(index);
  return edits !== undefined && !isEmptyCueEdits(edits);
});

/**
 * Text of the overlay track's cue at the playback position — what the
 * preview renders over the video. Follows the EDITED cues, so text edits
 * show up live.
 */
const overlayCueTextAtom = atom<string | undefined>((get) => {
  const index = get(overlaySubtitleIndexAtom);
  if (index === undefined) return undefined;
  const position = get(positionAtom);
  return get(editedCuesFamily(index)).find(
    (cue) => cue.start <= position && position < cue.end
  )?.text;
});

const store = getDefaultStore();

/** Applies `update` to one stream's overlay, dropping it when it no-ops. */
function updateCueEdits(
  streamIndex: number,
  update: (edits: CueEdits) => CueEdits
): void {
  const edits = new Map(store.get(cueEditsAtom));
  const next = update(edits.get(streamIndex) ?? EMPTY_CUE_EDITS);
  if (isEmptyCueEdits(next)) edits.delete(streamIndex);
  else edits.set(streamIndex, next);
  store.set(cueEditsAtom, edits);
}

/**
 * Selects a cue (table row or timeline block — they share this selection)
 * and seeks playback to its start, so the preview shows it.
 *
 * @param cueIndex - Index into the full cue list.
 */
export function selectCue(cueIndex: number): void {
  store.set(selectedCueIndexAtom, cueIndex);
  const cue = store.get(editedCuesAtom)[cueIndex];
  if (cue) seek(cue.start);
}

/**
 * Edits one cue's text — as an override in the overlay, never in the
 * pristine cues. Restoring the original text removes the override.
 *
 * @param cueIndex - Index into the full cue list.
 * @param text - The new text.
 */
export function changeCueText(cueIndex: number, text: string): void {
  const streamIndex = store.get(editedSubtitleIndexAtom);
  if (streamIndex === undefined) return;
  const original = store.get(loadedMediaAtom)?.cuesByStream.get(streamIndex)?.[
    cueIndex
  ];
  if (!original) return;
  updateCueEdits(streamIndex, (edits) =>
    withTextOverride(edits, cueIndex, text, original.text)
  );
}

/**
 * Shifts all of the edited stream's cues (the panel's − / + offset buttons).
 *
 * @param delta - The signed shift to add to the current offset.
 */
export function offsetCues(delta: Milliseconds): void {
  const streamIndex = store.get(editedSubtitleIndexAtom);
  if (streamIndex === undefined) return;
  updateCueEdits(streamIndex, (edits) => ({
    ...edits,
    offset: edits.offset + delta,
  }));
}

/**
 * Converts the edit overlay into a declared intent: stages the edited cues
 * as a new subtitle file added to the source (pending add-stream job) and
 * clears the overlay. Mock: the job snapshots nothing — discarding it after
 * this loses the edits, acceptable until the real actions land.
 */
export function saveCuesAsStream(): void {
  const media = store.get(loadedMediaAtom);
  const stream = store.get(editedStreamAtom);
  if (!media || !stream) return;
  const stem = media.file.name.replace(/\.[^.]+$/, '');
  enqueueJob(
    makeAddStreamJob(media.file, {
      name: `${stem}.${stream.language ?? 'edited'}.edited.srt`,
      container: 'srt',
    })
  );
  updateCueEdits(stream.index, () => EMPTY_CUE_EDITS);
}

/** Stages exporting the edited stream to its own file (pending job). */
export function exportCues(): void {
  const media = store.get(loadedMediaAtom);
  const stream = store.get(editedStreamAtom);
  if (!media || !stream) return;
  enqueueJob(makeExtractStreamJob(media.file, stream));
}

/** Zooms the timeline in (narrower window). */
export function zoomIn(): void {
  store.set(
    timelineWindowDurationAtom,
    Math.max(MIN_TIMELINE_WINDOW, store.get(timelineWindowDurationAtom) / 2)
  );
}

/** Zooms the timeline out (wider window). */
export function zoomOut(): void {
  store.set(
    timelineWindowDurationAtom,
    Math.min(MAX_TIMELINE_WINDOW, store.get(timelineWindowDurationAtom) * 2)
  );
}

/** What {@link useSubtitleEditing} returns — feeds `PanelSubtitle`. */
export type SubtitleEditing = {
  /** The stream being edited, if any (the panel's header summary). */
  stream: SubtitleStreamDescriptor | undefined;
  /** Its cues, as edited (overlay applied), in file order. */
  cues: readonly SubtitleCue[];
  /** The cue table's text filter. */
  search: string;
  /** Sets the text filter. */
  setSearch: (search: string) => void;
  /** Index of the selected cue, if any. */
  selectedIndex: number | undefined;
  /** Selects a cue and seeks to it (see {@link selectCue}). */
  selectCue: (cueIndex: number) => void;
  /** Edits a cue's text (see {@link changeCueText}). */
  changeCueText: (cueIndex: number, text: string) => void;
  /** Shifts all cues (see {@link offsetCues}). */
  offsetCues: (delta: Milliseconds) => void;
  /** Stages the edits as a new stream (see {@link saveCuesAsStream}). */
  saveAsStream: () => void;
  /** Stages an export of the edited stream (see {@link exportCues}). */
  exportCues: () => void;
  /** Whether unapplied cue edits exist (gates close/load confirms). */
  hasUnsavedEdits: boolean;
};

/**
 * Everything the Subtitles panel needs: the edited stream and cues, search
 * and selection, and the editing/staging actions.
 *
 * @returns The current {@link SubtitleEditing}.
 */
export function useSubtitleEditing(): SubtitleEditing {
  const [search, setSearch] = useAtom(cueSearchAtom);
  return {
    stream: useAtomValue(editedStreamAtom),
    cues: useAtomValue(editedCuesAtom),
    search,
    setSearch,
    selectedIndex: useAtomValue(clampedSelectedCueAtom),
    selectCue,
    changeCueText,
    offsetCues,
    saveAsStream: saveCuesAsStream,
    exportCues,
    hasUnsavedEdits: useAtomValue(hasUnsavedCueEditsAtom),
  };
}

/** What {@link useTimeline} returns — feeds `Timeline`. */
export type TimelineView = {
  /** The edited stream's cues, as edited. */
  cues: readonly SubtitleCue[];
  /** Left edge of the visible window (follows the playhead). */
  windowStart: Milliseconds;
  /** Width of the visible window (the zoom level). */
  windowDuration: Milliseconds;
  /** Playback position. */
  playhead: Milliseconds;
  /** Index of the selected cue, if any (shared with the cue table). */
  selectedIndex: number | undefined;
  /** Selects a cue block (see {@link selectCue}). */
  selectCue: (cueIndex: number) => void;
  /** Zooms in (narrower window). */
  zoomIn: () => void;
  /** Zooms out (wider window). */
  zoomOut: () => void;
};

/**
 * Everything the Timeline panel needs. The window follows the playhead
 * (kept at ~35% of the window) within the media's range; manual panning can
 * come later without changing the surface.
 *
 * @returns The current {@link TimelineView}.
 */
export function useTimeline(): TimelineView {
  const playhead = useAtomValue(positionAtom);
  const windowDuration = useAtomValue(timelineWindowDurationAtom);
  const duration = useAtomValue(loadedMediaAtom)?.file.duration ?? 0;
  const windowStart = Math.min(
    Math.max(0, playhead - windowDuration * 0.35),
    Math.max(0, duration - windowDuration)
  );
  return {
    cues: useAtomValue(editedCuesAtom),
    windowStart,
    windowDuration,
    playhead,
    selectedIndex: useAtomValue(clampedSelectedCueAtom),
    selectCue,
    zoomIn,
    zoomOut,
  };
}

/**
 * Text of the overlay track's current cue, for `PanelVideo`'s `overlayText`
 * — live-follows both playback and unapplied text edits.
 *
 * @returns The overlay text, or `undefined` when no cue is showing.
 */
export function useSubtitleOverlayText(): string | undefined {
  return useAtomValue(overlayCueTextAtom);
}
