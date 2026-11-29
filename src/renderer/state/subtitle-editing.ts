import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';
import type { Getter } from 'jotai/vanilla';

import type { PlaybackClock } from '@renderer/shared/playback';
import { matchCueLanguages } from '@renderer/shared/subtitle-cue-languages';
import type { CueLanguages } from '@renderer/shared/subtitle-cue-languages';
import type { MediaSubtitlesResult } from '@shared/api';
import { MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';
import { subtitleCodecKind } from '@shared/media';
import type { SubtitleCue, SubtitleStreamDescriptor } from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { fileStem, siblingFilePath } from '@shared/utils/file-path';

import { saveStagedSubtitleCues, stageJob } from './jobs';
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
  editingSecondarySubtitleAtom,
  primarySubtitleIndexAtom,
  selectedCueIndexAtom,
  timelineWindowDurationAtom,
} from './private/subtitle-editing-atoms';
import {
  cueLanguageSourcesAtom,
  extractStream,
  loadedMediaAtom,
  overlayStagedSubtitleAtom,
  overlaySubtitleKeyAtom,
  playbackClockAtom,
  playbackDurationAtom,
  primaryStagedSubtitleAtom,
  secondarySubtitleAtom,
  seek,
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
function timelineWindowBounds(duration: Milliseconds): {
  min: Milliseconds;
  max: Milliseconds;
} {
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

/** The embedded stream the editor targets, if any. */
const editedSubtitleIndexAtom = atom((get) => {
  if (!get(editingSecondarySubtitleAtom)) return get(primarySubtitleIndexAtom);
  const key = get(secondarySubtitleAtom)?.key;
  return typeof key === 'number' ? key : undefined;
});

/** The external stream the editor targets, if any. */
const editedStagedSubtitleAtom = atom((get) =>
  get(editingSecondarySubtitleAtom)
    ? get(secondarySubtitleAtom)?.staged
    : get(primaryStagedSubtitleAtom)
);

/** Stable edit key for the current track. */
const editedCueKeyAtom = atom(
  (get) => get(editedStagedSubtitleAtom)?.jobId ?? get(editedSubtitleIndexAtom)
);

/** Staged saves in flight, keyed by job ID. */
const savingStagedCuesAtom = atom<ReadonlyMap<string, readonly SubtitleCue[]>>(
  new Map<string, readonly SubtitleCue[]>()
);

/** Whether the staged track has left the editable pending state. */
const readOnlySubtitleAtom = atom((get) => {
  const staged = get(editedStagedSubtitleAtom);
  return (
    staged !== undefined &&
    (!staged.editable || get(savingStagedCuesAtom).has(staged.jobId))
  );
});

/** The subtitle stream the editor targets, if any. */
const editedStreamAtom = atom<SubtitleStreamDescriptor | undefined>((get) => {
  const staged = get(editedStagedSubtitleAtom);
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
  const staged = get(editedStagedSubtitleAtom);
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

/** Applies the draft for a staged track to its latest saved cues. */
function getEditedStagedCues(
  staged: { jobId: string; result?: MediaSubtitlesResult },
  get: Getter
): readonly SubtitleCue[] {
  const saving = get(savingStagedCuesAtom).get(staged.jobId);
  return (
    saving ??
    (staged.result?.ok
      ? applyCueEdits(staged.result.cues, get(cueEditsAtom).get(staged.jobId))
      : NO_CUES)
  );
}

/** The upper lane's cues in selection order. */
const primaryCuesAtom = atom<readonly SubtitleCue[]>((get) => {
  const staged = get(primaryStagedSubtitleAtom);
  if (staged) return getEditedStagedCues(staged, get);
  const index = get(primarySubtitleIndexAtom);
  return index === undefined ? NO_CUES : get(editedCuesFamily(index));
});

const secondaryCuesAtom = atom((get) => {
  const secondary = get(secondarySubtitleAtom);
  if (!secondary) return undefined;
  if (typeof secondary.key === 'number') {
    return get(editedCuesFamily(secondary.key));
  }
  return secondary.staged
    ? getEditedStagedCues(secondary.staged, get)
    : NO_CUES;
});

/** Language matches are UI data and never alter the cue snapshots. */
function getCueLanguages(
  get: Getter,
  key: number | string | undefined,
  cues: readonly SubtitleCue[],
  stagedLanguage?: string
): CueLanguages | undefined {
  if (key === undefined) return undefined;
  const language =
    typeof key === 'number'
      ? get(loadedMediaAtom)?.streams.find(({ index }) => index === key)
          ?.language
      : stagedLanguage;
  if (language !== MERGED_SUBTITLE_LANGUAGE) return undefined;
  return matchCueLanguages(cues, key, get(cueLanguageSourcesAtom));
}

const primaryCueLanguagesAtom = atom((get) => {
  const staged = get(primaryStagedSubtitleAtom);
  return getCueLanguages(
    get,
    staged?.jobId ?? get(primarySubtitleIndexAtom),
    get(primaryCuesAtom),
    staged?.stream.language
  );
});

const secondaryCueLanguagesAtom = atom((get) => {
  const secondary = get(secondarySubtitleAtom);
  return getCueLanguages(
    get,
    secondary?.key,
    get(secondaryCuesAtom) ?? NO_CUES,
    secondary?.staged?.stream.language
  );
});

const editedCueLanguagesAtom = atom((get) =>
  get(editingSecondarySubtitleAtom)
    ? get(secondaryCueLanguagesAtom)
    : get(primaryCueLanguagesAtom)
);

/** The active lane's cues, including its unsaved edits. */
const editedCuesAtom = atom((get) =>
  get(editingSecondarySubtitleAtom)
    ? (get(secondaryCuesAtom) ?? NO_CUES)
    : get(primaryCuesAtom)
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
  const key = get(editedCueKeyAtom);
  const edits = key === undefined ? undefined : get(cueEditsAtom).get(key);
  return edits !== undefined && !isEmptyCueEdits(edits);
});

const canSaveCuesAtom = atom((get) => {
  const status = get(editedReadStateAtom)?.status;
  return (
    !get(readOnlySubtitleAtom) &&
    get(hasUnsavedCueEditsAtom) &&
    get(editedCuesAtom).length > 0 &&
    status !== 'loading' &&
    status !== 'failed'
  );
});

const exportableSubtitleAtom = atom((get) => {
  const stream = get(editedStreamAtom);
  return stream && subtitleCodecKind(stream.codec) === 'text'
    ? stream
    : undefined;
});

/**
 * The overlay track's cues, as edited — empty while subtitles are off.
 * `PanelVideo` derives the cue at the LIVE playback position per animation
 * frame itself (boundary-exact, no polling — see
 * `renderer/shared/playback`); following the EDITED cues means text edits
 * show up live.
 */
const overlayCuesAtom = atom<readonly SubtitleCue[]>((get) => {
  const staged = get(overlayStagedSubtitleAtom);
  if (staged) return getEditedStagedCues(staged, get);
  const key = get(overlaySubtitleKeyAtom);
  return typeof key === 'number' ? get(editedCuesFamily(key)) : NO_CUES;
});

const store = getDefaultStore();

/** Applies `update` to one stream's overlay, dropping it when it no-ops. */
function updateCueEdits(
  key: number | string,
  update: (edits: CueEdits) => CueEdits
): void {
  const edits = new Map(store.get(cueEditsAtom));
  const next = update(edits.get(key) ?? EMPTY_CUE_EDITS);
  if (isEmptyCueEdits(next)) edits.delete(key);
  else edits.set(key, next);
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

/** Clears the selected cue while leaving the editor on its current track. */
function clearCueSelection(): void {
  store.set(selectedCueIndexAtom, undefined);
}

/** Opens the upper lane's cue in the editor. */
function selectPrimaryTimelineCue(cueIndex: number): void {
  store.set(editingSecondarySubtitleAtom, false);
  selectCue(cueIndex);
}

/** Opens the lower lane's cue in the editor. */
function selectSecondaryTimelineCue(cueIndex: number): void {
  store.set(editingSecondarySubtitleAtom, true);
  selectCue(cueIndex);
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
  if (store.get(readOnlySubtitleAtom)) return;
  const staged = store.get(editedStagedSubtitleAtom);
  if (staged) {
    changeStagedCue(staged, cueIndex, cue);
    return;
  }
  const streamIndex = store.get(editedSubtitleIndexAtom);
  if (streamIndex === undefined) return;
  changeStreamCue(streamIndex, cueIndex, cue);
}

/** Applies a cue override to its owning embedded stream. */
function changeStreamCue(
  streamIndex: number,
  cueIndex: number,
  cue: SubtitleCue
): void {
  const original = store.get(loadedMediaAtom)?.cuesByStream.get(streamIndex)?.[
    cueIndex
  ];
  if (original) applyCueOverride(streamIndex, cueIndex, cue, original);
}

/** Applies a cue override using the staged job ID so row shifts are harmless. */
function changeStagedCue(
  staged: { jobId: string; editable: boolean; result?: MediaSubtitlesResult },
  cueIndex: number,
  cue: SubtitleCue
): void {
  if (!staged.editable || store.get(savingStagedCuesAtom).has(staged.jobId))
    return;
  const original = staged.result?.ok ? staged.result.cues[cueIndex] : undefined;
  if (original) applyCueOverride(staged.jobId, cueIndex, cue, original);
}

/** Records text and timing differences against the latest saved cue. */
function applyCueOverride(
  key: number | string,
  cueIndex: number,
  cue: SubtitleCue,
  original: SubtitleCue
): void {
  updateCueEdits(key, (edits) =>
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
  if (store.get(readOnlySubtitleAtom)) return;
  const key = store.get(editedCueKeyAtom);
  if (key === undefined) return;
  updateCueEdits(key, (edits) => ({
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
  if (!store.get(canSaveCuesAtom)) return;
  const media = store.get(loadedMediaAtom);
  const stream = store.get(editedStreamAtom);
  if (!media || !stream) return;
  const staged = store.get(editedStagedSubtitleAtom);
  if (staged) {
    const { jobId } = staged;
    const cues = store.get(editedCuesAtom);
    store.set(savingStagedCuesAtom, (current) =>
      new Map(current).set(jobId, cues)
    );
    void saveStagedSubtitleCues(jobId, cues)
      .then(() => updateCueEdits(jobId, () => EMPTY_CUE_EDITS))
      .catch((error: unknown) => {
        log.error(`Could not save staged subtitle #${stream.index}:`, error);
      })
      .finally(() =>
        store.set(
          savingStagedCuesAtom,
          (current) => new Map([...current].filter(([id]) => id !== jobId))
        )
      );
    return;
  }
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
export function exportCues(start = false): void {
  const stream = store.get(exportableSubtitleAtom);
  if (stream) extractStream(stream.index, start);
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
  const { min, max } = timelineWindowBounds(store.get(playbackDurationAtom));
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
  /** Whether the panel is showing the Timeline's second subtitle track. */
  secondaryTrack: boolean;
  /** Whether this is a read-only preview of an external subtitle. */
  readOnly: boolean;
  /** The stream being edited, if any (the panel's header summary). */
  stream: SubtitleStreamDescriptor | undefined;
  /** Its cues, as edited (overlay applied), in file order. */
  cues: readonly SubtitleCue[];
  /** Inferred language tags by full cue index. */
  cueLanguages?: readonly (string | undefined)[];
  /** Playback duration, or zero while it is unknown. */
  duration: Milliseconds;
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
  exportCues: (start?: boolean) => void;
  canSave: boolean;
  canExport: boolean;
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
    secondaryTrack: useAtomValue(editingSecondarySubtitleAtom),
    readOnly: useAtomValue(readOnlySubtitleAtom),
    stream: useAtomValue(editedStreamAtom),
    cues: useAtomValue(editedCuesAtom),
    cueLanguages: useAtomValue(editedCueLanguagesAtom)?.byCue,
    duration: useAtomValue(playbackDurationAtom),
    readState: useAtomValue(editedReadStateAtom),
    search,
    setSearch,
    selectedIndex: useAtomValue(clampedSelectedCueAtom),
    selectCue,
    changeCue,
    offsetCues,
    saveAsStream: saveCuesAsStream,
    exportCues,
    canSave: useAtomValue(canSaveCuesAtom),
    canExport: useAtomValue(exportableSubtitleAtom) !== undefined,
  };
}

/** What {@link useTimeline} returns — feeds `Timeline`. */
export type TimelineView = {
  /** The edited stream's cues, as edited. */
  cues: readonly SubtitleCue[];
  /** The second selected stream's cues, when a second lane is needed. */
  secondaryCues: readonly SubtitleCue[] | undefined;
  /** UI-only language matches within each subtitle track. */
  cueLanguages?: CueLanguages;
  secondaryCueLanguages?: CueLanguages;
  /** Opens a cue from the second lane in the editor. */
  selectSecondaryCue: ((cueIndex: number) => void) | undefined;
  /** Edits the second embedded stream's cues by their index. */
  changeSecondaryCue:
    ((cueIndex: number, cue: SubtitleCue) => void) | undefined;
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
  /** Index of the selected cue in the upper lane, if any. */
  selectedIndex: number | undefined;
  /** Index of the selected cue in the lower lane, if any. */
  secondarySelectedIndex: number | undefined;
  /** Clears the cue selection shared by the Timeline and the cue table. */
  clearCueSelection: () => void;
  /** Selects a cue block (see {@link selectCue}). */
  selectCue: (cueIndex: number) => void;
  /** Edits a cue's times — the timeline's block drags (see {@link changeCue}). */
  changeCue: ((cueIndex: number, cue: SubtitleCue) => void) | undefined;
  /** Whether the window can be narrowed or widened. */
  canZoomIn: boolean;
  canZoomOut: boolean;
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
  const secondaryCues = useAtomValue(secondaryCuesAtom);
  const secondary = useAtomValue(secondarySubtitleAtom);
  const secondaryKey = secondary?.key;
  const secondaryStaged = secondary?.staged;
  const primaryStaged = useAtomValue(primaryStagedSubtitleAtom);
  const savingStagedCues = useAtomValue(savingStagedCuesAtom);
  const primaryIndex = useAtomValue(primarySubtitleIndexAtom);
  const editingSecondary = useAtomValue(editingSecondarySubtitleAtom);
  const selectedIndex = useAtomValue(clampedSelectedCueAtom);
  const duration = useAtomValue(playbackDurationAtom);
  const windowDuration = useAtomValue(effectiveTimelineWindowAtom);
  const { min, max } = timelineWindowBounds(duration);
  return {
    cues: useAtomValue(primaryCuesAtom),
    cueLanguages: useAtomValue(primaryCueLanguagesAtom),
    secondaryCueLanguages: useAtomValue(secondaryCueLanguagesAtom),
    secondaryCues,
    selectSecondaryCue: secondaryCues ? selectSecondaryTimelineCue : undefined,
    changeSecondaryCue:
      typeof secondaryKey === 'number'
        ? (index, cue) => changeStreamCue(secondaryKey, index, cue)
        : secondaryStaged?.editable &&
            !savingStagedCues.has(secondaryStaged.jobId)
          ? (index, cue) => changeStagedCue(secondaryStaged, index, cue)
          : undefined,
    clock: useAtomValue(playbackClockAtom),
    duration,
    windowDuration,
    waveform: useAtomValue(selectedWaveformAtom),
    selectedIndex: editingSecondary ? undefined : selectedIndex,
    secondarySelectedIndex: editingSecondary ? selectedIndex : undefined,
    clearCueSelection,
    selectCue: selectPrimaryTimelineCue,
    changeCue:
      primaryIndex !== undefined
        ? (index, cue) => changeStreamCue(primaryIndex, index, cue)
        : primaryStaged?.editable && !savingStagedCues.has(primaryStaged.jobId)
          ? (index, cue) => changeStagedCue(primaryStaged, index, cue)
          : undefined,
    canZoomIn: windowDuration > min,
    canZoomOut: windowDuration < max,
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
