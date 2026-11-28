import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';

import type { PlaybackClock } from '@renderer/shared/playback';
import type { SubtitleCue, SubtitleStreamDescriptor } from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { fileStem, siblingFilePath } from '@shared/utils/file-path';

import { stageJob } from './jobs';
import { log } from './logs';
import {
  applyCueEdits,
  EMPTY_CUE_EDITS,
  isEmptyCueEdits,
  withTextOverride,
  withTimeShift,
  type CueEdits,
} from './private/cue-edits';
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
  playbackClockAtom,
  playbackDurationAtom,
  seek,
  selectedStagedSubtitleAtom,
  selectedWaveformAtom,
} from './workspace';
import type { SubtitleReadState, WaveformState } from './workspace';

/**
 * Subtitle-editing state: which stream the editor targets, the cue-edit
 * overlay (offset + per-cue text/time overrides — the diff IS the state, the
 * pristine cues in `loadedMediaAtom` are never touched), cue
 * selection/search, and the timeline window. The panel's "Save" converts the
 * overlay into a pending add-stream job — the moment a work-in-progress edit
 * becomes a declared intent owned by `state/jobs.ts`. (Mock semantics: the
 * decided intent for "Save" is UPDATING the edited stream through one
 * reusable job — see AGENTS.md "Known TODOs".)
 */

export type { CueEdits };

/** Narrowest/widest the timeline window zooms to — further capped by the media's length. */
const MIN_TIMELINE_WINDOW: Milliseconds = 2_000;
const MAX_TIMELINE_WINDOW: Milliseconds = 600_000;

/**
 * The window the timeline actually shows: the zoom level
 * (`timelineWindowDurationAtom`) capped at the media's playback duration —
 * a 6-second file fills the strip with those 6 seconds instead of 54
 * seconds of dead space after its end. The zoom level itself is left
 * alone, so a longer file opened next still gets the default window; with
 * no duration known yet (0) the zoom level shows as is.
 */
const effectiveTimelineWindowAtom = atom<Milliseconds>((get) => {
  const window = get(timelineWindowDurationAtom);
  const duration = get(playbackDurationAtom);
  return duration > 0 ? Math.min(window, duration) : window;
});

/** The zoom range for the loaded media: the fixed bounds, capped by its length. */
function timelineWindowBounds(): { min: Milliseconds; max: Milliseconds } {
  const duration = store.get(playbackDurationAtom);
  const max =
    duration > 0
      ? Math.min(MAX_TIMELINE_WINDOW, duration)
      : MAX_TIMELINE_WINDOW;
  return { min: Math.min(MIN_TIMELINE_WINDOW, max), max };
}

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
  const staged = get(selectedStagedSubtitleAtom);
  if (staged) return staged.stream;
  const index = get(editedSubtitleIndexAtom);
  const stream = get(loadedMediaAtom)?.streams.find(
    (entry) => entry.index === index
  );
  return stream?.type === 'subtitle' ? stream : undefined;
});

/**
 * Where the edited stream's cue read stands (see `SubtitleReadState` in
 * `workspace.ts`) — `undefined` with no target, and for the demo, whose
 * cues are fixtures rather than read.
 */
const editedReadStateAtom = atom<SubtitleReadState | undefined>((get) => {
  const staged = get(selectedStagedSubtitleAtom);
  if (staged) {
    if (!staged.result) {
      return { status: 'loading' };
    }
    return staged.result.ok
      ? { status: 'ready' }
      : { status: 'failed', error: staged.result.error };
  }
  const index = get(editedSubtitleIndexAtom);
  return index === undefined
    ? undefined
    : get(loadedMediaAtom)?.subtitleReads.get(index);
});

/** The edited stream's cues, as edited (empty with no target). */
const editedCuesAtom = atom<readonly SubtitleCue[]>((get) => {
  const staged = get(selectedStagedSubtitleAtom);
  if (staged) return staged.result?.ok ? staged.result.cues : NO_CUES;
  const index = get(editedSubtitleIndexAtom);
  return index === undefined ? NO_CUES : get(editedCuesFamily(index));
});

/** Staged subtitle files can be viewed before they become embedded streams. */
const viewingExternalSubtitleAtom = atom(
  (get) => get(selectedStagedSubtitleAtom) !== undefined
);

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
 * The overlay track's cues, as edited — empty while subtitles are off.
 * `PanelVideo` derives the cue at the LIVE playback position per animation
 * frame itself (boundary-exact, no polling — see
 * `renderer/shared/playback`); following the EDITED cues means text edits
 * show up live.
 */
const overlayCuesAtom = atom<readonly SubtitleCue[]>((get) => {
  const index = get(overlaySubtitleIndexAtom);
  return index === undefined ? NO_CUES : get(editedCuesFamily(index));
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
 * Edits one cue — text and/or times — as overrides in the overlay, never in
 * the pristine cues. Restoring a cue's original text (or times) removes that
 * override, so the overlay stays a minimal diff.
 *
 * @param cueIndex - Index into the full cue list.
 * @param cue - The cue as it should read after the edit.
 */
export function changeCue(cueIndex: number, cue: SubtitleCue): void {
  const streamIndex = store.get(editedSubtitleIndexAtom);
  if (streamIndex === undefined) return;
  const original = store.get(loadedMediaAtom)?.cuesByStream.get(streamIndex)?.[
    cueIndex
  ];
  if (!original) return;
  updateCueEdits(streamIndex, (edits) =>
    withTimeShift(
      withTextOverride(edits, cueIndex, cue.text, original.text),
      cueIndex,
      cue.start,
      cue.end,
      original
    )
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
 * this loses the edits, acceptable until the real actions land. The real
 * backend changes the semantics to UPDATING the edited stream through one
 * reusable job — see AGENTS.md "Known TODOs".
 */
export function saveCuesAsStream(): void {
  const media = store.get(loadedMediaAtom);
  const stream = store.get(editedStreamAtom);
  if (!media || !stream || store.get(viewingExternalSubtitleAtom)) return;
  const streamIndex = stream.index;
  const name = `${fileStem(media.file.name)}.${stream.language ?? 'edited'}.edited.srt`;
  void stageJob('add-stream', {
    source: media.file,
    file: {
      path: siblingFilePath(media.file.path, name),
      name,
      container: 'srt',
    },
  })
    .then(() => updateCueEdits(streamIndex, () => EMPTY_CUE_EDITS))
    .catch((error: unknown) => {
      log.error(
        `Could not save the edited cues of stream #${streamIndex} of ${media.file.path} (the edits are kept):`,
        error
      );
    });
}

/** Stages exporting the edited stream to its own file (pending job). */
export function exportCues(): void {
  const media = store.get(loadedMediaAtom);
  const stream = store.get(editedStreamAtom);
  if (!media || !stream || store.get(viewingExternalSubtitleAtom)) return;
  stageJob('extract-stream', { source: media.file, stream }).catch(
    (error: unknown) => {
      log.error(
        `Could not stage exporting stream #${stream.index} of ${media.file.path}:`,
        error
      );
    }
  );
}

/**
 * Zooms the timeline by a continuous factor — the strip's ⌘/Ctrl-scroll
 * (and macOS pinch) gesture; the button steps are {@link zoomIn} /
 * {@link zoomOut}. The window duration multiplies by `factor`, clamped to
 * the same bounds as the buttons.
 *
 * @param factor - Window-duration multiplier: `< 1` narrows (zooms in),
 *   `> 1` widens (zooms out).
 */
export function zoomBy(factor: number): void {
  const { min, max } = timelineWindowBounds();
  store.set(
    timelineWindowDurationAtom,
    Math.min(
      max,
      Math.max(min, store.get(effectiveTimelineWindowAtom) * factor)
    )
  );
}

/** Zooms the timeline in (narrower window). */
export function zoomIn(): void {
  zoomBy(0.5);
}

/** Zooms the timeline out (wider window). */
export function zoomOut(): void {
  zoomBy(2);
}

/** What {@link useSubtitleEditing} returns — feeds `PanelSubtitle`. */
export type SubtitleEditing = {
  /** Whether this is a read-only preview of an external subtitle. */
  readOnly: boolean;
  /** The stream being edited, if any (the panel's header summary). */
  stream: SubtitleStreamDescriptor | undefined;
  /** Its cues, as edited (overlay applied), in file order. */
  cues: readonly SubtitleCue[];
  /**
   * Where the stream's cue read stands — `loading` while ffmpeg still
   * reads it, `failed` with the reason; `undefined` when nothing is being
   * read (no target, or the demo's fixture cues).
   */
  readState: SubtitleReadState | undefined;
  /** The cue table's text filter. */
  search: string;
  /** Sets the text filter. */
  setSearch: (search: string) => void;
  /** Index of the selected cue, if any. */
  selectedIndex: number | undefined;
  /** Selects a cue and seeks to it (see {@link selectCue}). */
  selectCue: (cueIndex: number) => void;
  /** Edits a cue's text and/or times (see {@link changeCue}). */
  changeCue: (cueIndex: number, cue: SubtitleCue) => void;
  /** Shifts all cues (see {@link offsetCues}). */
  offsetCues: (delta: Milliseconds) => void;
  /** The "Save" button: stages the edits (see {@link saveCuesAsStream}). */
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
    readOnly: useAtomValue(viewingExternalSubtitleAtom),
    stream: useAtomValue(editedStreamAtom),
    cues: useAtomValue(editedCuesAtom),
    readState: useAtomValue(editedReadStateAtom),
    search,
    setSearch,
    selectedIndex: useAtomValue(clampedSelectedCueAtom),
    selectCue,
    changeCue,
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
  /**
   * The playback clock anchor: the timeline interpolates it per animation
   * frame for a smooth playhead (and window follow) — see
   * `renderer/shared/playback`.
   */
  clock: PlaybackClock;
  /**
   * The playback duration (bounds the window follow) — the same number the
   * transport's seek bar runs on (see `playbackDurationAtom`).
   */
  duration: Milliseconds;
  /** Width of the visible window: the zoom level, capped at `duration`. */
  windowDuration: Milliseconds;
  /**
   * The selected audio track's waveform — being read, ready, or failed —
   * or `undefined` with no audio track selected (see `WaveformState`).
   */
  waveform: WaveformState | undefined;
  /** Index of the selected cue, if any (shared with the cue table). */
  selectedIndex: number | undefined;
  /** Selects a cue block (see {@link selectCue}). */
  selectCue: (cueIndex: number) => void;
  /** Edits a cue's times — the timeline's block drags (see {@link changeCue}). */
  changeCue: ((cueIndex: number, cue: SubtitleCue) => void) | undefined;
  /** Zooms in (narrower window). */
  zoomIn: () => void;
  /** Zooms out (wider window). */
  zoomOut: () => void;
  /** Zooms by a continuous factor — ⌘/Ctrl-scroll (see {@link zoomBy}). */
  zoomBy: (factor: number) => void;
};

/**
 * Everything the Timeline panel needs. The window-follow math (playhead kept
 * at ~35% of the window, within the media's range) lives in the Timeline
 * component, which derives it per animation frame from the clock — and so
 * does manual panning (wheel scroll + the Center button): where the user is
 * LOOKING is view state as ephemeral as a scroll position, unlike the zoom
 * (`timelineWindowDurationAtom`), so it never touches this surface.
 *
 * @returns The current {@link TimelineView}.
 */
export function useTimeline(): TimelineView {
  return {
    cues: useAtomValue(editedCuesAtom),
    clock: useAtomValue(playbackClockAtom),
    duration: useAtomValue(playbackDurationAtom),
    windowDuration: useAtomValue(effectiveTimelineWindowAtom),
    waveform: useAtomValue(selectedWaveformAtom),
    selectedIndex: useAtomValue(clampedSelectedCueAtom),
    selectCue,
    changeCue: useAtomValue(viewingExternalSubtitleAtom)
      ? undefined
      : changeCue,
    zoomIn,
    zoomOut,
    zoomBy,
  };
}

/**
 * The overlay track's edited cues, for `PanelVideo`'s `overlayCues` — the
 * panel finds the showing cue at the live position per animation frame.
 *
 * @returns The overlay stream's cues; empty while subtitles are off.
 */
export function useSubtitleOverlayCues(): readonly SubtitleCue[] {
  return useAtomValue(overlayCuesAtom);
}
