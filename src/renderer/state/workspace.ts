import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';
import { selectAtom } from 'jotai/utils';

import type {
  AddStreamJob,
  Job,
  JobStatus,
  RemoveStreamJob,
} from '@renderer/shared/jobs';
import type {
  FileDescriptor,
  StreamDescriptor,
  StreamStagedState,
  StreamType,
  SubtitleCue,
  VideoStreamDescriptor,
} from '@renderer/shared/media';
import type { Milliseconds } from '@shared/types';

import { discardJob, enqueueJob, jobsAtom } from './jobs';
import {
  makeAddStreamJob,
  makeExtractStreamJob,
  makeRemoveStreamJob,
  stagedStreamFromFile,
} from './private/job-factories';
import {
  MOCK_CUES_BY_STREAM,
  MOCK_EXTERNAL_SUBTITLE,
  MOCK_FILE,
  MOCK_STREAMS,
} from './private/mock-media';
import {
  editedSubtitleIndexAtom,
  resetSubtitleEditingAtom,
} from './private/subtitle-editing-atoms';
import { readSetting } from './settings';

/**
 * Workspace state: the loaded media file (pristine — nothing ever writes
 * into it after load), the streams panel's view state, the layout preset,
 * and the preview's playback state. Staged stream changes are NOT stored
 * here: they ARE the active add/remove jobs in `state/jobs.ts`, and this
 * module only derives the panel's staged marks from them (see "State
 * management" in AGENTS.md).
 */

/**
 * The loaded media file with everything "ffprobe" reported about it. The
 * pristine snapshot: only loading/closing a file writes it; edits live as
 * overlays (cue edits) or pending jobs (stream changes) until applied.
 */
export type LoadedMedia = {
  /** The file itself. */
  file: FileDescriptor;
  /** Its streams, in container order. */
  streams: readonly StreamDescriptor[];
  /** Parsed cues per subtitle-stream index. */
  cuesByStream: ReadonlyMap<number, readonly SubtitleCue[]>;
};

/**
 * Stream-type filter of the Streams panel. Mirrors `panel-streams`'
 * `StreamFilter` (shared components may not import state — AGENTS.md);
 * structural typing joins them at the workspace screen.
 */
export type StreamFilter = 'all' | StreamType;

/**
 * The Workspace's panel arrangements — quick presets instead of free-form
 * docking: everything, video + subtitle editor, or video + streams.
 */
export type LayoutPreset = 'all' | 'subs' | 'streams';

/**
 * One row of the Streams panel: a stream plus its staged-change mark.
 * Mirrors `panel-streams`' `PanelStreamsItem` (see {@link StreamFilter}).
 */
export type WorkspaceStreamItem = {
  /** The stream to list. */
  stream: StreamDescriptor;
  /** Staged (not yet applied) change on this stream, if any. */
  staged?: StreamStagedState;
};

/** Volume percentage a fresh session starts with. */
const DEFAULT_VOLUME = 80;

/** Milliseconds between mock playback ticks. */
const PLAYBACK_TICK_MS = 250;

/** Job statuses whose add/remove jobs count as staged changes. */
const STAGED_STATUSES: readonly JobStatus[] = ['pending', 'queued', 'running'];

/**
 * The loaded media, `undefined` while the Workspace shows the empty/drop
 * state. State-layer internal (subtitle-editing derives from it); components
 * use {@link useLoadedMedia}.
 */
export const loadedMediaAtom = atom<LoadedMedia | undefined>(undefined);

/** Active type filter of the Streams panel. */
const streamFilterAtom = atom<StreamFilter>('all');

/** The active layout preset. */
const layoutPresetAtom = atom<LayoutPreset>('streams');

/** Index of the stream selected in the Streams panel, if any. */
const selectedStreamIndexAtom = atom<number | undefined>(undefined);

/**
 * Playback position. State-layer internal (subtitle-editing seeks it and
 * derives the overlay/playhead from it); components use {@link usePlayback}.
 */
export const positionAtom = atom<Milliseconds>(0);

/** Whether mock playback is running. */
const playingAtom = atom(false);

/** Volume percentage, 0–100. */
const volumeAtom = atom(DEFAULT_VOLUME);

/** Stream index of the audio track "playing", if any. */
const selectedAudioIndexAtom = atom<number | undefined>(undefined);

/**
 * Stream index of the subtitle track overlaid on the preview; `undefined` =
 * subtitles off. Deliberately distinct from the EDITED subtitle stream
 * (`editedSubtitleIndexAtom`). State-layer internal (subtitle-editing
 * derives the overlay text); components use {@link usePlayback}.
 */
export const overlaySubtitleIndexAtom = atom<number | undefined>(undefined);

/** Whether an add/remove job currently counts as a staged change. */
const isStagedAdd = (job: Job): job is AddStreamJob =>
  job.type === 'add-stream' && STAGED_STATUSES.includes(job.status);

/** See {@link isStagedAdd}. */
const isStagedRemove = (job: Job): job is RemoveStreamJob =>
  job.type === 'remove-stream' && STAGED_STATUSES.includes(job.status);

/** Same staged set (by job ids, which never mutate)? */
const sameJobIds = (
  a: readonly { jobId: string }[],
  b: readonly { jobId: string }[]
): boolean =>
  a.length === b.length && a.every((x, i) => x.jobId === b[i]?.jobId);

/**
 * Stable projection of the active add-stream jobs (id + files): progress
 * ticks replace job objects, but this only notifies when the staged set
 * itself changes — the streams panel must not re-render per tick.
 */
const activeAddJobsAtom = selectAtom(
  jobsAtom,
  (jobs) =>
    jobs.filter(isStagedAdd).map((job) => ({
      jobId: job.id,
      sourceName: job.source.name,
      file: job.file,
    })),
  sameJobIds
);

/** Stable projection of the active remove-stream jobs (id + stream index). */
const activeRemoveJobsAtom = selectAtom(
  jobsAtom,
  (jobs) =>
    jobs.filter(isStagedRemove).map((job) => ({
      jobId: job.id,
      sourceName: job.source.name,
      streamIndex: job.stream.index,
    })),
  sameJobIds
);

/** One staged addition: the pending job and the row it will become. */
type StagedAddition = {
  /** Id of the add-stream job behind the staged row. */
  jobId: string;
  /** The synthesized stream shown as the staged "added" row. */
  stream: StreamDescriptor;
};

/**
 * The staged additions for the loaded file, oldest first, with container
 * indexes continuing after the real streams.
 */
const stagedAdditionsAtom = atom<readonly StagedAddition[]>((get) => {
  const media = get(loadedMediaAtom);
  if (!media) return [];
  const nextIndex = (media.streams.at(-1)?.index ?? -1) + 1;
  return get(activeAddJobsAtom)
    .filter((add) => add.sourceName === media.file.name)
    .toReversed()
    .map((add, position) => ({
      jobId: add.jobId,
      stream: stagedStreamFromFile(add.file, nextIndex + position),
    }));
});

/** Staged removals for the loaded file: stream index → job id. */
const stagedRemovalsAtom = atom<ReadonlyMap<number, string>>((get) => {
  const media = get(loadedMediaAtom);
  if (!media) return new Map<number, string>();
  return new Map(
    get(activeRemoveJobsAtom)
      .filter((removal) => removal.sourceName === media.file.name)
      .map((removal) => [removal.streamIndex, removal.jobId])
  );
});

/**
 * The Streams panel's rows: the pristine streams marked with their staged
 * removals, followed by the staged additions — all derived from the loaded
 * media plus the active jobs, so Run/Discard on the Jobs screen updates the
 * marks with no extra bookkeeping.
 */
const workspaceStreamItemsAtom = atom<readonly WorkspaceStreamItem[]>((get) => {
  const media = get(loadedMediaAtom);
  if (!media) return [];
  const removals = get(stagedRemovalsAtom);
  return [
    ...media.streams.map((stream): WorkspaceStreamItem => ({
      stream,
      staged: removals.has(stream.index) ? 'removed' : undefined,
    })),
    ...get(stagedAdditionsAtom).map(({ stream }): WorkspaceStreamItem => ({
      stream,
      staged: 'added',
    })),
  ];
});

/** Whether the loaded file has staged (unapplied) stream changes. */
const hasStagedChangesAtom = atom(
  (get) =>
    get(stagedAdditionsAtom).length > 0 || get(stagedRemovalsAtom).size > 0
);

const store = getDefaultStore();

/** The mock playback interval, when playing. */
let playbackTicker: ReturnType<typeof setInterval> | undefined;

/** Duration of the loaded media (0 with no file). */
function mediaDuration(): Milliseconds {
  return store.get(loadedMediaAtom)?.file.duration ?? 0;
}

/** One frame of the loaded video, for the frame-step transport buttons. */
function frameStepMs(): Milliseconds {
  const video = store
    .get(loadedMediaAtom)
    ?.streams.find(
      (stream): stream is VideoStreamDescriptor => stream.type === 'video'
    );
  return 1000 / (video?.frameRate ?? 24);
}

/**
 * Starts/stops mock playback: an interval advancing the position until the
 * end of the media. Runs outside React (like the runner and the future
 * real-player events), so playback survives screen switches. Replaced by the
 * real `<video>` element's timing once it exists.
 */
function setPlaying(playing: boolean): void {
  if (playbackTicker !== undefined) clearInterval(playbackTicker);
  playbackTicker = undefined;
  store.set(playingAtom, playing);
  if (!playing) return;
  playbackTicker = setInterval(() => {
    const next = store.get(positionAtom) + PLAYBACK_TICK_MS;
    if (next < mediaDuration()) return store.set(positionAtom, next);
    store.set(positionAtom, mediaDuration());
    setPlaying(false);
  }, PLAYBACK_TICK_MS);
}

/** Resets every workspace (and subtitle-editing) atom for a load/close. */
function resetWorkspace(media: LoadedMedia | undefined): void {
  setPlaying(false);
  store.set(loadedMediaAtom, media);
  store.set(streamFilterAtom, 'all');
  store.set(layoutPresetAtom, 'streams');
  store.set(selectedStreamIndexAtom, undefined);
  store.set(positionAtom, 0);
  store.set(
    selectedAudioIndexAtom,
    media?.streams.find(
      (stream) => stream.type === 'audio' && stream.flags?.includes('default')
    )?.index ?? media?.streams.find((stream) => stream.type === 'audio')?.index
  );
  store.set(overlaySubtitleIndexAtom, undefined);
  store.set(resetSubtitleEditingAtom);
}

/**
 * Loads the demo file (mock for "Open media…"/the drop zone until the real
 * file dialog arrives with step 4/5), resetting the whole workspace.
 */
export function loadDemoMedia(): void {
  resetWorkspace({
    file: MOCK_FILE,
    streams: MOCK_STREAMS,
    cuesByStream: MOCK_CUES_BY_STREAM,
  });
}

/**
 * Closes the loaded file: discards its still-pending staged jobs (running
 * ones finish as Jobs-screen history) and resets the workspace to the
 * empty/drop state. The "unapplied changes" confirmation is the screen's
 * job, gated on {@link useStreamsPanel}'s `hasStagedChanges`.
 */
export function closeFile(): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  const staged = store
    .get(jobsAtom)
    .filter(
      (job) =>
        (job.type === 'add-stream' || job.type === 'remove-stream') &&
        (job.status === 'pending' || job.status === 'queued') &&
        job.source.name === media.file.name
    );
  for (const job of staged) discardJob(job.id);
  resetWorkspace(undefined);
}

/**
 * Selects a stream row. Selecting a subtitle stream with parsed cues also
 * targets the editor at it and — from the streams-only layout — switches to
 * the layout that shows the editor (wireframe behavior).
 *
 * @param index - The stream's container index.
 */
export function selectStream(index: number): void {
  store.set(selectedStreamIndexAtom, index);
  const media = store.get(loadedMediaAtom);
  const stream = media?.streams.find((entry) => entry.index === index);
  if (stream?.type !== 'subtitle' || !media?.cuesByStream.has(index)) return;
  store.set(editedSubtitleIndexAtom, index);
  if (store.get(layoutPresetAtom) === 'streams') {
    store.set(layoutPresetAtom, 'all');
  }
}

/**
 * Stages a stream change, toggling: an unmarked stream gets a pending
 * remove-stream job; a staged removal is un-staged (its job discarded); a
 * staged ADDED row discards its add-stream job instead.
 *
 * @param index - The stream's container index (real or staged row).
 */
export function stageRemoveStream(index: number): void {
  const removalJobId = store.get(stagedRemovalsAtom).get(index);
  if (removalJobId !== undefined) return discardJob(removalJobId);
  const addition = store
    .get(stagedAdditionsAtom)
    .find((entry) => entry.stream.index === index);
  if (addition) return discardJob(addition.jobId);
  const media = store.get(loadedMediaAtom);
  const stream = media?.streams.find((entry) => entry.index === index);
  if (!media || !stream || stream.readonly) return;
  enqueueJob(makeRemoveStreamJob(media.file, stream));
}

/**
 * Stages adding an external file as a new stream (pending add-stream job).
 * Mock: always adds the fixture subtitle file — the real picker dialog
 * arrives with the screens/step-4 work.
 */
export function stageAddStream(): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  enqueueJob(makeAddStreamJob(media.file, MOCK_EXTERNAL_SUBTITLE));
}

/**
 * Stages extracting a stream into its own file (pending extract-stream job).
 *
 * @param index - The stream's container index.
 */
export function extractStream(index: number): void {
  const media = store.get(loadedMediaAtom);
  const stream = media?.streams.find((entry) => entry.index === index);
  if (!media || !stream || stream.readonly) return;
  enqueueJob(makeExtractStreamJob(media.file, stream));
}

/**
 * Seeks to a position, clamped to the media's range.
 *
 * @param position - The target position.
 */
export function seek(position: Milliseconds): void {
  store.set(positionAtom, Math.min(Math.max(0, position), mediaDuration()));
}

/**
 * Seeks relative to the current position.
 *
 * @param delta - The signed distance to move.
 */
export function seekBy(delta: Milliseconds): void {
  seek(store.get(positionAtom) + delta);
}

/** Starts/stops mock playback (no-op with no file loaded). */
export function togglePlay(): void {
  if (!store.get(loadedMediaAtom)) return;
  setPlaying(!store.get(playingAtom));
}

/** Jumps back by the "short jump" setting's span. */
export function jumpBack(): void {
  seekBy(-readSetting('shortJumpSpan') * 1000);
}

/** Jumps forward by the "short jump" setting's span. */
export function jumpForward(): void {
  seekBy(readSetting('shortJumpSpan') * 1000);
}

/** Steps one video frame back. */
export function previousFrame(): void {
  seekBy(-frameStepMs());
}

/** Steps one video frame forward. */
export function nextFrame(): void {
  seekBy(frameStepMs());
}

/**
 * Sets the volume, clamped to 0–100.
 *
 * @param volume - The volume percentage.
 */
export function setVolume(volume: number): void {
  store.set(volumeAtom, Math.min(Math.max(0, volume), 100));
}

/**
 * Selects the audio track to "play".
 *
 * @param index - The audio stream's container index.
 */
export function selectAudio(index: number): void {
  store.set(selectedAudioIndexAtom, index);
}

/**
 * Selects the subtitle track overlaid on the preview.
 *
 * @param index - The subtitle stream's container index; `undefined` = off.
 */
export function selectSubtitle(index: number | undefined): void {
  store.set(overlaySubtitleIndexAtom, index);
}

/** What {@link useLoadedMedia} returns. */
export type LoadedMediaState = {
  /** The loaded media; `undefined` shows the empty/drop state. */
  media: LoadedMedia | undefined;
  /** Loads the demo file (see {@link loadDemoMedia}). */
  loadDemoMedia: () => void;
  /** Closes the loaded file (see {@link closeFile}). */
  closeFile: () => void;
};

/**
 * The loaded file and its lifecycle actions — what the Workspace screen's
 * empty/loaded switch and the top bar's chip run on.
 *
 * @returns The current {@link LoadedMediaState}.
 */
export function useLoadedMedia(): LoadedMediaState {
  return { media: useAtomValue(loadedMediaAtom), loadDemoMedia, closeFile };
}

/** What {@link useStreamsPanel} returns. */
export type StreamsPanelState = {
  /** The panel's rows: streams with their staged marks, additions last. */
  items: readonly WorkspaceStreamItem[];
  /** Active type filter. */
  filter: StreamFilter;
  /** Sets the type filter. */
  setFilter: (filter: StreamFilter) => void;
  /** Index of the selected stream, if any. */
  selectedIndex: number | undefined;
  /** Selects a row (see {@link selectStream}). */
  selectStream: (index: number) => void;
  /** Stages adding an external file (see {@link stageAddStream}). */
  stageAddStream: () => void;
  /** Stages/un-stages a removal (see {@link stageRemoveStream}). */
  stageRemoveStream: (index: number) => void;
  /** Stages an extraction (see {@link extractStream}). */
  extractStream: (index: number) => void;
  /** Whether unapplied stream changes exist (gates close/load confirms). */
  hasStagedChanges: boolean;
};

/**
 * Everything the Streams panel needs: rows with staged marks derived from
 * the active jobs, view state, and the staging actions.
 *
 * @returns The current {@link StreamsPanelState}.
 */
export function useStreamsPanel(): StreamsPanelState {
  const [filter, setFilter] = useAtom(streamFilterAtom);
  return {
    items: useAtomValue(workspaceStreamItemsAtom),
    filter,
    setFilter,
    selectedIndex: useAtomValue(selectedStreamIndexAtom),
    selectStream,
    stageAddStream,
    stageRemoveStream,
    extractStream,
    hasStagedChanges: useAtomValue(hasStagedChangesAtom),
  };
}

/**
 * The active layout preset and its setter (the workspace toolbar's Layout
 * buttons).
 *
 * @returns A `[preset, setPreset]` pair.
 */
export function useLayoutPreset(): readonly [
  LayoutPreset,
  (preset: LayoutPreset) => void,
] {
  const [preset, setPreset] = useAtom(layoutPresetAtom);
  return [preset, setPreset] as const;
}

/** What {@link usePlayback} returns — matches `PanelVideo`'s props. */
export type PlaybackState = {
  /** Current playback position. */
  current: Milliseconds;
  /** Total media duration (0 with no file). */
  duration: Milliseconds;
  /** Whether playback is running. */
  playing: boolean;
  /** Volume percentage, 0–100. */
  volume: number;
  /** Stream index of the audio track playing, if any. */
  selectedAudioIndex: number | undefined;
  /** Stream index of the overlaid subtitle track; `undefined` = off. */
  selectedSubtitleIndex: number | undefined;
  /** Starts/stops playback. */
  togglePlay: () => void;
  /** Seeks to a position (time bar). */
  seek: (position: Milliseconds) => void;
  /** Jumps back by the short-jump setting. */
  jumpBack: () => void;
  /** Jumps forward by the short-jump setting. */
  jumpForward: () => void;
  /** Steps one frame back. */
  previousFrame: () => void;
  /** Steps one frame forward. */
  nextFrame: () => void;
  /** Sets the volume (0–100). */
  setVolume: (volume: number) => void;
  /** Selects the audio track. */
  selectAudio: (index: number) => void;
  /** Selects the overlay subtitle track (`undefined` = off). */
  selectSubtitle: (index: number | undefined) => void;
};

/**
 * The preview's playback state and transport actions. Mock: "playing" is a
 * timer advancing the position; the real `<video>` element replaces it while
 * this hook's surface stays.
 *
 * @returns The current {@link PlaybackState}.
 */
export function usePlayback(): PlaybackState {
  return {
    current: useAtomValue(positionAtom),
    duration: useAtomValue(loadedMediaAtom)?.file.duration ?? 0,
    playing: useAtomValue(playingAtom),
    volume: useAtomValue(volumeAtom),
    selectedAudioIndex: useAtomValue(selectedAudioIndexAtom),
    selectedSubtitleIndex: useAtomValue(overlaySubtitleIndexAtom),
    togglePlay,
    seek,
    jumpBack,
    jumpForward,
    previousFrame,
    nextFrame,
    setVolume,
    selectAudio,
    selectSubtitle,
  };
}
