import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';
import type { Getter } from 'jotai/vanilla';
import { useCallback } from 'react';

import { discardJob, readMediaSubtitles } from '@renderer/api';
import { cueKey, preserveCueKey } from '@renderer/shared/cue-identity';
import type {
  ChangeTimelineCue,
  CueSelectionModifiers,
  MoveCueGroup,
} from '@renderer/shared/cue-move';
import type { PlaybackClock } from '@renderer/shared/playback';
import { playbackPositionAt } from '@renderer/shared/playback';
import { matchCueLanguages } from '@renderer/shared/subtitle-cue-languages';
import type { CueLanguages } from '@renderer/shared/subtitle-cue-languages';
import type { MediaSubtitlesResult } from '@shared/api';
import { isEditableJob, MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';
import { cueIndicesByStart, subtitleCodecKind } from '@shared/media';
import type { SubtitleCue, SubtitleStreamDescriptor } from '@shared/media';
import type { SubtitleEncodingChoice } from '@shared/media/subtitle-encodings';
import type { Milliseconds } from '@shared/types';
import { fileStem, siblingFilePath } from '@shared/utils/file-path';
import { stripSubtitleMarkup } from '@shared/utils/subtitle-markup';

import { jobsAtom, saveStagedSubtitleCues, stageJob } from './jobs';
import {
  applyCueEdits,
  EMPTY_CUE_EDITS,
  haveSameCues,
  isEmptyCueEdits,
  withTextOverride,
  withCueGroupShift,
  withTimeShift,
  type CueEdits,
} from './private/cue-edits';
import {
  cueEditsAtom,
  cueSearchAtom,
  editingSecondarySubtitleAtom,
  primarySubtitleIndexAtom,
  selectedCueIndexAtom,
  selectedCueIndicesAtom,
  timelineWindowDurationAtom,
} from './private/subtitle-editing-atoms';
import {
  recordCueAction,
  restoreWorkspaceHistory,
} from './private/workspace-history';
import {
  cueLanguageSourcesAtom,
  downloadedSubtitleRatesAtom,
  extractStream,
  loadedMediaAtom,
  isDemoVideoAtom,
  subtitleWorkspaceGeneration,
  mediaFrameRateAtom,
  overlayStagedSubtitleAtom,
  overlaySubtitleKeyAtom,
  playbackClockAtom,
  playbackDurationAtom,
  primaryStagedSubtitleAtom,
  reopenSubtitle,
  secondarySubtitleAtom,
  seek,
  selectedWaveformAtom,
  stagedSubtitleOriginalFamily,
} from './workspace';
import type { SubtitleReadState, WaveformState } from './workspace';

/**
 * Subtitle-editing state: which stream the editor targets, the cue-edit
 * overlay (offset, per-cue text/time overrides and optional cue list — the
 * pristine cues in `loadedMediaAtom` are never touched), cue
 * selection/search, and the timeline window. Each cue edit stages the latest snapshot in the track’s pending job.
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

/** Whether the track has a revision frozen in a queued or running job. */
const readOnlySubtitleAtom = atom((get) => {
  const staged = get(editedStagedSubtitleAtom);
  if (staged) return !staged.editable;
  return hasFrozenSubtitleJob(get, get(editedSubtitleIndexAtom));
});

function hasFrozenSubtitleJob(get: Getter, index: number | undefined): boolean {
  const path = get(loadedMediaAtom)?.file.path;
  return get(jobsAtom).some(
    (job) =>
      job.type === 'add-stream' &&
      job.input.source.path === path &&
      job.input.replacesStream !== undefined &&
      job.input.replacesStream === index &&
      (job.status === 'queued' ||
        job.status === 'running' ||
        job.workspaceFailure === true)
  );
}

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
  if (index === undefined) return undefined;
  if (get(cueEditsAtom).get(index)?.cueList) return { status: 'ready' };
  return get(loadedMediaAtom)?.subtitleReads.get(index);
});

/** Applies cue edits to the staged track's original content. */
function getEditedStagedCues(
  staged: {
    jobId: string;
    result?: MediaSubtitlesResult;
    original?: MediaSubtitlesResult;
  },
  get: Getter
): readonly SubtitleCue[] {
  const edits = get(cueEditsAtom).get(staged.jobId);
  const result = staged.original ?? staged.result;
  return result?.ok ? applyCueEdits(result.cues, edits) : NO_CUES;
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

function originalCues(get: Getter, key: number | string) {
  if (typeof key === 'number')
    return get(loadedMediaAtom)?.cuesByStream.get(key);
  const result = get(stagedSubtitleOriginalFamily(key));
  return result?.ok ? result.cues : undefined;
}

const subtitleDistributionAtom = atom((get) => {
  const key = get(editedCueKeyAtom);
  const cues = get(editedCuesAtom);
  if (key === undefined || get(readOnlySubtitleAtom)) return undefined;
  const selected = get(selectedCueIndicesAtom);
  if (selected.size < 3)
    return { reason: 'Select at least three cues to distribute.' };
  const edits = get(cueEditsAtom).get(key);
  const sourceCues = edits?.distributionSource ?? originalCues(get, key);
  if (!sourceCues) return { reason: 'The source cue timings are unavailable.' };

  const sources = new Map(sourceCues.map((cue) => [cueKey(cue), cue]));
  const ordered = [...selected]
    .flatMap((index) => {
      const cue = cues[index];
      return cue ? [{ cue, source: sources.get(cueKey(cue)) ?? cue }] : [];
    })
    .sort((a, b) => a.source.start - b.source.start);
  const first = ordered[0];
  const last = ordered.at(-1);
  if (!first || !last || ordered.length < 3)
    return { reason: 'Select at least three cues to distribute.' };
  if (last.source.start <= first.source.start)
    return { reason: 'Choose anchors with different source start times.' };
  if (last.cue.start <= first.cue.start)
    return { reason: 'The last anchor must start after the first anchor.' };

  const interior = new Map(
    ordered.slice(1, -1).map(({ cue, source }) => [cue, source])
  );

  return { key, interior, first, last };
});

const subtitleConversionAtom = atom((get) => {
  const key = get(editedCueKeyAtom);
  if (
    key === undefined ||
    get(readOnlySubtitleAtom) ||
    get(editedCuesAtom).length === 0
  )
    return undefined;

  return {
    key,
    sourceFps:
      get(cueEditsAtom).get(key)?.frameRate ??
      (typeof key === 'string'
        ? get(downloadedSubtitleRatesAtom).get(key)
        : undefined),
    mediaFps: get(mediaFrameRateAtom),
  };
});

/** The cue selection, clamped: `undefined` when it outlived the cue list. */
const clampedSelectedCueAtom = atom<number | undefined>((get) => {
  const index = get(selectedCueIndexAtom);
  return index !== undefined && index < get(editedCuesAtom).length
    ? index
    : undefined;
});

/** Re-read the original packets. Never apply a late result over another revision. */
async function reopenEmbeddedSubtitle(
  index: number,
  encoding: SubtitleEncodingChoice
): Promise<string | undefined> {
  const media = store.get(loadedMediaAtom);
  const generation = subtitleWorkspaceGeneration();
  const previous = store.get(cueEditsAtom).get(index);
  if (!media || store.get(readOnlySubtitleAtom)) return;
  if (encoding === 'original') {
    if (previous?.encoding) revertCues();
    return;
  }
  const result = await readMediaSubtitles(media.file.path, index, encoding);
  if (
    generation !== subtitleWorkspaceGeneration() ||
    store.get(editedCueKeyAtom) !== index ||
    store.get(cueEditsAtom).get(index) !== previous ||
    store.get(readOnlySubtitleAtom)
  )
    return;
  const original = media.cuesByStream.get(index);
  if (
    !result.ok ||
    !result.cues.length ||
    result.cues.length < (original?.length ?? 0)
  ) {
    return 'Could not read all cues. Try another encoding.';
  }
  if (!original) {
    // A failed initial scan has no base list. Keep its failure state for Revert.
    const current = store.get(loadedMediaAtom);
    if (!current) return;
    store.set(loadedMediaAtom, {
      ...current,
      cuesByStream: new Map(current.cuesByStream).set(index, NO_CUES),
    });
  }
  updateCueEdits(index, () => ({
    ...EMPTY_CUE_EDITS,
    cueList: result.cues,
    encoding: {
      value: encoding,
      source: result.sourceEncoding ?? encoding,
      cues: result.cues,
    },
  }));
  clearCueSelection();
}

/** Whether the edited stream has unapplied cue edits. */
const hasUnsavedCueEditsAtom = atom((get) => {
  const key = get(editedCueKeyAtom);
  const edits = key === undefined ? undefined : get(cueEditsAtom).get(key);
  return (
    edits !== undefined &&
    (!isEmptyCueEdits(edits) ||
      edits.frameRate !== undefined ||
      edits.distributionSource !== undefined)
  );
});

const hasPendingCueEditsAtom = atom((get) => {
  const key = get(editedCueKeyAtom);
  if (key === undefined) return false;
  const edits = get(cueEditsAtom).get(key);
  return edits !== undefined && !isEmptyCueEdits(edits);
});

const canRevertCuesAtom = atom((get) => {
  const status = get(editedReadStateAtom)?.status;
  return (
    !get(readOnlySubtitleAtom) &&
    get(hasUnsavedCueEditsAtom) &&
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
const cueRevealRequestAtom = atom(0);

// This clipboard follows the renderer session across media changes.
let copiedCues: readonly SubtitleCue[] = NO_CUES;

/** Jobs removed while synchronizing a cue revision, including an Undo. */
const discardedCueJobs = new Set<string>();

let previousJobs = store.get(jobsAtom);
store.sub(jobsAtom, () => {
  const jobs = store.get(jobsAtom);
  const before = previousJobs;
  previousJobs = jobs;
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  for (const job of before) {
    if (
      job.type !== 'add-stream' ||
      job.input.source.path !== media.file.path ||
      job.input.replacesStream === undefined ||
      !job.input.editedCues
    )
      continue;
    const key = job.input.replacesStream;
    const current = jobs.find(({ id }) => id === job.id);
    const revisions = store.get(cueEditsAtom);
    const edits = revisions.get(key);
    const original = media.cuesByStream.get(key);
    if (
      !edits ||
      !original ||
      !haveSameCues(applyCueEdits(original, edits), job.input.editedCues)
    )
      continue;
    if (
      (job.status !== 'done' && current?.status === 'done') ||
      (!current &&
        !discardedCueJobs.has(job.id) &&
        (isEditableJob(job) ||
          job.status === 'queued' ||
          job.workspaceFailure === true))
    ) {
      const next = new Map(revisions);
      next.delete(key);
      store.set(cueEditsAtom, next);
    }
  }
});

/** Applies `update` to one stream's overlay, dropping it when it no-ops. */
function updateCueEdits(
  key: number | string,
  update: (edits: CueEdits) => CueEdits,
  editGroup?: object
): void {
  if (typeof key === 'number' && hasFrozenSubtitleJob(store.get, key)) return;
  const previous = store.get(cueEditsAtom).get(key);
  let next = update(previous ?? EMPTY_CUE_EDITS);
  if (next === previous) return;
  if (previous?.encoding && !next.encoding && !isEmptyCueEdits(next)) {
    next = { ...next, encoding: previous.encoding };
  }
  const original = originalCues(store.get, key);
  if (!original) return;
  const cues = applyCueEdits(original, next);
  const unchanged = isEmptyCueEdits(next) || haveSameCues(cues, original);
  const { frameRate, distributionSource } = next;
  const revision = unchanged
    ? frameRate === undefined && distributionSource === undefined
      ? undefined
      : { ...EMPTY_CUE_EDITS, frameRate, distributionSource }
    : next;
  if (
    previous?.frameRate === frameRate &&
    previous?.distributionSource === distributionSource &&
    haveSameCues(applyCueEdits(original, previous), cues)
  )
    return;

  const edits = new Map(store.get(cueEditsAtom));
  if (revision) edits.set(key, revision);
  else edits.delete(key);
  store.set(cueEditsAtom, edits);
  recordCueAction(() => stageCueEdits(key, unchanged ? undefined : cues), {
    group: editGroup,
    cue: { key, before: previous, after: revision },
    sameCue: (before, after) =>
      before?.frameRate === after?.frameRate &&
      before?.distributionSource === after?.distributionSource &&
      haveSameCues(
        applyCueEdits(original, before),
        applyCueEdits(original, after)
      ),
  });
}

function prepareCueSelection(): () => void {
  const key = store.get(editedCueKeyAtom);
  const before = store.get(editedCuesAtom);
  const selected = new Set(
    [...store.get(selectedCueIndicesAtom)]
      .map((index) => before[index])
      .filter((cue) => cue !== undefined)
      .map(cueKey)
  );
  const anchor = before[store.get(selectedCueIndexAtom) ?? -1];
  return () => {
    if (key !== store.get(editedCueKeyAtom)) return;
    const restored = store.get(editedCuesAtom);
    store.set(
      selectedCueIndicesAtom,
      new Set(
        restored.flatMap((cue, index) =>
          selected.has(cueKey(cue)) ? [index] : []
        )
      )
    );
    const index = anchor
      ? restored.findIndex((cue) => cueKey(cue) === cueKey(anchor))
      : -1;
    store.set(selectedCueIndexAtom, index < 0 ? undefined : index);
  };
}

/** Reverses the latest pending workspace action. */
export function undoWorkspaceEdit(): void {
  restoreWorkspaceHistory('undo', prepareCueSelection);
}

/** Reapplies the last undone pending workspace action. */
export function redoWorkspaceEdit(): void {
  restoreWorkspaceHistory('redo', prepareCueSelection);
}

/**
 * Selects a cue (table row or timeline block — they share this selection)
 * and normally seeks playback to its start on an unmodified click.
 *
 * @param cueIndex - Index into the full cue list.
 * @param modifiers - Keys held during selection.
 * @param seekToStart - Whether selection may seek to the cue start.
 */
export function selectCue(
  cueIndex: number,
  modifiers?: CueSelectionModifiers,
  seekToStart = true
): void {
  const cues = store.get(editedCuesAtom);
  const cue = cues[cueIndex];
  if (!cue) return;
  const anchor = store.get(selectedCueIndexAtom);
  const hasAnchor = anchor !== undefined && cues[anchor] !== undefined;
  if (modifiers?.shiftKey && hasAnchor) {
    const order = cueIndicesByStart(cues);
    const start = order.indexOf(anchor);
    const end = order.indexOf(cueIndex);
    store.set(
      selectedCueIndicesAtom,
      new Set(order.slice(Math.min(start, end), Math.max(start, end) + 1))
    );
    return;
  }
  if (!modifiers?.shiftKey && (modifiers?.ctrlKey || modifiers?.metaKey)) {
    const selected = new Set(store.get(selectedCueIndicesAtom));
    if (!selected.delete(cueIndex)) selected.add(cueIndex);
    if (!hasAnchor) store.set(selectedCueIndexAtom, cueIndex);
    store.set(selectedCueIndicesAtom, selected);
    return;
  }
  store.set(selectedCueIndexAtom, cueIndex);
  store.set(selectedCueIndicesAtom, new Set([cueIndex]));
  if (seekToStart && !modifiers?.shiftKey) seek(cue.start);
}

/** Updates selection strictly before or after its anchor. */
export function selectCuesRelativeToAnchor(
  direction: -1 | 1,
  select: boolean
): void {
  const anchor = store.get(selectedCueIndexAtom);
  const cues = store.get(editedCuesAtom);
  const cue = anchor === undefined ? undefined : cues[anchor];
  if (!cue) return;
  const selected = new Set(store.get(selectedCueIndicesAtom));
  cues.forEach(({ start }, index) => {
    if ((start - cue.start) * direction <= 0) return;
    if (select) selected.add(index);
    else selected.delete(index);
  });
  store.set(selectedCueIndicesAtom, selected);
}

/** Clears the cue selection while leaving the editor on its current track. */
function clearCueSelection(): void {
  store.set(selectedCueIndexAtom, undefined);
  store.set(selectedCueIndicesAtom, new Set());
}

/** Opens the upper lane's cue in the editor. */
function selectPrimaryTimelineCue(
  cueIndex: number,
  modifiers?: CueSelectionModifiers,
  seekToStart?: boolean
): void {
  if (store.get(editingSecondarySubtitleAtom)) clearCueSelection();
  store.set(editingSecondarySubtitleAtom, false);
  selectTimelineCue(cueIndex, modifiers, seekToStart);
}

/** Opens the lower lane's cue in the editor. */
function selectSecondaryTimelineCue(
  cueIndex: number,
  modifiers?: CueSelectionModifiers,
  seekToStart?: boolean
): void {
  if (!store.get(editingSecondarySubtitleAtom)) clearCueSelection();
  store.set(editingSecondarySubtitleAtom, true);
  selectTimelineCue(cueIndex, modifiers, seekToStart);
}

/** Selects the row even when a search currently excludes it. */
function selectTimelineCue(
  cueIndex: number,
  modifiers?: CueSelectionModifiers,
  seekToStart?: boolean
): void {
  const cue = store.get(editedCuesAtom)[cueIndex];
  const query = store.get(cueSearchAtom).trim().toLowerCase();
  if (
    cue &&
    query &&
    !stripSubtitleMarkup(cue.text).toLowerCase().includes(query)
  ) {
    store.set(cueSearchAtom, '');
  }
  selectCue(cueIndex, modifiers, seekToStart);
  store.set(cueRevealRequestAtom, (request) => request + 1);
}

/** Selects matching cues in search order and reveals the first match. */
function selectMatchingCues(indices: readonly number[]): void {
  const first = indices[0];
  if (first === undefined) return;
  selectTimelineCue(first);
  store.set(selectedCueIndicesAtom, new Set(indices));
}

/**
 * Edits one cue — text and/or times — as overrides in the overlay, never in
 * the pristine cues. Restoring a cue's original text (or times) removes that
 * override, so the overlay stays a minimal diff.
 *
 * @param cueIndex - Index into the full cue list.
 * @param cue - The cue as it should read after the edit.
 * @param editGroup - Identity shared by updates from one text edit.
 */
export function changeCue(
  cueIndex: number,
  cue: SubtitleCue,
  editGroup?: object
): void {
  if (store.get(readOnlySubtitleAtom)) return;
  const staged = store.get(editedStagedSubtitleAtom);
  if (staged) {
    changeStagedCue(staged, cueIndex, cue, editGroup);
    return;
  }
  const streamIndex = store.get(editedSubtitleIndexAtom);
  if (streamIndex === undefined) return;
  changeStreamCue(streamIndex, cueIndex, cue, editGroup);
}

/** Applies multiple text replacements in one subtitle edit and staging update. */
function replaceCueTexts(replacements: ReadonlyMap<number, string>): void {
  const key = store.get(editedCueKeyAtom);
  if (key === undefined || store.get(readOnlySubtitleAtom)) return;
  const pristine = originalCues(store.get, key);
  if (!pristine) return;

  updateCueEdits(key, (edits) => {
    const source = edits.cueList ?? pristine;
    const textOverrides = new Map(edits.textOverrides);
    for (const [index, text] of replacements) {
      const original = source[index];
      if (!original) continue;
      if (text === original.text) textOverrides.delete(index);
      else textOverrides.set(index, text);
    }
    return { ...edits, textOverrides };
  });
}

/** Applies a cue override to its owning embedded stream. */
function changeStreamCue(
  streamIndex: number,
  cueIndex: number,
  cue: SubtitleCue,
  gesture?: object
): void {
  const original = store.get(loadedMediaAtom)?.cuesByStream.get(streamIndex)?.[
    cueIndex
  ];
  applyCueOverride(streamIndex, cueIndex, cue, original, gesture);
}

/** Applies a cue override using the staged job ID so row shifts are harmless. */
function changeStagedCue(
  staged: { jobId: string; editable: boolean; original?: MediaSubtitlesResult },
  cueIndex: number,
  cue: SubtitleCue,
  gesture?: object
): void {
  if (!staged.editable) return;
  const original = staged.original?.ok
    ? staged.original.cues[cueIndex]
    : undefined;
  applyCueOverride(staged.jobId, cueIndex, cue, original, gesture);
}

/** Applies one drag delta to the originating track's cue group. */
function moveTrackCues(
  key: number | string | undefined,
  staged:
    | { jobId: string; editable: boolean; original?: MediaSubtitlesResult }
    | undefined,
  targets: Parameters<MoveCueGroup>[0],
  shift: Milliseconds,
  gesture: object
): void {
  if (typeof key === 'number') {
    const cues = store.get(loadedMediaAtom)?.cuesByStream.get(key);
    if (cues)
      updateCueEdits(
        key,
        (edits) => withCueGroupShift(edits, cues, targets, shift),
        gesture
      );
  } else if (staged?.editable && staged.original?.ok) {
    const { cues } = staged.original;
    updateCueEdits(
      staged.jobId,
      (edits) => withCueGroupShift(edits, cues, targets, shift),
      gesture
    );
  }
}

/** Records text and timing differences against the latest saved cue. */
function applyCueOverride(
  key: number | string,
  cueIndex: number,
  cue: SubtitleCue,
  pristine: SubtitleCue | undefined,
  gesture?: object
): void {
  updateCueEdits(
    key,
    (edits) => {
      const original =
        edits.cueList === undefined ? pristine : edits.cueList[cueIndex];
      if (!original) return edits;
      return withTimeShift(
        withTextOverride(edits, cueIndex, cue.text, original.text),
        cueIndex,
        cue.start,
        cue.end,
        original
      );
    },
    gesture
  );
}

/** Returns the cue-list destination once the editable track is ready. */
function cueInsertionKey(): number | string | undefined {
  const key = store.get(editedCueKeyAtom);
  const status = store.get(editedReadStateAtom)?.status;
  if (
    key === undefined ||
    store.get(readOnlySubtitleAtom) ||
    status === 'loading' ||
    status === 'failed'
  )
    return;
  return key;
}

/** Inserts a blank cue after the given row, or at the playhead. */
function addCueAfter(index?: number): void {
  const key = cueInsertionKey();
  if (key === undefined) return;
  const cues = store.get(editedCuesAtom);
  if (index !== undefined && !cues[index]) return;

  const position = index === undefined ? cues.length : index + 1;
  const duration = store.get(playbackDurationAtom);
  const start =
    index === undefined
      ? Math.max(
          0,
          Math.min(
            Math.round(
              playbackPositionAt(
                store.get(playbackClockAtom),
                performance.now()
              )
            ),
            duration > 0 ? duration - 1 : Infinity
          )
        )
      : cues[index]!.end;
  const nextStart = cues.reduce(
    (next, cue) => (cue.start > start ? Math.min(next, cue.start) : next),
    Infinity
  );
  const end = Math.min(
    start + 2_000,
    nextStart,
    duration > start ? duration : Infinity
  );
  updateCueEdits(key, (edits) => ({
    ...EMPTY_CUE_EDITS,
    frameRate: edits.frameRate,
    distributionSource: edits.distributionSource,
    cueList: cues.toSpliced(position, 0, { start, end, text: '' }),
  }));
  store.set(cueSearchAtom, '');
  selectCue(position);
  store.set(cueRevealRequestAtom, (request) => request + 1);
}

/** Inserts a cue on the active editable track at the playhead. */
export function addCueAtPlayhead(): void {
  addCueAfter();
}

/** Copies the selected cues with times relative to their earliest start. */
export function copySelectedCues(): void {
  const selection = store.get(selectedCueIndicesAtom);
  if (selection.size === 0) return;
  const cues = store
    .get(editedCuesAtom)
    .filter((_, index) => selection.has(index))
    .sort((a, b) => a.start - b.start);
  const first = cues[0];
  if (!first) return;
  copiedCues = cues.map(({ start, end, text }) => ({
    start: start - first.start,
    end: end - first.start,
    text,
  }));
}

/** Inserts the copied cues as one edit anchored to the current playhead. */
export function pasteCuesAtPlayhead(): void {
  if (copiedCues.length === 0) return;
  const key = cueInsertionKey();
  if (key === undefined) return;

  const cues = store.get(editedCuesAtom);
  const position = Math.round(
    playbackPositionAt(store.get(playbackClockAtom), performance.now())
  );
  const pasted = copiedCues.map(({ start, end, text }) => ({
    start: position + start,
    end: position + end,
    text,
  }));
  updateCueEdits(key, (edits) => ({
    ...EMPTY_CUE_EDITS,
    frameRate: edits.frameRate,
    distributionSource: edits.distributionSource,
    cueList: cues.concat(pasted),
  }));
  store.set(cueSearchAtom, '');
  store.set(selectedCueIndexAtom, cues.length);
  store.set(
    selectedCueIndicesAtom,
    new Set(pasted.map((_, index) => cues.length + index))
  );
  store.set(cueRevealRequestAtom, (request) => request + 1);
}

/** Deletes a row using the same selection and staging rules as bulk removal. */
function removeCue(index: number): void {
  removeCues(new Set([index]));
}

/** Deletes the current selection from the active subtitle track. */
export function removeSelectedCues(): void {
  removeCues(store.get(selectedCueIndicesAtom));
}

function removeCues(indices: ReadonlySet<number>): void {
  const key = store.get(editedCueKeyAtom);
  if (
    indices.size === 0 ||
    key === undefined ||
    store.get(readOnlySubtitleAtom)
  )
    return;
  const cues = store.get(editedCuesAtom);
  const indexByOriginal = new Map<number, number>();
  const cueList: SubtitleCue[] = [];
  for (const [index, cue] of cues.entries()) {
    if (indices.has(index)) continue;
    indexByOriginal.set(index, cueList.length);
    cueList.push(cue);
  }
  if (cueList.length === cues.length) return;

  const anchor = store.get(clampedSelectedCueAtom);
  let nextAnchor = anchor;
  if (anchor !== undefined && indices.has(anchor)) {
    const order = cueIndicesByStart(cues);
    const position = order.indexOf(anchor);
    nextAnchor =
      order.slice(position + 1).find((index) => indexByOriginal.has(index)) ??
      order.slice(0, position).findLast((index) => indexByOriginal.has(index));
  }
  const nextIndex =
    nextAnchor === undefined ? undefined : indexByOriginal.get(nextAnchor);
  const selected = store.get(selectedCueIndicesAtom);
  const remaining = new Set<number>();
  for (const index of selected) {
    const newIndex = indexByOriginal.get(index);
    if (newIndex !== undefined) remaining.add(newIndex);
  }
  if (
    remaining.size === 0 &&
    nextIndex !== undefined &&
    [...selected].some((index) => indices.has(index))
  )
    remaining.add(nextIndex);

  updateCueEdits(key, (edits) => ({
    ...EMPTY_CUE_EDITS,
    frameRate: edits.frameRate,
    distributionSource: edits.distributionSource,
    cueList,
  }));
  store.set(selectedCueIndicesAtom, remaining);
  store.set(selectedCueIndexAtom, nextIndex);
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

function retimeCue(
  cue: SubtitleCue,
  source: SubtitleCue,
  transform: (time: Milliseconds) => Milliseconds
): SubtitleCue {
  const start = Math.max(0, Math.round(transform(source.start)));
  const end = Math.max(
    start + (source.end > source.start ? 1 : 0),
    Math.round(transform(source.end))
  );
  if (cue.start === start && cue.end === end) return cue;
  const retimed = { ...cue, start, end };
  preserveCueKey(cue, retimed);
  return retimed;
}

/** Distributes the active selection, optionally scoped to the dialog's track. */
export function distributeSubtitleCues(
  key = store.get(editedCueKeyAtom)
): void {
  const distribution = store.get(subtitleDistributionAtom);
  if (
    key === undefined ||
    !distribution ||
    !('key' in distribution) ||
    distribution.key !== key
  )
    return;
  const { first, last, interior } = distribution;
  const ratio =
    (last.cue.start - first.cue.start) /
    (last.source.start - first.source.start);
  const transform = (time: Milliseconds) =>
    first.cue.start + (time - first.source.start) * ratio;
  const cueList = store.get(editedCuesAtom).map((cue) => {
    const source = interior.get(cue);
    return source ? retimeCue(cue, source, transform) : cue;
  });
  updateCueEdits(key, (edits) => ({
    ...EMPTY_CUE_EDITS,
    cueList,
    frameRate: edits.frameRate,
    distributionSource: cueList,
  }));
}

function convertSubtitleRate(
  key: number | string,
  sourceFps: number,
  targetFps: number
): void {
  if (
    store.get(subtitleConversionAtom)?.key !== key ||
    !Number.isFinite(sourceFps) ||
    sourceFps <= 0 ||
    !Number.isFinite(targetFps) ||
    targetFps <= 0 ||
    sourceFps === targetFps
  )
    return;

  const ratio = sourceFps / targetFps;
  const transform = (time: Milliseconds) => time * ratio;
  const cueList = store
    .get(editedCuesAtom)
    .map((cue) => retimeCue(cue, cue, transform));
  updateCueEdits(key, (edits) => ({
    ...EMPTY_CUE_EDITS,
    cueList,
    frameRate: targetFps,
    distributionSource: edits.distributionSource,
  }));
}

async function stageCueEdits(
  key: number | string,
  cues: readonly SubtitleCue[] | undefined
): Promise<void> {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  if (typeof key === 'string') {
    await saveStagedSubtitleCues(key, cues);
    return;
  }
  if (!cues) {
    const existing = store
      .get(jobsAtom)
      .find(
        (job) =>
          job.type === 'add-stream' &&
          isEditableJob(job) &&
          job.input.source.path === media.file.path &&
          job.input.replacesStream === key
      );
    if (existing) {
      discardedCueJobs.add(existing.id);
      try {
        await discardJob(existing.id);
      } finally {
        discardedCueJobs.delete(existing.id);
      }
    }
    return;
  }
  const name = `${fileStem(media.file.name)}.${key}.edited.srt`;
  const job = await stageJob('add-stream', {
    source: {
      ...media.file,
      remuxStreams: media.streams.map(
        ({ index, type, codec, title, flags }) => ({
          index,
          type,
          codec,
          title,
          flags,
        })
      ),
    },
    file: {
      path: siblingFilePath(media.file.path, name),
      name,
      container: 'srt',
    },
    replacesStream: key,
    editedCues: cues,
  });
  if (store.get(loadedMediaAtom)?.file.path !== media.file.path)
    await discardJob(job.id);
}

function revertCues(): void {
  if (!store.get(canRevertCuesAtom)) return;
  const key = store.get(editedCueKeyAtom);
  if (key === undefined) return;
  updateCueEdits(key, () => EMPTY_CUE_EDITS);
  clearCueSelection();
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

const embeddedEncodingAtom = atom<SubtitleEditing['encoding']>((get) => {
  const index = get(editedSubtitleIndexAtom);
  const stream = get(editedStreamAtom);
  if (
    index === undefined ||
    get(editedStagedSubtitleAtom) ||
    get(isDemoVideoAtom) ||
    !stream ||
    subtitleCodecKind(stream.codec) !== 'text'
  )
    return;
  const edits = get(cueEditsAtom).get(index);
  const encoding = edits?.encoding;
  const canReopen =
    !get(hasUnsavedCueEditsAtom) ||
    (encoding &&
      edits?.cueList &&
      !edits.offset &&
      !edits.textOverrides.size &&
      !edits.timeShifts.size &&
      !edits.frameRate &&
      !edits.distributionSource &&
      edits.cueList === encoding.cues);
  const warning =
    !encoding && get(editedCuesAtom).some((cue) => cue.text.includes('�'));
  const decoded = get(editedReadStateAtom)?.status === 'ready' && !warning;
  return {
    embedded: true,
    value: encoding?.value ?? 'original',
    source: encoding?.source ?? (decoded ? 'utf-8' : undefined),
    warning,
    onChange: canReopen
      ? (value) => reopenEmbeddedSubtitle(index, value)
      : undefined,
  };
});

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
  selectedIndices?: ReadonlySet<number>;
  cueRevealRequest: number;
  /** Selects a cue and seeks to it (see {@link selectCue}). */
  selectCue: typeof selectCue;
  /** Edits a cue's text and/or times (see {@link changeCue}). */
  changeCue: typeof changeCue;
  replaceCueTexts: typeof replaceCueTexts;
  revealCue: typeof selectTimelineCue;
  selectMatchingCues: typeof selectMatchingCues;
  addCueAfter: (cueIndex?: number) => void;
  removeCue: (cueIndex: number) => void;
  /** Shifts all cues (see {@link offsetCues}). */
  offsetCues: (delta: Milliseconds) => void;
  conversion:
    { key: number | string; sourceFps?: number; mediaFps?: number } | undefined;
  convertSubtitleRate: typeof convertSubtitleRate;
  distributeDisabledReason?: string;
  distributeSubtitleCues: typeof distributeSubtitleCues;
  /** Resets all cue edits on the current track. */
  revertCues: () => void;
  /** Stages an export of the edited stream (see {@link exportCues}). */
  exportCues: (start?: boolean) => void;
  canRevert: boolean;
  encoding?: {
    value: SubtitleEncodingChoice;
    embedded?: boolean;
    source?: string;
    warning?: boolean;
    onChange?: (
      value: SubtitleEncodingChoice
    ) => void | Promise<string | undefined>;
  };
  edited: boolean;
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
  const staged = useAtomValue(editedStagedSubtitleAtom);
  const hasEdits = useAtomValue(hasUnsavedCueEditsAtom);
  const embeddedEncoding = useAtomValue(embeddedEncodingAtom);
  return {
    encoding: staged?.encoding
      ? {
          value: staged.encoding,
          source: staged.original?.sourceEncoding,
          warning: staged.original?.decodingWarning,
          onChange:
            staged.editable && !hasEdits
              ? (value) => {
                  if (value !== 'original') reopenSubtitle(staged.jobId, value);
                }
              : undefined,
        }
      : embeddedEncoding,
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
    selectedIndices: useAtomValue(selectedCueIndicesAtom),
    cueRevealRequest: useAtomValue(cueRevealRequestAtom),
    selectCue,
    changeCue,
    replaceCueTexts,
    revealCue: selectTimelineCue,
    selectMatchingCues,
    addCueAfter,
    removeCue,
    offsetCues,
    conversion: useAtomValue(subtitleConversionAtom),
    convertSubtitleRate,
    distributeDisabledReason: useAtomValue(subtitleDistributionAtom)?.reason,
    distributeSubtitleCues,
    revertCues: revertCues,
    exportCues,
    canRevert: useAtomValue(canRevertCuesAtom),
    edited: useAtomValue(hasPendingCueEditsAtom),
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
  selectSecondaryCue: typeof selectCue | undefined;
  /** Edits the second embedded stream's cues by their index. */
  changeSecondaryCue: ChangeTimelineCue | undefined;
  moveSecondaryCueGroup?: MoveCueGroup;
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
  selectedIndices?: ReadonlySet<number>;
  /** Index of the selected cue in the lower lane, if any. */
  secondarySelectedIndex: number | undefined;
  secondarySelectedIndices?: ReadonlySet<number>;
  /** Clears the cue selection shared by the Timeline and the cue table. */
  clearCueSelection: () => void;
  distributeCues: () => void;
  distributeDisabledReason?: string;
  /** Selects a cue block (see {@link selectCue}). */
  selectCue: typeof selectCue;
  /** Edits a cue's times — the timeline's block drags (see {@link changeCue}). */
  changeCue: ChangeTimelineCue | undefined;
  moveCueGroup?: MoveCueGroup;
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
  const primaryIndex = useAtomValue(primarySubtitleIndexAtom);
  const editingSecondary = useAtomValue(editingSecondarySubtitleAtom);
  const selectedIndex = useAtomValue(clampedSelectedCueAtom);
  const selectedIndices = useAtomValue(selectedCueIndicesAtom);
  const duration = useAtomValue(playbackDurationAtom);
  const windowDuration = useAtomValue(effectiveTimelineWindowAtom);
  const { min, max } = timelineWindowBounds(duration);
  const changePrimaryCue = useCallback<ChangeTimelineCue>(
    (index, cue, gesture) => {
      if (primaryIndex !== undefined)
        changeStreamCue(primaryIndex, index, cue, gesture);
      else if (primaryStaged)
        changeStagedCue(primaryStaged, index, cue, gesture);
    },
    [primaryIndex, primaryStaged]
  );
  const changeSecondaryCue = useCallback<ChangeTimelineCue>(
    (index, cue, gesture) => {
      if (typeof secondaryKey === 'number')
        changeStreamCue(secondaryKey, index, cue, gesture);
      else if (secondaryStaged)
        changeStagedCue(secondaryStaged, index, cue, gesture);
    },
    [secondaryKey, secondaryStaged]
  );
  const movePrimaryCueGroup = useCallback<MoveCueGroup>(
    (targets, shift, gesture) =>
      moveTrackCues(primaryIndex, primaryStaged, targets, shift, gesture),
    [primaryIndex, primaryStaged]
  );
  const moveSecondaryCueGroup = useCallback<MoveCueGroup>(
    (targets, shift, gesture) =>
      moveTrackCues(secondaryKey, secondaryStaged, targets, shift, gesture),
    [secondaryKey, secondaryStaged]
  );
  const distribution = useAtomValue(subtitleDistributionAtom);
  return {
    cues: useAtomValue(primaryCuesAtom),
    cueLanguages: useAtomValue(primaryCueLanguagesAtom),
    secondaryCueLanguages: useAtomValue(secondaryCueLanguagesAtom),
    secondaryCues,
    selectSecondaryCue: secondaryCues ? selectSecondaryTimelineCue : undefined,
    changeSecondaryCue:
      typeof secondaryKey === 'number' || secondaryStaged?.editable
        ? changeSecondaryCue
        : undefined,
    moveSecondaryCueGroup,
    clock: useAtomValue(playbackClockAtom),
    duration,
    windowDuration,
    waveform: useAtomValue(selectedWaveformAtom),
    selectedIndex: editingSecondary ? undefined : selectedIndex,
    secondarySelectedIndex: editingSecondary ? selectedIndex : undefined,
    selectedIndices: editingSecondary ? undefined : selectedIndices,
    secondarySelectedIndices: editingSecondary ? selectedIndices : undefined,
    clearCueSelection,
    distributeCues: distributeSubtitleCues,
    distributeDisabledReason:
      distribution?.reason ??
      (distribution
        ? undefined
        : 'Select an editable subtitle track to distribute cues.'),
    selectCue: selectPrimaryTimelineCue,
    changeCue:
      primaryIndex !== undefined || primaryStaged?.editable
        ? changePrimaryCue
        : undefined,
    moveCueGroup: movePrimaryCueGroup,
    canZoomIn: windowDuration > min,
    canZoomOut: windowDuration < max,
    zoomIn,
    zoomOut,
    zoomBy,
  };
}

/**
 * The overlay track's edited cues, for the Workspace's preview overlay — the
 * panel finds the active cues at the live position per animation frame.
 *
 * @returns The overlay stream's cues; empty while subtitles are off.
 */
export function useSubtitleOverlayCues(): readonly SubtitleCue[] {
  return useAtomValue(overlayCuesAtom);
}
