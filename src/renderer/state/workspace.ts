import { atom, getDefaultStore, useAtom, useAtomValue } from 'jotai';
import { atomFamily } from 'jotai-family';
import { selectAtom } from 'jotai/utils';
import type { Getter } from 'jotai/vanilla';
import { useEffect } from 'react';

import {
  closeMediaFile,
  discardJob as discardJobApi,
  getPathForFile,
  onApiEvent,
  openMediaFile,
  prepareMediaAudioProxy,
  prepareStagedAudioProxy,
  probeMediaFile,
  readMediaStreamSize,
  readMediaSubtitleTracks,
  readMediaWaveform,
  readStagedWaveform,
  readStagedSubtitles,
  restoreMediaOnStartup,
  restorePendingJobs,
  showAddStreamDialog,
  showMediaFolder as showMediaFolderApi,
  showOpenMediaDialog,
  setWorkspacePanels,
} from '@renderer/api';
import { playbackPositionAt } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import { indexCueTexts } from '@renderer/shared/subtitle-cue-languages';
import type { CueLanguageSource } from '@renderer/shared/subtitle-cue-languages';
import {
  sameSubtitleTrack,
  type SubtitleTrack,
} from '@renderer/shared/subtitle-duplicates';
import {
  getLayoutPresetName,
  mediaUrl,
  SETTING_DEFAULTS,
  WORKSPACE_LAYOUT_PRESETS,
} from '@shared/api';
import type {
  DownloadedSubtitle,
  LayoutPresetName,
  LayoutPreset,
  WorkspaceLayout,
  MediaOpenError,
  MediaProbeResult,
  MediaQueryError,
  MediaSubtitlesResult,
  ProxyWaveformRequest,
} from '@shared/api';
import {
  isEditableJob,
  isWorkspaceJob,
  isStructuralJob,
  MERGED_SUBTITLE_LANGUAGE,
  orderStreamReferences,
} from '@shared/jobs';
import type {
  AddedStreamPlacement,
  AddStreamJob,
  Job,
  RemoveStreamJob,
  StreamMetadataEdit,
} from '@shared/jobs';
import {
  applyFlagChanges,
  moveStreamRows,
  isEditableSubtitle,
  isPreviewPlayableAudio,
  subtitleCodecKind,
} from '@shared/media';
import type {
  AudioStreamDescriptor,
  FileDescriptor,
  StreamDescriptor,
  StreamStagedState,
  SubtitleCue,
  SubtitleStreamDescriptor,
  VideoStreamDescriptor,
  Waveform,
  WaveformChannels,
} from '@shared/media';
import { organizeStreamRows } from '@shared/media/organize-streams';
import type { SubtitleEncoding } from '@shared/media/subtitle-encodings';
import type { Milliseconds } from '@shared/types';
import {
  fileBaseName,
  fileExtension,
  fileStem,
  siblingFilePath,
} from '@shared/utils/file-path';
import { addedStreamType } from '@shared/utils/stream-file';

import { readAppInfo } from './app-info';
import { jobsAtom, runOnly, stageJob } from './jobs';
import { log } from './logs';
import { applyCueEdits, haveSameCues } from './private/cue-edits';
import {
  MOCK_CUES_BY_STREAM,
  MOCK_FILE,
  MOCK_STREAMS,
  MOCK_WAVEFORMS,
} from './private/mock-media';
import { stagedStreamFromFile } from './private/staged-stream';
import {
  cueEditsAtom,
  editingSecondarySubtitleAtom,
  primarySubtitleIndexAtom,
  resetSubtitleEditingAtom,
  selectedCueIndexAtom,
  selectedCueIndicesAtom,
} from './private/subtitle-editing-atoms';
import {
  recordPendingAction,
  resetWorkspaceHistory,
} from './private/workspace-history';
import { readSetting, writeSetting } from './settings';

/** Opens the loaded media file's folder in the system file manager. */
export function showMediaFolder(): void {
  showMediaFolderApi().catch((error: unknown) => {
    log.error('Could not open the media folder:', error);
  });
}

/**
 * Workspace state: the loaded media file (pristine — nothing ever writes
 * into it after load), the streams panel's view state, the layout preset,
 * the preview's playback state, and the open/close flow — {@link openMedia}
 * (fed by {@link openDroppedFile} for drops and {@link pickAndOpenMedia}
 * for the OS picker), {@link openDemoMedia} and {@link closeFile} are the
 * ONLY ways media changes, so the "discard unsaved changes?" confirmation
 * can't be bypassed by any caller. Staged
 * stream changes are NOT stored here: they ARE the active add/remove jobs in
 * `state/jobs.ts`, and this module only derives the panel's staged marks
 * from them (see "State management" in AGENTS.md).
 */

/**
 * Where the loaded file's probe stands (see {@link LoadedMedia}): running
 * (the Streams panel shows its loading state), done, or failed with the
 * reason the panel shows — `binary-unavailable` also offers the way to
 * Settings → FFmpeg (roadmap 4.6's panel skeleton).
 */
export type MediaProbeState =
  | {
      /** Discriminant. */
      status: 'loading';
    }
  | {
      /** Discriminant. */
      status: 'ready';
    }
  | {
      /** Discriminant. */
      status: 'failed';
      /** Why the probe failed (never `cancelled` — a cancelled probe leaves no trace). */
      error: MediaQueryError;
    };

/**
 * Where one text subtitle stream's cue read stands (see
 * {@link LoadedMedia.subtitleReads}): running (the Subtitles panel shows
 * its loading state for that stream), done (its cues are in
 * `cuesByStream`), or failed with the reason the panel shows.
 */
export type SubtitleReadState =
  | {
      /** Discriminant. */
      status: 'loading';
    }
  | {
      /** Discriminant. */
      status: 'ready';
    }
  | {
      /** Discriminant. */
      status: 'failed';
      /** Why the read failed (never `cancelled` — a cancelled read leaves no trace). */
      error: MediaQueryError;
    };

/**
 * Where one audio stream's waveform stands (see {@link LoadedMedia.waveforms}):
 * being read, ready with its peaks, or failed with the reason. Mirrors
 * `timeline-waveform`'s `TimelineWaveformState` (shared components may not
 * import state); structural typing joins them at the workspace screen.
 */
export type WaveformState =
  | {
      /** Discriminant. */
      status: 'loading';
      requestId: number;
      channels: WaveformChannels;
      waveform?: Waveform;
    }
  | {
      /** Discriminant. */
      status: 'ready';
      /** The peaks, as read with the channel count in `waveform.channels`. */
      waveform: Waveform;
    }
  | {
      /** Discriminant. */
      status: 'failed';
      /** Why the read failed (never `cancelled`). */
      error: MediaQueryError;
    };

/**
 * Where one audio stream's AUDIO PROXY stands (see
 * {@link LoadedMedia.audioProxies}) — the temporary copy the Preview plays
 * a track through when Chromium can't decode its codec: waiting behind the
 * other reads of the file, being converted (how far: see
 * {@link useAudioProxy}), ready with the URL to play, or failed with the
 * reason.
 */
export type AudioProxyState =
  | { status: 'checking-cache' }
  | {
      /** Discriminant: queued behind the file's other reads. */
      status: 'queued';
    }
  | {
      /** Discriminant: ffmpeg is converting it. */
      status: 'converting';
    }
  | {
      /** Discriminant. */
      status: 'ready';
      /** The proxy's `take-media://proxy/…` URL, for the Preview's `<audio>` element. */
      url: string;
    }
  | {
      /** Discriminant. */
      status: 'failed';
      /** Why the conversion failed (never `cancelled` — a cancelled one leaves no trace). */
      error: MediaQueryError;
    };

/**
 * The loaded media file with everything ffprobe reported about it. The
 * pristine snapshot: only loading/closing a file writes it — plus the probe
 * filling the streams in (`media.probe`, roadmap 5.6) and the `<video>`
 * element reporting its duration; edits live as overlays (cue edits) or
 * pending jobs (stream changes) until applied.
 */
export type LoadedMedia = {
  /**
   * The file itself: `path`/`name`/`size` from `media.open` at once, the
   * container and duration from the probe once it answers.
   */
  file: FileDescriptor;
  /** Its streams, in container order — empty until the probe answers. */
  streams: readonly StreamDescriptor[];
  /**
   * Parsed cues per subtitle-stream index — text RAW, inline tags kept
   * (displayed formatted through `ui/subtitle-text`, edited as is). A
   * text stream's entry appears when its read answers (see
   * {@link subtitleReads}); bitmap streams never get one.
   */
  cuesByStream: ReadonlyMap<number, readonly SubtitleCue[]>;
  /** Where the probe stands (see {@link MediaProbeState}). */
  probe: MediaProbeState;
  /**
   * Per text subtitle stream, where its cue read stands (see
   * {@link SubtitleReadState}) — every text stream gets an entry the moment
   * the probe answers, and the reads run one after another (each walks the
   * whole container; the first pulls it through the OS cache for the
   * rest). Empty for the demo, whose cues are fixtures.
   */
  subtitleReads: ReadonlyMap<number, SubtitleReadState>;
  /**
   * Per audio stream index, its waveform (see {@link WaveformState}) — the
   * cache behind the timeline: only the SELECTED track is ever read
   * ({@link ensureWaveform}) and a track read once stays until the file is
   * replaced or closed, when this whole object
   * goes with it. The demo's entries are synthesized fixtures.
   */
  waveforms: ReadonlyMap<AudioTrackKey, WaveformState>;
  /**
   * Per audio stream index, its audio proxy (see {@link AudioProxyState})
   * — only for a SELECTED track the Preview can't decode
   * (`isPreviewPlayableAudio`), converted while the `convertPreviewAudio`
   * setting is on ({@link ensureAudioProxy}). Main deletes the proxies
   * when the file closes, the moment this whole object goes. Always empty
   * for the demo.
   */
  audioProxies: ReadonlyMap<AudioTrackKey, AudioProxyState>;
  /**
   * The duration PLAYBACK runs on — the `<video>` element's own, once its
   * `loadedmetadata` reported it ({@link reportVideoMetadata}). Playback
   * (seek bar, timeline extent, the end-of-media timer) must follow what
   * Chromium will actually do; `file.duration` is ffprobe's, the
   * DESCRIPTIVE one (file chip, job progress), and stands in until this
   * arrives. The two agree almost always; when they differ, each is right
   * for its own purpose. Absent for the demo file, which runs on its
   * fictional `file.duration` on purpose (see {@link isDemoVideoAtom}).
   */
  playbackDuration?: Milliseconds;
};

/**
 * Stream-type filter of the Streams panel. Mirrors `panel-streams`'
 * `StreamFilter` (shared components may not import state — AGENTS.md);
 * structural typing joins them at the workspace screen. Deliberately NOT
 * `'all' | StreamType`: attachments have no filter chip — `all` is the only
 * view that reveals them.
 */
export type StreamFilter = 'all' | 'video' | 'audio' | 'subtitle';

// The layout preset's canonical home is the settings contract (it's a
// persisted value: `defaultLayout` and `layout`); re-exported so the workspace
// screen keeps importing it from the workspace domain.
export type { LayoutPresetName } from '@shared/api';

/**
 * A request to open or close media that is waiting for the user to confirm
 * discarding the loaded file's unsaved changes — see {@link openMedia},
 * {@link openDemoMedia} and {@link closeFile}.
 */
export type MediaRequest =
  | {
      /** Discriminant. */
      type: 'open';
      /**
       * Absolute OS path of the file to open — a drop's, resolved by the
       * preload ({@link openDroppedFile}), or the OS picker's pick
       * ({@link pickAndOpenMedia}).
       */
      path: string;
    }
  | {
      /** Discriminant: the built-in demo file (dev-only, see {@link openDemoMedia}). */
      type: 'open-demo';
    }
  | {
      /** Discriminant. */
      type: 'close';
    };

/**
 * One row of the Streams panel: a stream plus its staged-change mark and,
 * for a stream the app can't extract yet, the reason. Mirrors
 * `panel-streams`' `PanelStreamsItem` (see {@link StreamFilter}).
 */
export type WorkspaceStreamItem = {
  /** The stream to list. */
  stream: StreamDescriptor;
  /** Staged (not yet applied) change on this stream, if any. */
  staged?: StreamStagedState;
  /** Whether an admitted addition is locked in its current run. */
  reorderBlocked?: boolean;
  /**
   * Why the row's extract action is disabled: a subtitle stream that isn't
   * text (bitmap or unknown codec — `subtitleCodecKind`), which the extract
   * action can't write until it learns those formats. Mirrors
   * `stream-list-item`'s `ExtractBlockedReason`.
   */
  extractBlocked?: 'not-text-subtitle';
  /** The first subtitle stream with the same cues, if this is a duplicate. */
  duplicateOf?: number;
};

/** Volume percentage a fresh session starts with. */
const DEFAULT_VOLUME = 80;

/**
 * Drift tolerance (see {@link syncVideoPosition}) before a real `<video>`
 * element's own `timeupdate` re-anchors the playback clock.
 */
const VIDEO_SYNC_DRIFT_MS: Milliseconds = 150;

/**
 * The loaded media, `undefined` while the Workspace shows the empty/drop
 * state. State-layer internal (subtitle-editing derives from it); components
 * use {@link useLoadedMedia}.
 */
export const loadedMediaAtom = atom<LoadedMedia | undefined>(undefined);

/** Active type filter of the Streams panel. */
const streamFilterAtom = atom<StreamFilter>('all');

/**
 * The active layout preset. Seeded on EVERY file load from the "Default
 * layout" setting (see {@link defaultWorkspaceLayout}); the initial value here
 * only covers the empty state, where no layout shows.
 */
const layoutAtom = atom<WorkspaceLayout>(SETTING_DEFAULTS.layout);
const layoutPresetAtom = atom((get) => getLayoutPresetName(get(layoutAtom)));
type WorkspacePanelOverrides = {
  visibility?: Partial<Record<LayoutPreset, boolean>>;
  columnWeights?: Partial<Record<LayoutPreset, number>>;
  timelineHeight?: number;
};
const workspacePanelOverridesAtom = atom<WorkspacePanelOverrides>({});

/** Temporary panel visibility and sizes for panels added to the preset. */
export function useWorkspacePanelOverrides() {
  return useAtom(workspacePanelOverridesAtom);
}

/** Toggles a panel without changing the active layout's saved proportions. */
export function toggleWorkspacePanel(panel: LayoutPreset): void {
  const visibleInLayout = Boolean(store.get(layoutAtom)[panel]);
  store.set(workspacePanelOverridesAtom, (current) => ({
    ...current,
    visibility: {
      ...current.visibility,
      [panel]: !(current.visibility?.[panel] ?? visibleInLayout),
    },
  }));
}

function reportWorkspacePanels(panels: LayoutPreset[]): void {
  void setWorkspacePanels(panels).catch((error: unknown) => {
    log.warn('Could not update the Workspace window minimum', error);
  });
}

/** Keeps the native minimum in sync with the panels on the active screen. */
export function useWorkspaceWindowMinimum(
  panels: readonly LayoutPreset[]
): void {
  const preview = panels.includes('preview');
  const streams = panels.includes('streams');
  const subs = panels.includes('subs');
  const timeline = panels.includes('timeline');
  useEffect(() => {
    const visible: LayoutPreset[] = [];
    if (preview) visible.push('preview');
    if (streams) visible.push('streams');
    if (subs) visible.push('subs');
    if (timeline) visible.push('timeline');
    reportWorkspacePanels(visible);
  }, [preview, streams, subs, timeline]);
  useEffect(() => () => reportWorkspacePanels([]), []);
}

/** Index of the stream selected in the Streams panel, if any. */
type SelectedStream = {
  key: number | string;
  timelineSubtitle: boolean;
};

const selectedStreamsAtom = atom<readonly SelectedStream[]>([]);

const unsupportedSubtitleKindAtom = atom((get) => {
  const selection = get(selectedStreamsAtom);
  if (selection.some(({ timelineSubtitle }) => timelineSubtitle)) return;

  const stream = get(loadedMediaAtom)?.streams.find(
    (entry) =>
      entry.type === 'subtitle' &&
      selection.some(({ key }) => key === entry.index)
  );
  if (!stream) return;

  const kind = subtitleCodecKind(stream.codec);
  if (kind !== 'text') return kind;
});

/** The unsupported subtitle to explain when there is no selected text track. */
export function useUnsupportedSubtitleKind(): 'bitmap' | 'unknown' | undefined {
  return useAtomValue(unsupportedSubtitleKindAtom);
}

/** The Timeline uses the first two text subtitles in selection order. */
function timelineSubtitleKeys(selection: readonly SelectedStream[]) {
  return selection
    .filter(({ timelineSubtitle }) => timelineSubtitle)
    .map(({ key }) => key);
}

/**
 * The media request awaiting the user's confirmation, if any (see
 * {@link MediaRequest}): set by {@link openMedia}/{@link closeFile} when the
 * loaded file has unsaved changes, rendered as the confirmation dialog by
 * the app shell (`usePendingMediaRequest`), cleared by
 * {@link confirmMediaRequest}/{@link cancelMediaRequest}.
 */
const pendingMediaRequestAtom = atom<MediaRequest | undefined>(undefined);

/** A failed attempt to open media (see {@link useMediaOpenFailure}). */
export type MediaOpenFailure = {
  /** Name of the file that could not be opened. */
  fileName: string;
  /** Why — main's classification, or the renderer's own `no-path`. */
  error: MediaOpenError;
};

/**
 * The last open attempt that failed, until dismissed — an EXPECTED failure
 * (the file vanished, is a folder, is unreadable, or a dropped `File` has
 * no path), reported by {@link loadMediaPath}/{@link openDroppedFile} and
 * shown by the app shell as the "could not open" dialog
 * ({@link useMediaOpenFailure}). The workspace is left as it was.
 */
const mediaOpenFailureAtom = atom<MediaOpenFailure | undefined>(undefined);

/**
 * The playback clock anchor — THE playback position (see
 * `renderer/shared/playback`): replaced only by play/pause/seek, never
 * ticked. Everything that shows time (timecode, seek bar, timeline strip,
 * the overlay's current cue) interpolates it per animation frame.
 * State-layer internal (subtitle-editing's views re-expose it); components
 * use {@link usePlayback}.
 */
export const playbackClockAtom = atom<PlaybackClock>({ position: 0 });

/** Whether playback is running (the clock anchor is live). */
const playingAtom = atom(
  (get) => get(playbackClockAtom).startedAt !== undefined
);

/** Volume percentage, 0–100. */
const volumeAtom = atom({ volume: DEFAULT_VOLUME, muted: false });

/**
 * Stream index of the audio track "playing" — and the waveform's source.
 * State-layer internal (`subtitle-editing.ts`'s timeline view reads it);
 * components use {@link usePlayback}.
 */
const selectedEmbeddedAudioIndexAtom = atom<number | undefined>(undefined);
const selectedStagedAudioJobAtom = atom<string | undefined>(undefined);

/** Embedded tracks use their stream index. External tracks use their job ID. */
type AudioTrackKey = number | string;

/**
 * How far the audio proxy being converted got (`media.audioProxyProgress`)
 * — at most one converts at a time (the read queue is serial). Its own
 * atom, apart from {@link loadedMediaAtom}: it ticks twice a second, and
 * only the Preview's note shows it. Components use {@link useAudioProxy}.
 */
const audioProxyProgressAtom = atom<
  { key: AudioTrackKey; outTime: Milliseconds } | undefined
>(undefined);

/**
 * Embedded index or staged job ID of the Preview subtitle; `undefined` =
 * subtitles off. Deliberately distinct from the EDITED subtitle stream
 * (`primarySubtitleIndexAtom`). State-layer internal (subtitle-editing
 * derives the overlay text); components use {@link usePlayback}.
 */
const requestedOverlaySubtitleKeyAtom = atom<number | string | undefined>(
  undefined
);

export const overlaySubtitleKeyAtom = atom((get) => {
  const key = get(requestedOverlaySubtitleKeyAtom);
  const index =
    typeof key === 'string' ? getStagedSubtitle(get, key)?.stream.index : key;
  return get(workspaceSubtitleStreamsAtom).some(
    (stream) => stream.index === index
  )
    ? key
    : undefined;
});

/**
 * URL backing the real `<video>` element: the `take-media://` URL of a
 * {@link loadMediaPath} file (main streams the open file through that
 * scheme — `mediaUrl` in `@shared/api`), or the demo fixture's served URL
 * for {@link loadDemoMedia} — `undefined` only for the empty state (nothing
 * loaded). State-layer internal; components read it via
 * {@link useLoadedMedia}.
 */
const videoUrlAtom = atom<string | undefined>(undefined);

/**
 * Whether {@link videoUrlAtom} is the built-in DEMO fixture rather
 * than a real dropped file. The demo clip is short and real, but
 * `loadedMediaAtom`'s duration/cues stay a FICTIONAL, richer scenario on
 * purpose (existing e2e coverage depends on exact cue timings, and a
 * realistic-scale timeline demos better than a 6-second one) — so for the
 * demo `WorkspacePreview` loops the element (`<video loop>`) and ignores
 * its own `loadedmetadata`/`timeupdate` (never feeding them back into the
 * clock/duration via `reportVideoMetadata`/`syncVideoPosition`, which would
 * otherwise fight the fictional values); the app's clock position is
 * instead wrapped onto the element's real (short) duration via modulo, for
 * both continuous playback and seeking anywhere in the fictional timeline.
 * `false` for a real dropped file, where the element IS authoritative.
 * State-layer internal; components read it via {@link useLoadedMedia}.
 */
const isDemoVideoAtom = atom(false);

/** Whether an add/remove job currently counts as a staged change. */
const isStagedAdd = (job: Job): job is AddStreamJob =>
  job.type === 'add-stream' &&
  job.input.replacesStream === undefined &&
  isWorkspaceJob(job);

/** See {@link isStagedAdd}. */
const isStagedRemove = (job: Job): job is RemoveStreamJob =>
  job.type === 'remove-stream' && isWorkspaceJob(job);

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
      sourcePath: job.input.source.path,
      file: job.input.file,
      cues: job.input.editedCues ?? job.input.cues,
      originalCues: job.input.cues,
      encoding: job.input.subtitleEncoding,
      merged: job.input.cues !== undefined,
      editable: isEditableJob(job),
      subtitleTitle: job.input.subtitleTitle,
    })),
  (a, b) =>
    sameJobIds(a, b) &&
    a.every(
      (job, index) =>
        job.encoding === b[index]?.encoding &&
        job.cues === b[index]?.cues &&
        job.editable === b[index]?.editable
    )
);

/** Stable projection of the active remove-stream jobs (id + stream index). */
const activeRemoveJobsAtom = selectAtom(
  jobsAtom,
  (jobs) =>
    jobs.filter(isStagedRemove).map((job) => ({
      jobId: job.id,
      sourcePath: job.input.source.path,
      streamIndex: job.input.stream.index,
    })),
  sameJobIds
);

/** One staged addition: the pending job and the row it will become. */
type StagedAddition = {
  /** Id of the add-stream job behind the staged row. */
  jobId: string;
  /** Path of the external file behind this row. */
  path: string;
  encoding?: SubtitleEncoding;
  sourceSize?: FileDescriptor['size'];
  /** Whether the staged job still accepts saved subtitle edits. */
  editable: boolean;
  /** Whether generated by merging other subtitle tracks. */
  merged: boolean;
  /** The saved subtitle snapshot, when generated or edited in memory. */
  cues?: readonly SubtitleCue[];
  originalCues?: readonly SubtitleCue[];
  /** The synthesized stream shown as the staged "added" row. */
  stream: StreamDescriptor;
};

const loadedPathAtom = atom((get) => get(loadedMediaAtom)?.file.path);
const embeddedStreamsAtom = atom((get) => get(loadedMediaAtom)?.streams);

/**
 * The staged additions for the loaded file, oldest first, with container
 * indexes continuing after the real streams.
 */
const stagedAdditionsAtom = atom<readonly StagedAddition[]>((get) => {
  const path = get(loadedPathAtom);
  if (!path) return [];
  const nextIndex = (get(embeddedStreamsAtom)?.at(-1)?.index ?? -1) + 1;
  return get(activeAddJobsAtom)
    .filter((add) => add.sourcePath === path)
    .toReversed()
    .map((add, position) => ({
      jobId: add.jobId,
      path: add.file.path,
      sourceSize: add.file.size,
      cues: add.cues,
      originalCues: add.originalCues,
      encoding: add.encoding,
      editable: add.editable,
      merged: add.merged,
      stream: add.merged
        ? {
            type: 'subtitle',
            index: nextIndex + position,
            codec: 'srt',
            language: MERGED_SUBTITLE_LANGUAGE,
            title: add.subtitleTitle ?? add.file.name,
            cueCount: add.cues?.length,
          }
        : stagedStreamFromFile(add.file, nextIndex + position),
    }));
});

const selectedStagedAudioAtom = atom((get) => {
  const jobId = get(selectedStagedAudioJobAtom);
  if (!jobId) return undefined;
  return get(stagedAdditionsAtom).find(
    (entry) => entry.jobId === jobId && entry.stream.type === 'audio'
  );
});

const playableEmbeddedAudioIndexAtom = atom((get) => {
  const selected = get(selectedEmbeddedAudioIndexAtom);
  const embedded = get(embeddedAudioIndexesAtom);
  const available = get(workspaceAudioStreamsAtom).filter(({ index }) =>
    embedded.has(index)
  );
  return available.some(({ index }) => index === selected)
    ? selected
    : defaultAudioIndex(available);
});

const selectedAudioIndexAtom = atom(
  (get) =>
    get(selectedStagedAudioAtom)?.stream.index ??
    get(playableEmbeddedAudioIndexAtom)
);

const selectedAudioKeyAtom = atom(
  (get) =>
    get(selectedStagedAudioAtom)?.jobId ?? get(playableEmbeddedAudioIndexAtom)
);

/** The waveform of the selected embedded or staged audio track. */
export const selectedWaveformAtom = atom((get) => {
  const key = get(selectedAudioKeyAtom);
  return key === undefined
    ? undefined
    : get(loadedMediaAtom)?.waveforms.get(key);
});

/** Embedded and staged audio tracks offered by both workspace selectors. */
export function useWorkspaceAudioStreams(): readonly AudioStreamDescriptor[] {
  return useAtomValue(workspaceAudioStreamsAtom);
}

/** External cue reads by job ID. An entry with no result is still pending. */
const stagedSubtitleReadsAtom = atom<
  ReadonlyMap<string, MediaSubtitlesResult | undefined>
>(new Map());
const selectedStagedSubtitleJobAtom = atom<string | undefined>(undefined);

/** Embedded and staged subtitle tracks offered by the Preview. */
export function useWorkspaceSubtitleStreams(): readonly SubtitleStreamDescriptor[] {
  return useAtomValue(workspaceSubtitleStreamsAtom);
}

/** The external subtitle currently overlaid in the Preview. */
export const overlayStagedSubtitleAtom = atom((get) => {
  const key = get(overlaySubtitleKeyAtom);
  return typeof key === 'string' ? getStagedSubtitle(get, key) : undefined;
});

const overlaySubtitleIndexAtom = atom((get) => {
  const key = get(overlaySubtitleKeyAtom);
  return typeof key === 'number'
    ? key
    : get(overlayStagedSubtitleAtom)?.stream.index;
});

/** The second selected text subtitle, keyed by index or stable staged job ID. */
export const secondarySubtitleAtom = atom((get) => {
  const [, key] = timelineSubtitleKeys(get(selectedStreamsAtom));
  if (typeof key === 'number') return { index: key, key, staged: undefined };
  if (key === undefined) return undefined;
  const staged = getStagedSubtitle(get, key);
  return staged && { index: staged.stream.index, key, staged };
});

const selectedStreamIndicesAtom = atom((get) => {
  const additions = get(stagedAdditionsAtom);
  return get(selectedStreamsAtom).flatMap(({ key }) => {
    const index =
      typeof key === 'number'
        ? key
        : additions.find(({ jobId }) => jobId === key)?.stream.index;
    return index === undefined ? [] : [index];
  });
});

/** The selected external subtitle and its read, while its job is still active. */
export const primaryStagedSubtitleAtom = atom((get) => {
  const job = get(selectedStagedSubtitleJobAtom);
  return job === undefined ? undefined : getStagedSubtitle(get, job);
});

/** Resolves a staged subtitle and its cue read by stable job ID. */
function getStagedSubtitle(get: Getter, job: string) {
  const addition = get(stagedAdditionsAtom).find(({ jobId }) => jobId === job);
  if (addition?.stream.type !== 'subtitle') return undefined;
  const { cues, stream } = addition;
  const result = cues
    ? { ok: true as const, cues }
    : get(stagedSubtitleReadsAtom).get(job);
  const subtitle: SubtitleStreamDescriptor = result?.ok
    ? { ...stream, cueCount: result.cues.length }
    : stream;
  const original = addition.originalCues
    ? { ok: true as const, cues: addition.originalCues }
    : get(stagedSubtitleReadsAtom).get(job);
  return {
    jobId: job,
    encoding: addition.encoding,
    stream: subtitle,
    result,
    original,
    editable: addition.editable,
  };
}

export const stagedSubtitleOriginalFamily = atomFamily((jobId: string) =>
  atom((get) => getStagedSubtitle(get, jobId)?.original)
);

const embeddedSubtitleCuesAtom = atom(
  (get) => get(loadedMediaAtom)?.cuesByStream
);

/** Loaded text tracks that can identify cue languages, in stream-index order. */
export const cueLanguageSourcesAtom = atom((get) => {
  const embedded = get(embeddedSubtitleCuesAtom);
  const edits = get(cueEditsAtom);
  const sources: CueLanguageSource[] = [];
  const collect = (
    key: number | string,
    stream: StreamDescriptor,
    cues?: readonly SubtitleCue[]
  ): void => {
    const { language } = stream;
    if (
      stream.type !== 'subtitle' ||
      !language ||
      language === 'und' ||
      language === MERGED_SUBTITLE_LANGUAGE ||
      !cues?.length
    )
      return;
    const texts = indexCueTexts(applyCueEdits(cues, edits.get(key)));
    sources.push({ key, language, texts });
  };
  for (const stream of get(embeddedStreamsAtom) ?? []) {
    collect(stream.index, stream, embedded?.get(stream.index));
  }
  for (const { jobId, stream } of get(stagedAdditionsAtom)) {
    if (stream.type !== 'subtitle') continue;
    const staged = getStagedSubtitle(get, jobId);
    const result = edits.has(jobId) ? staged?.original : staged?.result;
    collect(jobId, stream, result?.ok ? result.cues : undefined);
  }
  return sources;
});

/** Compare embedded tracks first, then additions in staging order. */
const duplicateSubtitlesAtom = atom((get) => {
  const embedded = get(embeddedSubtitleCuesAtom);
  const edits = get(cueEditsAtom);
  const masters: SubtitleTrack[] = [];
  const duplicates = new Map<number, number>();

  function compare(track: SubtitleTrack): void {
    if (!track.cues.length) return;
    const master = masters.find((candidate) =>
      sameSubtitleTrack(candidate, track)
    );
    if (master) duplicates.set(track.index, master.index);
    else masters.push(track);
  }

  for (const stream of get(embeddedStreamsAtom) ?? []) {
    const cues = embedded?.get(stream.index);
    if (stream.type === 'subtitle' && cues) {
      compare({
        index: stream.index,
        cues: applyCueEdits(cues, edits.get(stream.index)),
      });
    }
  }
  for (const { jobId, stream } of get(stagedAdditionsAtom)) {
    if (stream.type !== 'subtitle') continue;
    const staged = getStagedSubtitle(get, jobId);
    const edit = edits.get(jobId);
    const result: MediaSubtitlesResult | undefined = edit
      ? staged?.original
      : staged?.result;
    if (!result?.ok) continue;
    compare({
      index: stream.index,
      cues: edit
        ? applyCueEdits(result.cues, edit)
        : (result.comparisonCues ?? result.cues),
      sourceEncoding: edit ? undefined : result.sourceEncoding,
    });
  }
  return duplicates;
});

/** Staged removals for the loaded file: stream index → job id. */
const stagedRemovalsAtom = atom<ReadonlyMap<number, string>>((get) => {
  const media = get(loadedMediaAtom);
  if (!media) return new Map<number, string>();
  return new Map(
    get(activeRemoveJobsAtom)
      .filter((removal) => removal.sourcePath === media.file.path)
      .map((removal) => [removal.streamIndex, removal.jobId])
  );
});

/** The loaded file's active reorder, shared by the panel and the pending run. */
const stagedReorderAtom = atom((get) => {
  const path = get(loadedMediaAtom)?.file.path;
  const job = get(jobsAtom).findLast(
    (entry) =>
      entry.type === 'reorder-streams' &&
      entry.input.source.path === path &&
      isWorkspaceJob(entry)
  );
  return job?.type === 'reorder-streams' ? job : undefined;
});

/** The loaded file's probe state — `ready` with nothing loaded (see {@link MediaProbeState}). */
const probeStateAtom = atom<MediaProbeState>(
  (get) => get(loadedMediaAtom)?.probe ?? { status: 'ready' }
);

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
  const duplicates = get(duplicateSubtitlesAtom);
  const reorder = get(stagedReorderAtom);
  const order = reorder?.input.streamOrder;
  const titles = new Map(reorder?.input.streamTitles);
  const metadata = new Map(
    reorder?.input.streamMetadata?.map((edit) => [edit.target, edit])
  );
  const placements = reorder?.input.addedStreamPlacements ?? [];
  const stagedTitles = new Map(
    placements.map(({ jobId, title }) => [jobId, title])
  );
  const embedded = new Map(
    media.streams.map((stream): [number, WorkspaceStreamItem] => [
      stream.index,
      {
        stream: withStreamMetadata(
          stream,
          titles.get(stream.index),
          metadata.get(stream.index)
        ),
        duplicateOf: duplicates.get(stream.index),
        staged: removals.has(stream.index) ? 'removed' : undefined,
        extractBlocked:
          stream.type === 'subtitle' &&
          subtitleCodecKind(stream.codec) !== 'text'
            ? 'not-text-subtitle'
            : undefined,
      },
    ])
  );
  const added = new Map(
    get(stagedAdditionsAtom).map(
      ({ jobId, stream, editable }): [string, WorkspaceStreamItem] => {
        const descriptor = getStagedSubtitle(get, jobId)?.stream ?? stream;
        const title = stagedTitles.get(jobId);
        return [
          jobId,
          {
            stream: withStreamMetadata(descriptor, title, metadata.get(jobId)),
            duplicateOf: duplicates.get(stream.index),
            staged: 'added',
            reorderBlocked: !editable,
          },
        ];
      }
    )
  );
  const cueEdits = get(cueEditsAtom);
  for (const [key, item] of [...embedded, ...added]) {
    if (item.stream.type !== 'subtitle' || item.staged === 'removed') continue;
    const edits = cueEdits.get(key);
    if (!edits) continue;
    const result =
      typeof key === 'string'
        ? getStagedSubtitle(get, key)?.original
        : undefined;
    const original =
      typeof key === 'number'
        ? media.cuesByStream.get(key)
        : result?.ok
          ? result.cues
          : undefined;
    if (original) {
      item.stream = {
        ...item.stream,
        cueCount: applyCueEdits(original, edits).length,
        cuesEdited: true,
      };
    }
  }
  return orderStreamReferences(
    [...embedded.keys()],
    [...added.keys()],
    placements,
    order
  ).flatMap((reference) => {
    const item =
      typeof reference === 'number'
        ? embedded.get(reference)
        : added.get(reference);
    return item ? [item] : [];
  });
});

/** Playable selector options use the edited descriptors in Streams row order. */
const workspaceTrackStreamsAtom = atom((get) =>
  get(workspaceStreamItemsAtom)
    .filter(({ staged }) => staged !== 'removed')
    .map(({ stream }) => stream)
);

const workspaceAudioStreamsAtom = atom((get) =>
  get(workspaceTrackStreamsAtom).filter(
    (stream): stream is AudioStreamDescriptor => stream.type === 'audio'
  )
);

const workspaceSubtitleStreamsAtom = atom((get) =>
  get(workspaceTrackStreamsAtom).filter(
    (stream): stream is SubtitleStreamDescriptor => stream.type === 'subtitle'
  )
);

const embeddedAudioIndexesAtom = atom(
  (get) =>
    new Set(
      get(embeddedStreamsAtom)
        ?.filter(({ type }) => type === 'audio')
        .map(({ index }) => index)
    )
);

function withStreamMetadata(
  stream: StreamDescriptor,
  organizedTitle?: string,
  edit?: StreamMetadataEdit
): StreamDescriptor {
  if (organizedTitle === undefined && edit === undefined) return stream;
  return {
    ...stream,
    ...(edit?.flagChanges
      ? { flags: applyFlagChanges(stream.flags, edit.flagChanges) }
      : {}),
    title: edit?.title ?? organizedTitle ?? stream.title,
    language: edit?.language ?? stream.language,
  };
}

/** Whether the loaded file has staged (unapplied) stream changes. */
const hasStagedChangesAtom = atom((get) => {
  const path = get(loadedPathAtom);
  return get(jobsAtom).some(
    (job) =>
      isStructuralJob(job) &&
      job.input.source.path === path &&
      isWorkspaceJob(job) &&
      job.status !== 'saved' &&
      (job.type !== 'add-stream' || job.input.replacesStream === undefined)
  );
});

/** A cue change can precede its job update or survive a staging failure. */
const hasAnyCueEditsAtom = atom((get) => {
  const media = get(loadedMediaAtom);
  for (const [key, edits] of get(cueEditsAtom)) {
    const saved = get(jobsAtom).find(
      (job) =>
        job.type === 'add-stream' &&
        job.status === 'saved' &&
        job.input.source.path === media?.file.path &&
        (typeof key === 'number'
          ? job.input.replacesStream === key
          : job.id === key)
    );
    if (saved?.type !== 'add-stream' || !saved.input.editedCues) return true;
    const result =
      typeof key === 'string'
        ? getStagedSubtitle(get, key)?.original
        : undefined;
    const original =
      typeof key === 'number'
        ? media?.cuesByStream.get(key)
        : result?.ok
          ? result.cues
          : undefined;
    if (
      !original ||
      !haveSameCues(applyCueEdits(original, edits), saved.input.editedCues)
    )
      return true;
  }
  return false;
});

/**
 * Whether the loaded file has ANY unsaved work — staged stream changes or
 * unapplied cue edits on any stream — i.e. whether opening other media or
 * closing must ask first (see {@link openMedia}).
 */
const hasUnsavedChangesAtom = atom(
  (get) => get(hasStagedChangesAtom) || get(hasAnyCueEditsAtom)
);

const store = getDefaultStore();

/** One-shot timer pausing playback when the clock reaches the media's end. */
let playbackEndTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Bumped by every {@link resetWorkspace} — a load, a close, the demo. A
 * load captures it after ITS reset and drops a probe answer that arrives
 * once it changed: the file was replaced or closed meanwhile (or the same
 * file was reopened as a deliberate "start over"). Path equality would not
 * do — the same path can be loaded twice.
 */
let loadGeneration = 0;
export const downloadedSubtitleRatesAtom = atom<ReadonlyMap<string, number>>(
  new Map()
);

/**
 * Bumped whenever main is told to FORGET the open file (a close, the demo
 * — see {@link performMediaRequest}). A load captures it before `media.open`
 * and gives up if it changed by the time the open answers: main has already
 * forgotten the file the open just accepted, so loading it would leave the
 * two sides disagreeing. A later `open` is deliberately NOT counted — two
 * opens in flight both proceed, and the later reply wins on both sides.
 */
let closeGeneration = 0;

/**
 * The duration playback runs on: the `<video>` element's once reported,
 * else ffprobe's (or the demo's fictional one) — see
 * {@link LoadedMedia.playbackDuration}. 0 with no file. State-layer
 * internal: the transport reads it through {@link usePlayback}, the
 * timeline's extent and zoom bounds through `useTimeline`
 * (`subtitle-editing.ts`), so the seek bar, the strip and the end-of-media
 * timer agree on one number.
 */
export const playbackDurationAtom = atom<Milliseconds>((get) => {
  const media = get(loadedMediaAtom);
  return media?.playbackDuration ?? media?.file.duration ?? 0;
});

/** Duration of the loaded media, for playback (see {@link playbackDurationAtom}). */
function mediaDuration(): Milliseconds {
  return store.get(playbackDurationAtom);
}

/** One frame of the loaded video, for the frame-step transport buttons. */
export const mediaFrameRateAtom = atom(
  (get) =>
    get(loadedMediaAtom)?.streams.find(
      (stream): stream is VideoStreamDescriptor => stream.type === 'video'
    )?.frameRate
);

function frameStepMs(): Milliseconds {
  return 1000 / (store.get(mediaFrameRateAtom) ?? 24);
}

/** The clock's live position right now, clamped to the media's range. */
function livePosition(): Milliseconds {
  const position = playbackPositionAt(
    store.get(playbackClockAtom),
    performance.now()
  );
  return Math.min(Math.max(0, position), mediaDuration());
}

/**
 * (Re)schedules the end-of-playback stop. No polling: with the duration
 * known, ONE timeout at the remaining play time suffices — firing it pauses,
 * which re-anchors the clock at the media's end and thereby also stops the
 * UI's per-frame interpolation loops. Rescheduled on every re-anchor (play,
 * seek); cleared while paused.
 */
function scheduleEndOfPlayback(): void {
  if (playbackEndTimer !== undefined) clearTimeout(playbackEndTimer);
  playbackEndTimer = undefined;
  const clock = store.get(playbackClockAtom);
  if (clock.startedAt === undefined) return;
  playbackEndTimer = setTimeout(
    () => setPlaying(false),
    Math.max(0, mediaDuration() - clock.position)
  );
}

/**
 * Starts/stops playback by re-anchoring the clock — nothing ticks: the
 * animating UI interpolates the anchor per animation frame (see
 * `renderer/shared/playback`), and {@link scheduleEndOfPlayback} pauses at
 * the media's end. Playing at the end re-anchors paused (nothing to play).
 * Runs outside React (like the runner and the real `<video>` element's own
 * events), so playback survives screen switches; a real element (see
 * {@link loadMediaPath}) re-anchors THIS SAME clock via `WorkspacePreview`'s
 * effect commanding `video.play()`/`video.pause()` — this function stays the
 * single source of truth for "should it be playing" either way.
 */
function setPlaying(playing: boolean): void {
  const current = livePosition();
  store.set(
    playbackClockAtom,
    playing && current < mediaDuration()
      ? { position: current, startedAt: performance.now() }
      : { position: current }
  );
  scheduleEndOfPlayback();
}

/**
 * The layout preset a freshly loaded file opens in, per the "Default layout"
 * setting: a fixed preset, or — for `last` — whichever preset was showing
 * last, in this session or a previous one (`layout`, persisted by
 * {@link setLayoutPreset}).
 */
function defaultWorkspaceLayout(): WorkspaceLayout {
  const setting = readSetting('defaultLayout');
  return setting === 'last'
    ? readSetting('layout')
    : WORKSPACE_LAYOUT_PRESETS[setting];
}

/**
 * Switches the layout preset (the toolbar's Layout buttons, and the
 * select-a-subtitle auto-switch in {@link selectStream}) and remembers it as
 * the LAST layout — across restarts, through the settings store — so the
 * "Restore the last layout" setting has something to restore. Loading a
 * file seeds the preset instead (see {@link defaultWorkspaceLayout}) without
 * coming through here: a seed isn't a choice worth remembering.
 *
 * @param preset - The preset to show.
 */
export function setLayoutPreset(preset: LayoutPresetName): void {
  const layout = WORKSPACE_LAYOUT_PRESETS[preset];
  store.set(layoutAtom, layout);
  store.set(workspacePanelOverridesAtom, {});
  writeSetting('layout', layout);
}

/**
 * Discards the loaded file's staged (pending/queued) add/remove jobs — its
 * unapplied stream changes. Running jobs finish as Jobs-screen history and
 * finished ones stay listed until the user clears them (every card names
 * its source file, so they stay attributable after another file opens);
 * only intents that never ran go. Part of unloading a file, so
 * {@link resetWorkspace} runs it first.
 */
function discardStagedJobs(): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  const staged = store
    .get(jobsAtom)
    .filter(
      (job) =>
        isStructuralJob(job) &&
        (isEditableJob(job) || job.status === 'queued') &&
        job.input.source.path === media.file.path
    );
  for (const job of staged) discardWithoutHistory(job.id);
}

function discardWithoutHistory(jobId: string): void {
  void discardJobApi(jobId).catch((error: unknown) =>
    log.error(`Could not discard job ${jobId}:`, error)
  );
}

/**
 * Discards `job` if the file it was staged for is no longer loaded — closing
 * or opening another file can race a {@link stageJob} round trip still in
 * flight, so a job can arrive for a source {@link discardStagedJobs} already
 * ran past (and so never saw it to discard). Every staging action that calls
 * {@link stageJob} routes its result through this.
 *
 * @param job - The job as main just created (or matched) it.
 * @param sourcePath - The source it was staged for.
 */
function discardIfOrphaned(job: Job, sourcePath: string): void {
  if (store.get(loadedMediaAtom)?.file.path === sourcePath) return;
  log.debug(
    `Discarded the ${job.type} job ${job.id}: ${sourcePath} closed while it was being staged`
  );
  discardWithoutHistory(job.id);
}

/**
 * Resets every workspace (and subtitle-editing) atom for a load/close —
 * unloading the current file first: its staged jobs are discarded (see
 * {@link discardStagedJobs}) before the new one, if any, takes its place.
 * Reached only through the media-request flow
 * ({@link performMediaRequest}), which is what guarantees the unsaved-changes
 * confirmation ran first. Main's side of "the open file" is NOT touched
 * here: {@link loadMediaPath} has main open the new file BEFORE this runs,
 * and the close/demo paths tell main to forget it themselves.
 *
 * @param media - The newly loaded media, or `undefined` to reset to empty.
 * @param videoUrl - URL backing the real `<video>` element (see
 *   {@link videoUrlAtom}); omitted for the empty state.
 * @param isDemo - Whether `videoUrl` is the demo fixture (see
 *   {@link isDemoVideoAtom}). Defaults to `false`.
 */
function resetWorkspace(
  media: LoadedMedia | undefined,
  videoUrl?: string,
  isDemo = false
): void {
  loadGeneration += 1;
  resetWorkspaceHistory();
  store.set(downloadedSubtitleRatesAtom, new Map());
  store.set(selectedStreamsAtom, []);
  store.set(selectedStagedSubtitleJobAtom, undefined);
  discardStagedJobs();
  setPlaying(false);
  store.set(videoUrlAtom, videoUrl);
  store.set(isDemoVideoAtom, isDemo);
  store.set(loadedMediaAtom, media);
  store.set(streamFilterAtom, 'all');
  store.set(layoutAtom, defaultWorkspaceLayout());
  store.set(workspacePanelOverridesAtom, {});
  store.set(playbackClockAtom, { position: 0 });
  store.set(selectedStagedAudioJobAtom, undefined);
  store.set(
    selectedEmbeddedAudioIndexAtom,
    defaultAudioIndex(media?.streams ?? [])
  );
  store.set(audioProxyProgressAtom, undefined);
  store.set(requestedOverlaySubtitleKeyAtom, undefined);
  subtitleRequests.clear();
  store.set(stagedSubtitleReadsAtom, new Map());
  store.set(resetSubtitleEditingAtom);
}

/** The audio track to play by default: the `default`-flagged one, else the first. */
function defaultAudioIndex(
  streams: readonly StreamDescriptor[]
): number | undefined {
  return (
    streams.find(
      (stream) => stream.type === 'audio' && stream.flags?.includes('default')
    )?.index ?? streams.find((stream) => stream.type === 'audio')?.index
  );
}

/**
 * Loads the built-in demo file — the dev-only stand-in for real probe data
 * until the ffmpeg library lands, behind the empty state's "Load demo file"
 * entry — resetting the whole workspace; reached through
 * {@link openDemoMedia}, never called directly. The
 * `streams`/`cuesByStream`/`duration` stay the FICTIONAL
 * ~24-minute scenario (`MOCK_STREAMS`/`MOCK_CUES_BY_STREAM`/`MOCK_FILE`) —
 * a real 6-second clip (`tests/assets/sample-h264.mp4`) LOOPS underneath it
 * for genuine, visible playback instead of the placeholder glyph (see
 * {@link isDemoVideoAtom} for how the two reconcile).
 *
 * A no-op for a real, PACKAGED install (`AppInfo.isPackaged`, awaited from
 * {@link readAppInfo} — main-process-only, so unlike a build-time flag it
 * stays available for `npm run dev` AND an unpacked `npm run build` run,
 * i.e. the e2e suite: see AGENTS.md roadmap 3.13 for why a build-time-only
 * check (`import.meta.env.DEV`) broke that coverage). Mock/debug code has
 * no business RUNNING for a real user, even though — unlike a build-time
 * flag — this can't stop it from shipping in the bundle; that trade-off is
 * deliberate here (see the roadmap note).
 */
async function loadDemoMedia(): Promise<void> {
  const info = await readAppInfo();
  if (info.isPackaged) return;
  const { default: videoUrl } =
    await import('../../../tests/assets/sample-h264.mp4');
  resetWorkspace(
    {
      file: MOCK_FILE,
      streams: MOCK_STREAMS,
      cuesByStream: MOCK_CUES_BY_STREAM,
      probe: { status: 'ready' },
      subtitleReads: new Map(),
      waveforms: new Map(
        [...MOCK_WAVEFORMS].map(([index, waveform]) => [
          index,
          { status: 'ready' as const, waveform },
        ])
      ),
      audioProxies: new Map(),
    },
    videoUrl,
    true
  );
  log.debug('Loaded the demo media');
}

/**
 * Loads a real file by its OS path — a drop's (see {@link openDroppedFile})
 * or the OS open dialog's pick — in two awaited steps that never block the
 * user. First `media.open`: main validates and describes it (an existing,
 * readable regular file; its `size`) and from then on streams it — and
 * only it — through the `take-media://` scheme, so the `<video>` element's
 * `src` is set only AFTER main confirmed (a request racing ahead of that
 * would find nothing to serve); the file chip shows and playback works from
 * here. Then `media.probe` (roadmap 5.6): ffprobe lists the streams while
 * the Streams panel shows its loading state, and {@link applyProbe} fills
 * them in — or the panel's failure copy. Cues still stay empty (the cue
 * reads follow). Cancellation needs no call of its own: main aborts a
 * running probe when another file is opened or this one closed, and the
 * two generation checks below drop whatever such a superseded load still
 * hears back (see {@link loadGeneration}/{@link closeGeneration}). An
 * EXPECTED open failure (the file vanished, is a folder, is unreadable)
 * leaves the workspace as it was and surfaces through
 * {@link mediaOpenFailureAtom}. Reached through {@link openMedia}, never
 * called directly.
 *
 * @param path - The file's absolute OS path.
 */
async function loadMediaPath(path: string): Promise<void> {
  const closesBefore = closeGeneration;
  const opened = await openMediaFile(path);
  // A close or demo switch supersedes an open that was still in flight.
  if (closeGeneration !== closesBefore) {
    log.debug(`Dropped the open of ${path}: the workspace closed meanwhile`);
    return;
  }
  if (!opened.ok) {
    store.set(mediaOpenFailureAtom, {
      fileName: fileBaseName(path),
      error: opened.error,
    });
    return;
  }
  await loadOpenedMedia(opened.file);
}

/** Displays an accepted file immediately, then hydrates its streams. */
async function loadOpenedMedia(file: FileDescriptor): Promise<void> {
  const { path } = file;
  resetWorkspace(
    {
      file,
      streams: [],
      cuesByStream: new Map(),
      probe: { status: 'loading' },
      subtitleReads: new Map(),
      waveforms: new Map(),
      audioProxies: new Map(),
    },
    mediaUrl(path)
  );
  const generation = loadGeneration;
  const probed = await probeMediaFile(path);
  if (generation !== loadGeneration) return;
  applyProbe(probed);
  if (!probed.ok) return;
  // Make cues available first, then prepare playable audio before the waveform.
  enqueueMediaRead(() => readSubtitleStreams(path, generation));
  ensureAudioProxy();
  ensureWaveform();
}

/** Restores the initial workspace before first paint and probes in the background. */
export async function restoreWorkspaceOnStartup(): Promise<void> {
  onApiEvent('jobs.openOutput', ({ source, path }) => {
    if (
      store.get(loadedPathAtom) === source &&
      !store.get(pendingMediaRequestAtom) &&
      !pickingFile
    )
      openMedia(path);
  });
  const file = await restoreMediaOnStartup();
  if (!file) return;
  void loadOpenedMedia(file).catch((error: unknown) => {
    log.error('Failed to load streams for the resumed file:', error);
  });
}

/** Serializes embedded subtitle scans, waveform decodes and audio proxy work. */
let mediaReads: Promise<void> = Promise.resolve();

async function runMediaRead(task: () => Promise<void>): Promise<void> {
  return task().catch((error: unknown) => {
    log.error('A media read failed unexpectedly:', error);
  });
}

/** Appends a full media read to {@link mediaReads}. */
function enqueueMediaRead(task: () => Promise<void>): void {
  const run = (): Promise<void> => runMediaRead(task);
  mediaReads = mediaReads.then(run, run);
}

let waveformRequestId = 0;

/** Records one track's waveform state on the loaded media. */
function setWaveformState(key: AudioTrackKey, state: WaveformState): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  const waveforms = new Map(media.waveforms);
  waveforms.set(key, state);
  store.set(loadedMediaAtom, { ...media, waveforms });
}

/** Tracks progressive peaks for either a standalone read or a proxy conversion. */
function subscribeWaveformBatches(
  key: AudioTrackKey,
  generation: number,
  { requestId, channels }: ProxyWaveformRequest,
  onUpdate?: () => void
): () => void {
  let peaks = new Uint8Array(0);
  let length = 0;
  return onApiEvent('media.waveformBatch', (batch) => {
    if (batch.requestId !== requestId || generation !== loadGeneration) return;
    const pending = store.get(loadedMediaAtom)?.waveforms.get(key);
    if (pending?.status !== 'loading' || pending.requestId !== requestId)
      return;
    if (batch.firstBucket === 0 && length > 0) {
      // A new encoder attempt must not overwrite the data in earlier views.
      peaks = new Uint8Array(0);
      length = 0;
    }
    if (batch.firstBucket * channels !== length) return;
    const end = length + batch.peaks.length;
    if (end > peaks.length) {
      const grown = new Uint8Array(Math.max(end, peaks.length * 2));
      grown.set(peaks);
      peaks = grown;
    }
    peaks.set(batch.peaks, length);
    length = end;
    onUpdate?.();
    setWaveformState(key, {
      ...pending,
      waveform: {
        channels,
        peaksPerSecond: batch.peaksPerSecond,
        peaks: peaks.subarray(0, length),
      },
    });
  });
}

/**
 * Reads the selected track's waveform in stereo when the source has two or
 * more channels. A disk cache hit bypasses {@link mediaReads}. Decoding on
 * a miss waits for its turn. Skip demo tracks, which have fixture peaks,
 * and waveforms that are already ready or loading. A track switch while a read runs
 * lets that read finish into the cache — main's cancellation is per file,
 * not per query, and a decoded waveform is worth keeping — then reads the
 * newly selected track.
 */
export function ensureWaveform(): void {
  const generation = loadGeneration;
  const media = store.get(loadedMediaAtom);
  const index = store.get(selectedAudioIndexAtom);
  const staged = store.get(selectedStagedAudioAtom);
  const key = store.get(selectedAudioKeyAtom);
  if (
    !media ||
    media.probe.status !== 'ready' ||
    index === undefined ||
    key === undefined ||
    (!staged && store.get(isDemoVideoAtom))
  ) {
    return;
  }
  const stream =
    staged?.stream ?? media.streams.find((entry) => entry.index === index);
  if (!stream || stream.type !== 'audio') return;
  const channels: WaveformChannels = (stream.channels ?? 2) < 2 ? 1 : 2;
  const cached = media.waveforms.get(key);
  if (cached?.status === 'loading' || cached?.status === 'ready') {
    return;
  }
  const requestId = ++waveformRequestId;
  setWaveformState(key, { status: 'loading', requestId, channels });
  const isCurrent = (): boolean => {
    const pending = store.get(loadedMediaAtom)?.waveforms.get(key);
    return (
      generation === loadGeneration &&
      pending?.status === 'loading' &&
      pending.requestId === requestId
    );
  };
  const read = (cacheOnly: boolean, requestId?: number) =>
    staged
      ? readStagedWaveform(staged.jobId, channels, cacheOnly, requestId)
      : readMediaWaveform(
          media.file.path,
          index,
          channels,
          cacheOnly,
          requestId
        );
  const checkCache = runMediaRead(async () => {
    const result = await read(true);
    if (isCurrent() && result.ok) {
      setWaveformState(key, { status: 'ready', waveform: result.waveform });
    }
  });

  let firstUpdateAt: number | undefined;
  const queuedAt = performance.now();

  enqueueMediaRead(async () => {
    await checkCache;
    if (!isCurrent()) return;
    const startedAt = performance.now();
    const stopBatches = subscribeWaveformBatches(
      key,
      generation,
      { requestId, channels },
      () => {
        firstUpdateAt ??= performance.now();
      }
    );
    const result = await read(false, requestId).finally(stopBatches);
    if (!isCurrent()) return;
    if (result.ok) {
      const finishedAt = performance.now();
      const queuedMs = Math.round(startedAt - queuedAt);
      const firstUpdateMs = Math.round(
        (firstUpdateAt ?? finishedAt) - startedAt
      );
      const totalMs = Math.round(finishedAt - startedAt);
      setWaveformState(key, { status: 'ready', waveform: result.waveform });
      log.debug(
        `Read the ${channels}-channel waveform for audio track #${index} in ${totalMs} ms (waited ${queuedMs} ms to start, first update after ${firstUpdateMs} ms)`
      );
    } else if (result.error.kind !== 'cancelled') {
      setWaveformState(key, { status: 'failed', error: result.error });
    }
  });
}

/**
 * Records one track's audio proxy state on the loaded media — or removes
 * it (`undefined`), so the next {@link ensureAudioProxy} starts over.
 */
function setAudioProxyState(
  key: AudioTrackKey,
  state: AudioProxyState | undefined
): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  const audioProxies = new Map(media.audioProxies);
  if (state === undefined) {
    audioProxies.delete(key);
  } else {
    audioProxies.set(key, state);
  }
  store.set(loadedMediaAtom, { ...media, audioProxies });
}

/**
 * Makes sure the SELECTED audio track can be heard in the Preview: when
 * Chromium can't decode its codec (`isPreviewPlayableAudio`) and the
 * `convertPreviewAudio` setting is on, main converts it into an audio
 * proxy (`media.prepareAudioProxy`) or restores it from disk. Only conversion
 * waits behind other full reads ({@link mediaReads}). Skip a track already
 * checking the cache, queued, converting or ready (a failed one is retried),
 * and for the demo. Called after the probe, on every track selection, and
 * when the setting changes (`WorkspacePreview`). A track deselected — or
 * the setting turned off — while queued is dropped from the queue; one
 * already converting finishes into the cache (main's cancellation is per
 * file, not per query), unless the setting is turned off, which main
 * follows by cancelling it.
 */
export function ensureAudioProxy(): void {
  const media = store.get(loadedMediaAtom);
  const index = store.get(selectedAudioIndexAtom);
  const staged = store.get(selectedStagedAudioAtom);
  const key = store.get(selectedAudioKeyAtom);
  if (
    !media ||
    (!staged && store.get(isDemoVideoAtom)) ||
    media.probe.status !== 'ready' ||
    index === undefined ||
    key === undefined ||
    !readSetting('convertPreviewAudio')
  ) {
    return;
  }
  const stream =
    staged?.stream ?? media.streams.find((entry) => entry.index === index);
  if (
    stream?.type !== 'audio' ||
    (!staged && isPreviewPlayableAudio(stream.codec))
  )
    return;
  const current = media.audioProxies.get(key);
  if (current && current.status !== 'failed') return;
  setAudioProxyState(key, { status: 'checking-cache' });
  const generation = loadGeneration;
  const path = staged?.path ?? media.file.path;
  const inputIndex = staged ? 0 : index;
  const prepare = (cacheOnly: boolean, waveform?: ProxyWaveformRequest) =>
    staged
      ? prepareStagedAudioProxy(staged.jobId, cacheOnly, waveform)
      : prepareMediaAudioProxy(path, index, cacheOnly, waveform);
  const isSelected = (): boolean =>
    store.get(selectedAudioKeyAtom) === key &&
    readSetting('convertPreviewAudio');

  const convert = async (): Promise<void> => {
    if (generation !== loadGeneration) return;
    if (!isSelected()) {
      setAudioProxyState(key, undefined);
      return;
    }
    setAudioProxyState(key, { status: 'converting' });
    const stopProgress = onApiEvent('media.audioProxyProgress', (progress) => {
      if (
        generation !== loadGeneration ||
        progress.path !== path ||
        progress.streamIndex !== inputIndex
      ) {
        return;
      }
      store.set(audioProxyProgressAtom, {
        key,
        outTime: progress.outTime,
      });
    });
    const pending = store.get(loadedMediaAtom)?.waveforms.get(key);
    const waveform =
      pending?.status === 'loading'
        ? { requestId: pending.requestId, channels: pending.channels }
        : undefined;
    const stopBatches =
      waveform && subscribeWaveformBatches(key, generation, waveform);
    try {
      const result = await prepare(false, waveform);
      if (generation !== loadGeneration) return;
      if (!result.ok) {
        setAudioProxyState(
          key,
          result.error.kind === 'cancelled'
            ? undefined
            : { status: 'failed', error: result.error }
        );
        return;
      }
      setAudioProxyState(key, { status: 'ready', url: result.url });
      const latest = store.get(loadedMediaAtom)?.waveforms.get(key);
      if (
        result.waveform &&
        waveform &&
        latest?.status === 'loading' &&
        latest.requestId === waveform.requestId
      ) {
        setWaveformState(key, { status: 'ready', waveform: result.waveform });
      }
    } finally {
      stopBatches?.();
      stopProgress();
      if (generation === loadGeneration) {
        store.set(audioProxyProgressAtom, undefined);
      }
    }
  };

  const checkCache = runMediaRead(async () => {
    const result = await prepare(true);
    if (generation !== loadGeneration) return;
    if (result.ok) {
      setAudioProxyState(key, { status: 'ready', url: result.url });
    } else if (isSelected()) {
      setAudioProxyState(key, { status: 'queued' });
    } else {
      setAudioProxyState(key, undefined);
    }
  });
  enqueueMediaRead(async () => {
    await checkCache;
    if (
      generation === loadGeneration &&
      store.get(loadedMediaAtom)?.audioProxies.get(key)?.status === 'queued'
    ) {
      await convert();
    }
  });
}

/**
 * Fills the loaded file in with what the probe reported — its streams, the
 * container and duration on the descriptor, the default audio track — or
 * records the failure for the Streams panel. A `cancelled` answer is the
 * one failure that leaves no trace: the file is gone from the workspace
 * already (the generation check normally drops it before it gets here).
 *
 * @param result - The answer of `media.probe` for the LOADED file.
 */
function applyProbe(result: MediaProbeResult): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  if (!result.ok) {
    if (result.error.kind === 'cancelled') return;
    store.set(loadedMediaAtom, {
      ...media,
      probe: { status: 'failed', error: result.error },
    });
    return;
  }
  const { file, streams } = result.info;
  store.set(loadedMediaAtom, {
    ...media,
    file: { ...media.file, ...file },
    streams,
    probe: { status: 'ready' },
    subtitleReads: new Map(
      streams
        .filter(isEditableSubtitle)
        .map((stream) => [stream.index, { status: 'loading' as const }])
    ),
  });
  store.set(selectedEmbeddedAudioIndexAtom, defaultAudioIndex(streams));
}

/** Reads embedded text tracks together and publishes cues for the current load. */
async function readSubtitleStreams(
  path: string,
  generation: number
): Promise<void> {
  if (generation !== loadGeneration) return;
  const reads = store.get(loadedMediaAtom)?.subtitleReads;
  if (!reads) return;
  const indexes = [...reads]
    .filter(([, read]) => read.status === 'loading')
    .map(([index]) => index);
  if (indexes.length === 0) return;
  const result = await readMediaSubtitleTracks(path, indexes);
  if (generation !== loadGeneration) return;
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  const subtitleReads = new Map(media.subtitleReads);
  if (!result.ok) {
    if (result.error.kind === 'cancelled') return;
    for (const index of indexes) {
      subtitleReads.set(index, { status: 'failed', error: result.error });
    }
    store.set(loadedMediaAtom, { ...media, subtitleReads });
    return;
  }

  const cuesByStream = new Map(media.cuesByStream);
  for (const [index, cues] of result.cuesByStream) {
    subtitleReads.set(index, { status: 'ready' });
    cuesByStream.set(index, cues);
  }
  store.set(loadedMediaAtom, {
    ...media,
    streams: media.streams.map((stream) => {
      const cues = result.cuesByStream.get(stream.index);
      return stream.type === 'subtitle' && cues
        ? { ...stream, cueCount: cues.length }
        : stream;
    }),
    cuesByStream,
    subtitleReads,
  });
}

/**
 * Records the `<video>` element's own duration once it reports it
 * (`loadedmetadata`) as the one PLAYBACK runs on — see
 * {@link LoadedMedia.playbackDuration} for why it wins over ffprobe's there.
 * No-op once no file is loaded (a stale event from a since-closed/replaced
 * file).
 *
 * @param duration - The video element's real duration.
 */
export function reportVideoMetadata(duration: Milliseconds): void {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  store.set(loadedMediaAtom, { ...media, playbackDuration: duration });
}

/**
 * Corrects the playback clock from the real `<video>` element's own
 * `timeupdate`, so the interpolated UI (seek bar, timecode) can't drift from
 * actual playback (buffering stalls, a throttled background tab, …) — only
 * re-anchors past {@link VIDEO_SYNC_DRIFT_MS} so normal playback (which
 * already tracks wall-clock time) doesn't fight the animation-frame
 * interpolation with a constant stream of no-op writes.
 *
 * @param position - The video element's real current position.
 */
export function syncVideoPosition(position: Milliseconds): void {
  const clock = store.get(playbackClockAtom);
  const now = performance.now();
  if (
    Math.abs(playbackPositionAt(clock, now) - position) < VIDEO_SYNC_DRIFT_MS
  ) {
    return;
  }
  store.set(
    playbackClockAtom,
    clock.startedAt === undefined ? { position } : { position, startedAt: now }
  );
}

/**
 * Carries out a media request — right away when nothing could be lost, or
 * once the user confirmed discarding the loaded file's changes (see
 * {@link requestMedia}). Every path goes through {@link resetWorkspace},
 * which unloads the current file (staged jobs discarded) first. Closing,
 * and loading the demo (which main never learns about), also tell main to
 * forget the open file (`media.close`) so its URL stops resolving; opening
 * a path replaces it on main's side instead ({@link loadMediaPath}).
 *
 * @param request - The request to perform.
 */
async function performMediaRequest(request: MediaRequest): Promise<void> {
  if (request.type === 'close') {
    closeGeneration += 1;
    resetWorkspace(undefined);
    await closeMediaFile();
    return;
  }
  if (request.type === 'open-demo') {
    closeGeneration += 1;
    await closeMediaFile();
    await loadDemoMedia();
    return;
  }
  await loadMediaPath(request.path);
}

/**
 * Performs a media request in the background (see
 * {@link performMediaRequest}), logging a failure the request itself didn't
 * expect — the expected ones (a vanished file, …) surface as data.
 *
 * @param request - The request to perform.
 */
function startMediaRequest(request: MediaRequest): void {
  performMediaRequest(request).catch((error: unknown) => {
    const target =
      request.type === 'open' ? `open ${request.path}` : request.type;
    log.error(`The media request (${target}) failed:`, error);
  });
}

/**
 * Routes a media request: performed immediately when nothing can be lost
 * (no file loaded, or no unsaved changes), otherwise parked in
 * {@link pendingMediaRequestAtom} for the app shell's confirmation dialog —
 * nothing happens until {@link confirmMediaRequest}, and
 * {@link cancelMediaRequest} drops it without a trace.
 *
 * @param request - The request to route.
 */
function requestMedia(request: MediaRequest): void {
  if (store.get(loadedMediaAtom) && store.get(hasUnsavedChangesAtom)) {
    store.set(pendingMediaRequestAtom, request);
    return;
  }
  startMediaRequest(request);
}

/**
 * Opens media by OS path — THE single entry point: a drop onto the empty
 * state or the loaded workspace (via {@link openDroppedFile}, which resolves
 * the path), the OS picker behind the top bar's `Open media…` and the drop
 * zone's click (via {@link pickAndOpenMedia}), the `⌘/Ctrl+O` shortcut, or
 * a file opened from the OS (an IPC-driven caller lands here too,
 * confirmation included). With a file already loaded the new one REPLACES
 * it — its staged jobs are discarded and the workspace resets — after the
 * user confirms, if that file has unsaved changes (see {@link requestMedia});
 * nothing happens on cancel. Reopening the very same file works the same
 * way, as a deliberate "start over" for that file.
 *
 * @param path - The file's absolute OS path.
 */
export function openMedia(path: string): void {
  requestMedia({ type: 'open', path });
}

/** Whether a workspace file picker is open. */
let pickingFile = false;

/**
 * Shows the OS open-file dialog (`dialogs.openMedia`, filtered to the
 * accepted video extensions) and opens the pick through {@link openMedia};
 * a cancelled dialog changes nothing. The pick comes BEFORE any
 * discard-unsaved-changes confirmation — the OS dialog is modal, so that is
 * the only order there is — and the confirmation then names the picked
 * file. One dialog at a time: a request while one is up is ignored (the
 * modal blocks the window anyway; this covers a platform where it
 * wouldn't).
 */
export async function pickAndOpenMedia(): Promise<void> {
  if (pickingFile) return;
  pickingFile = true;
  try {
    const path = await showOpenMediaDialog();
    if (path === undefined) return;
    openMedia(path);
  } catch (error) {
    log.error('The open-media dialog failed:', error);
  } finally {
    pickingFile = false;
  }
}

/**
 * Opens the built-in demo file — dev-only: {@link loadDemoMedia} is a no-op
 * for a packaged install, and the empty state's "Load demo file" entry that
 * calls this hides itself there too — through the same request flow as real
 * media, confirmation included.
 */
export function openDemoMedia(): void {
  requestMedia({ type: 'open-demo' });
}

/**
 * The OS path of a dropped `File` — the browser hands the page a `File`
 * with no path (Electron 32 removed `File.path`), so the preload resolves
 * it (`getPathForFile`). A `File` with no file on disk behind it (one built
 * in memory by script) has none: that surfaces as a `no-path` failure
 * ({@link mediaOpenFailureAtom}) and the caller stops.
 *
 * @param file - The dropped file.
 * @returns Its absolute OS path, or `undefined` when it has none.
 */
function droppedFilePath(file: File): string | undefined {
  const path = getPathForFile(file);
  if (path !== '') return path;
  log.warn(
    `Could not open the dropped ${file.name}: no file on disk behind it`
  );
  store.set(mediaOpenFailureAtom, {
    fileName: file.name,
    error: {
      kind: 'no-path',
      message: `${file.name} has no file on disk behind it`,
    },
  });
  return undefined;
}

/**
 * Opens a dropped `File` by its OS path (see {@link droppedFilePath})
 * through {@link openMedia}, confirmation included. A `File` with no file
 * on disk behind it can't be opened at all — there is nothing to confirm.
 *
 * @param file - The dropped file (see `useFileDrop` in the workspace screen).
 */
export function openDroppedFile(file: File): void {
  const path = droppedFilePath(file);
  if (path === undefined) return;
  openMedia(path);
}

/**
 * Stages dropped subtitle or audio files as new streams of the loaded
 * file — a pending add-stream job for the file at its OS path (see
 * {@link droppedFilePath}), shown as a staged "added" row like every other
 * staged change. Nothing is opened or replaced, so nothing asks for
 * confirmation; main's dedup makes a second drop of the same file a no-op.
 * The workspace screen only routes files `addedStreamType` recognizes here,
 * and only while a file is loaded (with none, they're rejected like any
 * other non-video file); a no-op with nothing loaded.
 *
 * @param files - Accepted files in drop order.
 */
export function addDroppedStreams(files: readonly File[]): void {
  if (!store.get(loadedMediaAtom)) return;
  const generation = loadGeneration;
  const additions: FileDescriptor[] = [];
  for (const file of files) {
    const path = droppedFilePath(file);
    if (path === undefined) continue;
    additions.push({
      path,
      name: file.name,
      container: fileExtension(file.name).toLowerCase(),
      size: file.size,
    });
  }
  if (additions.length)
    void recordPendingAction(() => stageStreamAdditions(generation, additions));
}

/**
 * Closes the loaded file — after confirmation if it has unsaved changes (see
 * {@link requestMedia}) — leaving the empty/drop state. Staged (never-run)
 * jobs are discarded; running ones finish as Jobs-screen history, finished
 * ones stay until the user clears them. A no-op with nothing loaded.
 */
export function closeFile(): void {
  if (!store.get(loadedMediaAtom)) return;
  requestMedia({ type: 'close' });
}

/**
 * Confirms the pending {@link MediaRequest}: the loaded file's unsaved
 * changes are discarded and the request performed. A no-op without one.
 */
export function confirmMediaRequest(): void {
  const request = store.get(pendingMediaRequestAtom);
  if (!request) return;
  store.set(pendingMediaRequestAtom, undefined);
  // The user chose to lose work: staged stream changes and cue edits.
  log.info(
    `Discarded the unsaved changes of ${store.get(loadedMediaAtom)?.file.path ?? 'the loaded file'}`
  );
  startMediaRequest(request);
}

/** Cancels the pending {@link MediaRequest}: nothing changes, the loaded file stays. */
export function cancelMediaRequest(): void {
  store.set(pendingMediaRequestAtom, undefined);
}

/** Dismisses the "could not open" failure (see {@link mediaOpenFailureAtom}). */
export function dismissMediaOpenFailure(): void {
  store.set(mediaOpenFailureAtom, undefined);
}

/**
 * Selects a stream row. Ctrl-click toggles rows in selection order.
 *
 * @param index - The stream's container index.
 * @param additive - Whether Ctrl was held when selecting the row.
 */
export function selectStream(index: number, additive = false): void {
  const addition = store
    .get(stagedAdditionsAtom)
    .find(({ stream }) => stream.index === index);
  const stream =
    addition?.stream ??
    store.get(loadedMediaAtom)?.streams.find((entry) => entry.index === index);
  if (!stream || stream.readonly) return;
  const key = addition?.jobId ?? index;
  const current = store.get(selectedStreamsAtom);
  const row = {
    key,
    timelineSubtitle:
      addition?.stream.type === 'subtitle' || isEditableSubtitle(stream),
  };
  const next = !additive
    ? [row]
    : current.some((entry) => entry.key === key)
      ? current.filter((entry) => entry.key !== key)
      : [...current, row];
  updateStreamSelection(next);
  if (!additive && typeof key === 'string' && row.timelineSubtitle) {
    ensureStagedSubtitleRead(key, true);
  }
  if (!additive && addition?.stream.type === 'audio') {
    selectAudio(index);
    if (store.get(layoutPresetAtom) === 'streams') {
      setLayoutPreset('all');
    }
  }
}

/** Keeps the cue editor in sync when either of its available tracks changes. */
function updateStreamSelection(next: readonly SelectedStream[]): void {
  const [previousPrimary, previousSecondary] = timelineSubtitleKeys(
    store.get(selectedStreamsAtom)
  );
  const [primary, secondary] = timelineSubtitleKeys(next);
  if (
    previousPrimary !== primary ||
    (previousSecondary !== secondary && store.get(editingSecondarySubtitleAtom))
  ) {
    store.set(selectedCueIndexAtom, undefined);
    store.set(selectedCueIndicesAtom, new Set());
    store.set(editingSecondarySubtitleAtom, false);
  }
  store.set(selectedStreamsAtom, next);
  if (previousPrimary !== primary) setPrimarySubtitle(primary);
  if (typeof secondary === 'string' && previousSecondary !== secondary) {
    ensureStagedSubtitleRead(secondary, true);
  }
}

/** Sets the first Timeline track after the selected subtitle order changes. */
function setPrimarySubtitle(key?: number | string): void {
  if (typeof key === 'string') {
    selectStagedSubtitle(key);
    return;
  }
  store.set(selectedStagedSubtitleJobAtom, undefined);
  store.set(primarySubtitleIndexAtom, key);
  if (key !== undefined) store.set(requestedOverlaySubtitleKeyAtom, key);
  if (key !== undefined && store.get(layoutPresetAtom) === 'streams') {
    setLayoutPreset('all');
  }
}

// Request identity prevents late FFmpeg results from overwriting a newer decoding.
const subtitleRequests = new Map<string, { encoding?: SubtitleEncoding }>();

// Staged row indices can shift as jobs leave the queue. Keep surviving
// selections by job ID so those shifts cannot select a different row.
store.sub(stagedAdditionsAtom, () => {
  const additions = store.get(stagedAdditionsAtom);
  // History can change the source decoding without changing the job ID.
  for (const { jobId, encoding } of additions) {
    if (encoding && subtitleRequests.get(jobId)?.encoding !== encoding) {
      ensureStagedSubtitleRead(jobId);
    }
  }
  const current = store.get(selectedStreamsAtom);
  const next = current.filter(
    ({ key }) =>
      typeof key === 'number' || additions.some(({ jobId }) => jobId === key)
  );
  if (next.length !== current.length) {
    updateStreamSelection(next);
  }
  const edits = store.get(cueEditsAtom);
  const survivingEdits = new Map(
    [...edits].filter(
      ([key]) =>
        typeof key === 'number' || additions.some(({ jobId }) => jobId === key)
    )
  );
  if (survivingEdits.size !== edits.size) {
    store.set(cueEditsAtom, survivingEdits);
  }
});

/** Opens an external subtitle in the cue viewer using the same read as duplicate detection. */
function selectStagedSubtitle(jobId: string): void {
  if (store.get(selectedStagedSubtitleJobAtom) !== jobId) {
    store.set(primarySubtitleIndexAtom, undefined);
    store.set(selectedCueIndexAtom, undefined);
    store.set(selectedCueIndicesAtom, new Set());
    store.set(selectedStagedSubtitleJobAtom, jobId);
  }
  if (store.get(layoutPresetAtom) === 'streams') {
    setLayoutPreset('all');
  }
  ensureStagedSubtitleRead(jobId, true);
}

/** Change the same pending revision that undo, redo and execution use. */
export function reopenSubtitle(
  jobId: string,
  encoding: SubtitleEncoding
): void {
  void recordPendingAction(async () => {
    const before = store.get(jobsAtom).find((job) => job.id === jobId);
    if (
      before?.type !== 'add-stream' ||
      !before.input.subtitleEncoding ||
      !isEditableJob(before) ||
      before.input.editedCues ||
      store.get(cueEditsAtom).has(jobId)
    )
      return;
    if (before.input.subtitleEncoding === encoding) {
      ensureStagedSubtitleRead(jobId, true);
      return;
    }
    const after = {
      ...before,
      input: { ...before.input, subtitleEncoding: encoding },
    };
    if (await restorePendingJobs([{ id: jobId, before, after }])) {
      store.set(selectedCueIndexAtom, undefined);
      store.set(selectedCueIndicesAtom, new Set());
    }
  }).catch((error: unknown) => log.error('Could not reopen subtitle', error));
}

function ensureStagedSubtitleRead(jobId: string, retry = false): void {
  const addition = store
    .get(stagedAdditionsAtom)
    .find((entry) => entry.jobId === jobId);
  if (!addition || addition.merged) return;
  const reads = store.get(stagedSubtitleReadsAtom);
  const encoding = addition.encoding;
  if (
    reads.has(jobId) &&
    subtitleRequests.get(jobId)?.encoding === encoding &&
    !(retry && reads.get(jobId)?.ok === false)
  )
    return;
  const request = { encoding };
  subtitleRequests.set(jobId, request);
  store.set(stagedSubtitleReadsAtom, new Map(reads).set(jobId, undefined));
  const generation = loadGeneration;
  void readStagedSubtitles(jobId)
    .catch((error: unknown): MediaSubtitlesResult => {
      log.error(`Could not read staged subtitle job ${jobId}:`, error);
      return {
        ok: false,
        error: { kind: 'unreadable', message: String(error) },
      };
    })
    .then((result) => {
      if (
        generation === loadGeneration &&
        subtitleRequests.get(jobId) === request
      ) {
        const current = store.get(stagedSubtitleReadsAtom);
        store.set(stagedSubtitleReadsAtom, new Map(current).set(jobId, result));
      }
    });
}

/** One reorder request per source may use the mirrored order at a time. */
const pendingReorders = new Set<string>();

/** Anchors pending additions by job ID to the next embedded track in the order. */
function addedStreamPlacements(
  ordered: readonly StreamDescriptor[],
  additions: ReadonlyMap<number, StagedAddition>,
  titles: ReadonlyMap<number, string>
): AddedStreamPlacement[] {
  const placements: AddedStreamPlacement[] = [];
  let beforeIndex: number | null = null;
  for (const { index } of ordered.toReversed()) {
    const add = additions.get(index);
    if (!add) {
      beforeIndex = index;
    } else if (add.editable) {
      const title = titles.get(index);
      placements.push({
        jobId: add.jobId,
        beforeIndex,
        ...(title === undefined ? {} : { title }),
      });
    }
  }
  return placements.reverse();
}

/** Moves a track, or its selected same-type peers, into the target's place. */
async function reorderStreams(from: number, to: number): Promise<void> {
  const media = store.get(loadedMediaAtom);
  const existing = store.get(stagedReorderAtom);
  if (
    !media ||
    pendingReorders.has(media.file.path) ||
    (existing && !isEditableJob(existing))
  )
    return;

  const rows = store.get(workspaceStreamItemsAtom);
  const reordered = moveStreamRows(
    rows,
    store.get(selectedStreamIndicesAtom),
    from,
    to
  );
  if (reordered === rows) return;
  const ordered = reordered.map(({ stream }) => stream);
  const additions = store.get(stagedAdditionsAtom);
  const addedByIndex = new Map(additions.map((add) => [add.stream.index, add]));
  const embedded = ordered.filter(({ index }) => !addedByIndex.has(index));
  const streamOrder = embedded.map(({ index }) => index);
  const savedTitles = new Map(
    existing?.input.addedStreamPlacements?.map(({ jobId, title }) => [
      jobId,
      title,
    ])
  );
  const titles = new Map<number, string>();
  for (const { jobId, stream } of additions) {
    const title = savedTitles.get(jobId);
    if (title !== undefined) titles.set(stream.index, title);
  }
  const placements = addedStreamPlacements(ordered, addedByIndex, titles);
  const pendingAdditionIds = additions
    .filter(({ editable }) => editable)
    .map(({ jobId }) => jobId);
  const needsPlacements = placements.some(
    ({ beforeIndex, jobId, title }, position) =>
      beforeIndex !== null ||
      jobId !== pendingAdditionIds[position] ||
      title !== undefined
  );
  const needsEmbeddedOrder = streamOrder.some(
    (index, position) => index !== media.streams[position]?.index
  );

  pendingReorders.add(media.file.path);
  try {
    if (
      !needsEmbeddedOrder &&
      !needsPlacements &&
      !existing?.input.streamTitles &&
      !existing?.input.streamMetadata
    ) {
      if (existing) await discardJobApi(existing.id);
      return;
    }
    const job = await stageJob('reorder-streams', {
      source: media.file,
      streamOrder,
      defaultStreams: embedded
        .filter(({ flags }) => flags?.includes('default'))
        .map(({ index }) => index),
      ...(existing?.input.streamTitles
        ? { streamTitles: existing.input.streamTitles }
        : {}),
      ...(existing?.input.streamMetadata
        ? { streamMetadata: existing.input.streamMetadata }
        : {}),
      ...(needsPlacements ? { addedStreamPlacements: placements } : {}),
    });
    discardIfOrphaned(job, media.file.path);
  } catch (error) {
    log.error('Could not stage stream reorder:', error);
  } finally {
    pendingReorders.delete(media.file.path);
  }
}

/** Stages audio or subtitle tags in the same edited copy as other stream edits. */
async function editStreamMetadata(
  index: number,
  edit: Omit<StreamMetadataEdit, 'target'>
): Promise<void> {
  const media = store.get(loadedMediaAtom);
  const existing = store.get(stagedReorderAtom);
  const row = store
    .get(workspaceStreamItemsAtom)
    .find(({ stream }) => stream.index === index);
  const addition = store
    .get(stagedAdditionsAtom)
    .find(({ stream }) => stream.index === index);
  if (
    !media ||
    media.probe.status !== 'ready' ||
    store.get(isDemoVideoAtom) ||
    !row ||
    row.stream.type === 'attachment' ||
    row.staged === 'removed' ||
    (addition && !addition.editable) ||
    pendingReorders.has(media.file.path) ||
    (existing && !isEditableJob(existing))
  ) {
    throw new Error('This stream is unavailable for editing.');
  }

  const target = addition?.jobId ?? index;
  const metadata = new Map(
    existing?.input.streamMetadata?.map((entry) => [entry.target, entry])
  );
  const previous = metadata.get(target);
  metadata.set(target, {
    ...previous,
    ...edit,
    target,
    ...(edit.flagChanges
      ? { flagChanges: { ...previous?.flagChanges, ...edit.flagChanges } }
      : {}),
  });
  pendingReorders.add(media.file.path);
  try {
    const job = await stageJob('reorder-streams', {
      source: media.file,
      streamOrder:
        existing?.input.streamOrder ??
        media.streams.map((stream) => stream.index),
      defaultStreams:
        existing?.input.defaultStreams ??
        media.streams
          .filter(({ flags }) => flags?.includes('default'))
          .map(({ index: streamIndex }) => streamIndex),
      streamTitles: existing?.input.streamTitles,
      addedStreamPlacements: existing?.input.addedStreamPlacements,
      streamMetadata: [...metadata.values()],
    });
    discardIfOrphaned(job, media.file.path);
  } finally {
    pendingReorders.delete(media.file.path);
  }
}

/**
 * Stream indices with a remove-stream {@link stageJob} request in flight —
 * guards {@link stageRemoveStream} against a second rapid click racing the
 * first's IPC round trip: both would otherwise see the stream as not-yet-
 * staged (the mirror hasn't caught up) and fire a second `create`, which
 * main's dedup answers with the SAME job and no new event — leaving the row
 * stuck until a third click.
 */
const pendingRemovals = new Set<number>();

/** Stages the preferred order, missing titles and optional language purges. */
async function organizeStreams(start: boolean): Promise<void> {
  const media = store.get(loadedMediaAtom);
  const existing = store.get(stagedReorderAtom);
  const preferences = readSetting('preferredLanguageOrder');
  if (
    preferences.length === 0 ||
    !media ||
    media.probe.status !== 'ready' ||
    store.get(isDemoVideoAtom) ||
    pendingReorders.has(media.file.path) ||
    (existing && !isEditableJob(existing))
  )
    return;

  const { path } = media.file;
  const nameStreams = readSetting('organizeNameStreams');
  const original = new Map(
    media.streams.map((stream) => [stream.index, stream])
  );
  const additions = store.get(stagedAdditionsAtom);
  const addedByIndex = new Map(
    additions.map((entry) => [entry.stream.index, entry])
  );
  const current = store.get(workspaceStreamItemsAtom).map(({ stream }) => {
    const addition = addedByIndex.get(stream.index);
    return (
      original.get(stream.index) ??
      (addition?.editable ? addition.stream : { ...stream, readonly: true })
    );
  });
  const { ordered, titles, removals } = organizeStreamRows(
    current,
    preferences,
    {
      nameStreams,
      removeTitleMatches: readSetting('organizeRemoveTitleMatches'),
      purge: {
        audio: readSetting('organizeRemoveUnmatchedAudio'),
        subtitle: readSetting('organizeRemoveUnmatchedSubtitles'),
      },
    },
    store.get(stagedRemovalsAtom)
  );
  const removedAdditions = new Set(
    removals.flatMap(({ index }) => (addedByIndex.has(index) ? [index] : []))
  );
  const surviving = ordered.filter(({ index }) => !removedAdditions.has(index));
  const currentSurvivors = current.filter(
    ({ index }) => !removedAdditions.has(index)
  );
  const changedOrder = surviving.some(
    ({ index }, position) => index !== currentSurvivors[position]?.index
  );
  const embedded = surviving.filter(({ index }) => original.has(index));
  const placements = addedStreamPlacements(
    surviving,
    addedByIndex,
    new Map(titles)
  );
  const streamTitles = titles.filter(([index]) => original.has(index));
  const plannedRemovals = removals.filter(
    ({ index }) => original.has(index) && !pendingRemovals.has(index)
  );
  pendingReorders.add(path);
  for (const { index } of plannedRemovals) pendingRemovals.add(index);
  try {
    for (const index of removedAdditions) {
      if (store.get(loadedMediaAtom)?.file.path !== path) return;
      await discardJobApi(addedByIndex.get(index)!.jobId);
    }
    let job: Job | undefined;
    let existingJobId = existing?.id;
    const clearTitles =
      titles.length === 0 &&
      existing !== undefined &&
      (existing.input.streamTitles !== undefined ||
        existing.input.addedStreamPlacements?.some(
          ({ title }) => title !== undefined
        ));
    const pendingAdditionIds = additions
      .filter(
        ({ editable, stream }) =>
          editable && !removedAdditions.has(stream.index)
      )
      .map(({ jobId }) => jobId);
    const keepsOrderEdit =
      embedded.some(
        ({ index }, position) => index !== media.streams[position]?.index
      ) ||
      placements.some(
        ({ beforeIndex, jobId }, position) =>
          beforeIndex !== null || jobId !== pendingAdditionIds[position]
      );
    if (clearTitles && !keepsOrderEdit && !existing.input.streamMetadata) {
      await discardJobApi(existing.id);
      existingJobId = undefined;
    } else if (changedOrder || titles.length > 0 || clearTitles) {
      if (store.get(loadedMediaAtom)?.file.path !== path) return;
      job = await stageJob('reorder-streams', {
        source: media.file,
        streamOrder: embedded.map(({ index }) => index),
        defaultStreams: embedded
          .filter(({ flags }) => flags?.includes('default'))
          .map(({ index }) => index),
        ...(streamTitles.length > 0 ? { streamTitles } : {}),
        ...(existing?.input.streamMetadata
          ? { streamMetadata: existing.input.streamMetadata }
          : {}),
        ...(placements.length > 0 ? { addedStreamPlacements: placements } : {}),
      });
      discardIfOrphaned(job, path);
    }
    for (const stream of plannedRemovals) {
      if (store.get(loadedMediaAtom)?.file.path !== path) return;
      const removal = await stageJob('remove-stream', {
        source: media.file,
        stream,
      });
      discardIfOrphaned(removal, path);
      job ??= removal;
    }
    const jobId = job?.id ?? existingJobId ?? placements[0]?.jobId;
    if (start && jobId && store.get(loadedMediaAtom)?.file.path === path) {
      runOnly(jobId);
    }
  } catch (error) {
    log.error('Could not organize streams:', error);
  } finally {
    pendingReorders.delete(path);
    for (const { index } of plannedRemovals) pendingRemovals.delete(index);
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
  void recordPendingAction(() => toggleStreamRemoval(index)).catch(
    (error: unknown) =>
      log.error(`Could not change removal for stream #${index}:`, error)
  );
}

async function toggleStreamRemoval(index: number): Promise<void> {
  const removalJobId = store.get(stagedRemovalsAtom).get(index);
  if (removalJobId !== undefined) return discardJobApi(removalJobId);
  const addition = store
    .get(stagedAdditionsAtom)
    .find((entry) => entry.stream.index === index);
  if (addition) return discardJobApi(addition.jobId);
  if (pendingRemovals.has(index)) return;
  const media = store.get(loadedMediaAtom);
  const stream = media?.streams.find((entry) => entry.index === index);
  if (!media || !stream || stream.readonly) return;
  pendingRemovals.add(index);
  await stageJob('remove-stream', { source: media.file, stream })
    .then((job) => discardIfOrphaned(job, media.file.path))
    .catch((error: unknown) => {
      log.error(
        `Could not stage removing stream #${index} of ${media.file.path}:`,
        error
      );
    })
    .finally(() => pendingRemovals.delete(index));
}

/**
 * Picks an external subtitle or audio file and stages it on the workspace
 * that opened the picker. Canceling or replacing that workspace leaves no job.
 */
export async function stageAddStream(): Promise<void> {
  const media = store.get(loadedMediaAtom);
  if (pickingFile || !media || media.probe.status === 'failed') return;
  const generation = loadGeneration;
  pickingFile = true;
  try {
    const path = await showAddStreamDialog();
    if (path === undefined || generation !== loadGeneration) return;
    if (!addedStreamType(path)) {
      log.warn(`Unsupported stream file picked: ${path}`);
      return;
    }
    void recordPendingAction(() =>
      stageAddition({
        path,
        name: fileBaseName(path),
        container: fileExtension(path).toLowerCase(),
      })
    );
  } catch (error) {
    log.error('The add-stream dialog failed:', error);
  } finally {
    pickingFile = false;
  }
}

/**
 * The loaded media once its probe has settled — at once unless the probe
 * is still running, else when it answers. `undefined` when nothing is
 * loaded, or when the file is closed or replaced meanwhile (the
 * {@link loadGeneration} moved on — a different load's answer must never
 * be taken for this one's).
 *
 * @returns The loaded media with a `ready` or `failed` probe, or `undefined`.
 */
function settledMedia(): Promise<LoadedMedia | undefined> {
  const media = store.get(loadedMediaAtom);
  if (media?.probe.status !== 'loading') return Promise.resolve(media);
  const generation = loadGeneration;
  return new Promise((resolve) => {
    const unsubscribe = store.sub(loadedMediaAtom, () => {
      const current = store.get(loadedMediaAtom);
      if (
        generation === loadGeneration &&
        current?.probe.status === 'loading'
      ) {
        return;
      }
      unsubscribe();
      resolve(generation === loadGeneration ? current : undefined);
    });
  });
}

/**
 * Stages adding `file` to the loaded file as a new stream (pending
 * add-stream job) — shared by "+ Add" ({@link stageAddStream}) and drops
 * ({@link addDroppedStreams}). Waits for a running probe first (see
 * {@link settledMedia}): the edited copy places the added stream after the
 * source's own, so the job needs the PROBED source (its `streamCount`) — and
 * after a failed probe those are unknown, so nothing is staged. A no-op with
 * nothing loaded.
 *
 * @param file - The external file being added.
 */
async function stageAddition(
  file: FileDescriptor,
  sourceFps?: number
): Promise<boolean> {
  const generation = loadGeneration;
  const media = await settledMedia();
  if (!media || generation !== loadGeneration) return false;
  if (media.probe.status === 'failed') {
    log.warn(
      `Could not add ${file.name} to ${media.file.path}: its streams are unknown (the probe failed)`
    );
    return false;
  }
  try {
    const job = await stageJob('add-stream', { source: media.file, file });
    discardIfOrphaned(job, media.file.path);
    if (generation === loadGeneration && sourceFps !== undefined) {
      store.set(downloadedSubtitleRatesAtom, (rates) =>
        new Map(rates).set(job.id, sourceFps)
      );
    }
    if (
      store.get(loadedMediaAtom)?.file.path === media.file.path &&
      addedStreamType(file.name) === 'subtitle'
    ) {
      ensureStagedSubtitleRead(job.id);
    }
    return generation === loadGeneration;
  } catch (error) {
    log.error(
      `Could not stage adding ${file.name} to ${media.file.path}:`,
      error
    );
    return false;
  }
}

export function subtitleWorkspaceGeneration(): number {
  return loadGeneration;
}

let rememberedSubtitleLanguages:
  { generation: number; codes: string[] } | undefined;

export function getSubtitleSearchLanguages(
  generation: number
): string[] | undefined {
  return rememberedSubtitleLanguages?.generation === generation
    ? rememberedSubtitleLanguages.codes
    : undefined;
}

export function rememberSubtitleSearchLanguages(
  generation: number,
  codes: string[]
): void {
  if (generation === loadGeneration) {
    rememberedSubtitleLanguages = codes.length
      ? { generation, codes }
      : undefined;
  }
}

export async function stageDownloadedSubtitles(
  generation: number,
  files: readonly DownloadedSubtitle[]
): Promise<number> {
  return (
    (await recordPendingAction(() =>
      stageStreamAdditions(generation, files)
    )) ?? 0
  );
}

async function stageStreamAdditions(
  generation: number,
  files: readonly (FileDescriptor & { sourceFps?: number })[]
): Promise<number> {
  let staged = 0;
  for (const { sourceFps, ...file } of files) {
    if (generation !== loadGeneration) break;
    if (await stageAddition(file, sourceFps)) staged++;
  }
  return staged;
}

/**
 * Stages extracting a stream into its own file (pending extract-stream job).
 * A no-op for a stream the extract action can't write yet (see
 * {@link WorkspaceStreamItem.extractBlocked}) — the row's button is disabled
 * for it too; this is defense in depth.
 *
 * @param index - The stream's container index.
 * @param start - Whether to start the new extraction immediately.
 */
export function extractStream(index: number, start = false): void {
  void recordPendingAction(() => extractStreams([index], start));
}

/** Stages the whole selection before starting any of its jobs. */
async function extractStreams(
  indices: readonly number[],
  start: boolean
): Promise<void> {
  const media = store.get(loadedMediaAtom);
  if (!media) return;
  const jobs = await Promise.all(
    indices.map((index) => {
      const input = getExtraction(store.get, index);
      if (!input) return undefined;
      return stageJob('extract-stream', { source: media.file, ...input }).catch(
        (error: unknown) => {
          log.error(
            `Could not stage extracting stream #${index} of ${media.file.path}:`,
            error
          );
        }
      );
    })
  );
  if (!start) return;
  for (const job of jobs) {
    if (job) runOnly(job.id);
  }
}

/** Only embedded, writable streams supported by the extract action. */
function isExtractableStream(
  stream: StreamDescriptor | undefined
): stream is StreamDescriptor {
  return (
    !!stream &&
    !stream.readonly &&
    (stream.type !== 'subtitle' || isEditableSubtitle(stream))
  );
}

/** Resolves either a source stream or an independent generated subtitle export. */
function getExtraction(get: Getter, index: number) {
  const stream = get(embeddedStreamsAtom)?.find(
    (entry) => entry.index === index
  );
  if (isExtractableStream(stream)) return { stream };
  const added = get(stagedAdditionsAtom).find(
    (entry) => entry.stream.index === index
  );
  const staged = added && getStagedSubtitle(get, added.jobId);
  const result = staged?.result;
  return staged && result?.ok && result.cues.length > 0
    ? { stream: staged.stream, cues: result.cues }
    : undefined;
}

const canExtractSelectedStreamsAtom = atom((get) => {
  const indices = get(selectedStreamIndicesAtom);
  return (
    indices.length >= 2 && indices.every((index) => getExtraction(get, index))
  );
});

const subtitleLanguageNames = new Intl.DisplayNames('en', { type: 'language' });

/** Formats a track's language tag for the merged title. */
function subtitleLanguageName(language?: string): string {
  if (!language || language === 'und') {
    return 'Unknown language';
  }
  try {
    return subtitleLanguageNames.of(language) ?? language;
  } catch {
    return language;
  }
}

/** Whether the Streams selection includes a subtitle whose details are loading. */
const loadingMergeSelectionAtom = atom((get) => {
  const additions = get(stagedAdditionsAtom);
  const stagedReads = get(stagedSubtitleReadsAtom);
  const embeddedReads = get(loadedMediaAtom)?.subtitleReads;
  return get(selectedStreamsAtom).some(({ key, timelineSubtitle }) => {
    if (!timelineSubtitle) return false;
    if (typeof key === 'number') {
      return embeddedReads?.get(key)?.status === 'loading';
    }
    const addition = additions.find(({ jobId }) => jobId === key);
    return addition !== undefined && !addition.cues && !stagedReads.get(key);
  });
});

/** Returns the selected subtitle snapshots once every track has finished loading. */
const mergeSourcesAtom = atom((get) => {
  const indices = get(selectedStreamIndicesAtom);
  if (indices.length < 2 || get(loadingMergeSelectionAtom)) return undefined;
  const additions = get(stagedAdditionsAtom);
  const streams = new Map(
    get(workspaceStreamItemsAtom).map(({ stream }) => [stream.index, stream])
  );
  const reads = get(stagedSubtitleReadsAtom);
  const edits = get(cueEditsAtom);
  const sources: { cues: readonly SubtitleCue[]; languageName: string }[] = [];
  for (const index of indices) {
    const stream = streams.get(index);
    if (stream?.type !== 'subtitle') return undefined;
    const added = additions.find(({ stream }) => stream.index === index);
    if (added) {
      const result = reads.get(added.jobId);
      const base = edits.has(added.jobId) ? added.originalCues : added.cues;
      const cues = base ?? (result?.ok ? result.cues : undefined);
      if (!cues) return undefined;
      sources.push({
        cues: applyCueEdits(cues, edits.get(added.jobId)),
        languageName:
          (added.merged && stream.language === MERGED_SUBTITLE_LANGUAGE
            ? stream.title
            : undefined) ?? subtitleLanguageName(stream.language),
      });
    } else {
      if (!isEditableSubtitle(stream)) return undefined;
      const cues = get(embeddedSubtitleCuesAtom)?.get(index);
      if (!cues) return undefined;
      sources.push({
        cues: applyCueEdits(cues, edits.get(index)),
        languageName: subtitleLanguageName(stream.language),
      });
    }
  }
  return sources.some(({ cues }) => cues.length > 0) ? sources : undefined;
});

/** Snapshots the selected tracks into a staged SRT addition. */
async function mergeSelectedSubtitles(start: boolean): Promise<void> {
  const media = store.get(loadedMediaAtom);
  const sources = store.get(mergeSourcesAtom);
  if (!media || !sources) return;
  const cues = sources
    .flatMap((source) => source.cues)
    .sort((a, b) => a.start - b.start);
  const subtitleTitle = sources
    .map((source) => source.languageName)
    .join(' + ');
  const name = `${fileStem(media.file.name)}.merged.srt`;
  try {
    const job = await stageJob('add-stream', {
      source: media.file,
      file: {
        path: siblingFilePath(media.file.path, name),
        name,
        container: 'srt',
      },
      cues,
      subtitleTitle,
    });
    discardIfOrphaned(job, media.file.path);
    if (start && store.get(loadedMediaAtom)?.file.path === media.file.path)
      runOnly(job.id);
  } catch (error) {
    log.error(
      `Could not stage merged subtitles for ${media.file.path}:`,
      error
    );
  }
}

/** Stages one extraction per selected stream using the row action's rules. */
function extractSelectedStreams(start = false): void {
  if (!store.get(canExtractSelectedStreamsAtom)) return;
  const indices = store.get(selectedStreamIndicesAtom);
  void recordPendingAction(() => extractStreams(indices, start));
}

/**
 * Seeks to a position, clamped to the media's range — re-anchoring the
 * clock, so a running playback continues from the target.
 *
 * @param position - The target position.
 */
export function seek(position: Milliseconds): void {
  const clamped = Math.min(Math.max(0, position), mediaDuration());
  store.set(
    playbackClockAtom,
    store.get(playbackClockAtom).startedAt !== undefined
      ? { position: clamped, startedAt: performance.now() }
      : { position: clamped }
  );
  scheduleEndOfPlayback();
}

/**
 * Seeks relative to the LIVE position (clock-interpolated, not the coarse
 * atom — a jump during playback lands where the user sees the playhead).
 *
 * @param delta - The signed distance to move.
 */
export function seekBy(delta: Milliseconds): void {
  seek(livePosition() + delta);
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

/**
 * Steps one video frame back — pausing first: frame-stepping is a precision
 * gesture (the jump actions, by contrast, keep the playing state).
 */
export function previousFrame(): void {
  setPlaying(false);
  seekBy(-frameStepMs());
}

/** Steps one video frame forward, pausing first (see {@link previousFrame}). */
export function nextFrame(): void {
  setPlaying(false);
  seekBy(frameStepMs());
}

/**
 * Sets the volume, clamped to 0–100.
 *
 * @param volume - The volume percentage.
 */
export function setVolume(volume: number): void {
  store.set(volumeAtom, {
    volume: Math.min(Math.max(0, volume), 100),
    muted: false,
  });
}

/** Seeks to the end of the loaded media. */
export function seekToEnd(): void {
  seek(mediaDuration());
}

/** Adjusts preview volume the same way as moving the volume slider. */
export function adjustVolume(delta: number): void {
  setVolume(store.get(volumeAtom).volume + delta);
}

/** Toggles preview mute while retaining the slider value. */
export function toggleMute(): void {
  store.set(volumeAtom, (current) => ({ ...current, muted: !current.muted }));
}

/**
 * Selects the audio track to play — converting it first when the Preview
 * can't decode it ({@link ensureAudioProxy}) — and the waveform's source.
 *
 * @param index - The audio stream's container index.
 */
export function selectAudio(index: number): void {
  const staged = store
    .get(stagedAdditionsAtom)
    .find(({ stream }) => stream.index === index && stream.type === 'audio');
  store.set(selectedStagedAudioJobAtom, staged?.jobId);
  if (!staged) {
    store.set(selectedEmbeddedAudioIndexAtom, index);
  }
  ensureAudioProxy();
  ensureWaveform();
}

/**
 * Selects the subtitle track overlaid on the preview.
 *
 * @param index - The subtitle stream's displayed index; `undefined` = off.
 */
export function selectSubtitle(index: number | undefined): void {
  const staged = store
    .get(stagedAdditionsAtom)
    .find(({ stream }) => stream.index === index && stream.type === 'subtitle');
  store.set(requestedOverlaySubtitleKeyAtom, staged?.jobId ?? index);
  if (staged) ensureStagedSubtitleRead(staged.jobId, true);
}

/** Finds the next track in selector order, wrapping at either end. */
function adjacentTrackIndex(
  streams: readonly StreamDescriptor[],
  selected: number | undefined,
  direction: -1 | 1
): number | undefined {
  const current = streams.findIndex(({ index }) => index === selected);
  if (current === -1) return streams.at(direction === 1 ? 0 : -1)?.index;
  return streams[(current + direction + streams.length) % streams.length]
    ?.index;
}

export function cycleAudio(direction: -1 | 1): void {
  const selected = store.get(selectedAudioIndexAtom);
  const next = adjacentTrackIndex(
    store.get(workspaceAudioStreamsAtom),
    selected,
    direction
  );
  if (next !== undefined && next !== selected) selectAudio(next);
}

export function cycleSubtitle(direction: -1 | 1): void {
  const selected = store.get(overlaySubtitleIndexAtom);
  const options = [
    undefined,
    ...store.get(workspaceSubtitleStreamsAtom).map(({ index }) => index),
  ];
  const current = Math.max(0, options.indexOf(selected));
  const next = options[(current + direction + options.length) % options.length];
  if (next !== selected) selectSubtitle(next);
}

/** What {@link useLoadedMedia} returns. */
export type LoadedMediaState = {
  /** The loaded media; `undefined` shows Welcome under the Workspace entry. */
  media: LoadedMedia | undefined;
  /**
   * Shows the OS open-file dialog and opens the pick — confirming first
   * when the loaded file has unsaved changes (see {@link pickAndOpenMedia}).
   */
  pickAndOpenMedia: () => Promise<void>;
  /**
   * Opens a dropped `File`, resolving its OS path first (see
   * {@link openDroppedFile}); then as {@link openMedia}.
   */
  openDroppedFile: (file: File) => void;
  /**
   * Stages dropped subtitle or audio files as new streams of the loaded
   * file (see {@link addDroppedStreams}).
   */
  addDroppedStreams: (files: readonly File[]) => void;
  /** Opens the built-in demo file (dev-only, see {@link openDemoMedia}). */
  openDemoMedia: () => void;
  /**
   * URL backing the real `<video>` element; `undefined` only for the empty
   * state (see {@link videoUrlAtom}).
   */
  videoUrl: string | undefined;
  /**
   * Whether {@link videoUrl} is the demo fixture rather than a real dropped
   * file (see {@link isDemoVideoAtom}) — `WorkspacePreview` uses it to loop
   * the element and skip feeding its real timing back into the (fictional)
   * clock/duration.
   */
  isDemoVideo: boolean;
  /**
   * Closes the loaded file — confirming first when it has unsaved changes
   * (see {@link closeFile}).
   */
  closeFile: () => void;
};

/**
 * The loaded file and its lifecycle actions, used by the app shell and editor.
 *
 * @returns The current {@link LoadedMediaState}.
 */
export function useLoadedMedia(): LoadedMediaState {
  return {
    media: useAtomValue(loadedMediaAtom),
    pickAndOpenMedia,
    openDroppedFile,
    addDroppedStreams,
    openDemoMedia,
    videoUrl: useAtomValue(videoUrlAtom),
    isDemoVideo: useAtomValue(isDemoVideoAtom),
    closeFile,
  };
}

/** What {@link usePendingMediaRequest} returns — feeds the shell's `DiscardChangesDialog`. */
export type PendingMediaRequestState = {
  /** The request awaiting confirmation; `undefined` = no dialog to show. */
  request: MediaRequest | undefined;
  /** Whether the loaded file has staged stream changes (pending add/remove jobs). */
  hasStagedChanges: boolean;
  /** Whether the loaded file has unapplied cue edits, on any stream. */
  hasUnsavedEdits: boolean;
  /** Discards the changes and performs the request (see {@link confirmMediaRequest}). */
  confirm: () => void;
  /** Drops the request; nothing changes (see {@link cancelMediaRequest}). */
  cancel: () => void;
};

/**
 * The open/close request waiting for the user to confirm discarding the
 * loaded file's unsaved changes, plus what those changes are — for the ONE
 * confirmation dialog the app shell renders, whichever caller made the
 * request (drop, `Open media…`, close, a future shortcut).
 *
 * @returns The current {@link PendingMediaRequestState}.
 */
export function usePendingMediaRequest(): PendingMediaRequestState {
  return {
    request: useAtomValue(pendingMediaRequestAtom),
    hasStagedChanges: useAtomValue(hasStagedChangesAtom),
    hasUnsavedEdits: useAtomValue(hasAnyCueEditsAtom),
    confirm: confirmMediaRequest,
    cancel: cancelMediaRequest,
  };
}

/** What {@link useMediaOpenFailure} returns — feeds the shell's `OpenMediaErrorDialog`. */
export type MediaOpenFailureState = {
  /** The failure to show; `undefined` = no dialog. */
  failure: MediaOpenFailure | undefined;
  /** Dismisses it (see {@link dismissMediaOpenFailure}). */
  dismiss: () => void;
};

/**
 * The last failed attempt to open media, for the ONE "could not open"
 * dialog the app shell renders — whichever caller tried (a drop, a future
 * shortcut), whichever screen is active.
 *
 * @returns The current {@link MediaOpenFailureState}.
 */
export function useMediaOpenFailure(): MediaOpenFailureState {
  return {
    failure: useAtomValue(mediaOpenFailureAtom),
    dismiss: dismissMediaOpenFailure,
  };
}

/** Looks up the measured size, or the source file size for a staged input. */
async function getStreamSize(
  path: string,
  index: number,
  startScan: boolean,
  signal: AbortSignal,
  onProgress: (size: FileDescriptor['size']) => void
): Promise<FileDescriptor['size']> {
  if (store.get(loadedPathAtom) !== path) return undefined;
  const staged = store
    .get(stagedAdditionsAtom)
    .find(({ stream }) => stream.index === index);
  if (staged) return staged.cues ? undefined : staged.sourceSize;
  const generation = loadGeneration;
  const stopProgress = onApiEvent('media.streamSizeProgress', (progress) => {
    if (progress.path === path && generation === loadGeneration) {
      onProgress(progress.sizes[index]);
    }
  });
  signal.addEventListener('abort', stopProgress, { once: true });
  try {
    const size = await readMediaStreamSize(path, index, startScan);
    return generation === loadGeneration ? size : undefined;
  } finally {
    signal.removeEventListener('abort', stopProgress);
    if (!signal.aborted) stopProgress();
  }
}

/** What {@link useStreamsPanel} returns. */
export type StreamsPanelState = {
  /** The panel's rows: streams with their staged marks, additions last. */
  items: readonly WorkspaceStreamItem[];
  /**
   * Where the loaded file's probe stands — loading (spinner), ready, or
   * failed with the reason to show (see {@link MediaProbeState}). `ready`
   * with nothing loaded.
   */
  probe: MediaProbeState;
  /** Active type filter. */
  filter: StreamFilter;
  /** Sets the type filter. */
  setFilter: (filter: StreamFilter) => void;
  /** Selected stream indices, in selection order. */
  selectedIndices: readonly number[];
  /** Index of the second subtitle track displayed in the Timeline. */
  secondarySubtitleIndex?: number;
  /** Whether the entire selection can be extracted in bulk. */
  canExtractSelectedStreams: boolean;
  /** Stages one extraction job per selected stream. */
  extractSelectedStreams: (start?: boolean) => void;
  /** Whether all selected subtitles have mergeable cues. */
  canMergeSelectedSubtitles: boolean;
  /** Whether Merge is waiting for a selected subtitle to load. */
  loadingMergeSelection: boolean;
  /** Stages or starts a merged subtitle addition. */
  mergeSelectedSubtitles: (start: boolean) => Promise<void>;
  /** Selects a row (see {@link selectStream}). */
  selectStream: (index: number, additive?: boolean) => void;
  /** Stages adding an external file (see {@link stageAddStream}). */
  stageAddStream: () => void;
  /** Stages/un-stages a removal (see {@link stageRemoveStream}). */
  stageRemoveStream: (index: number) => void;
  reorderStreams?: (from: number, to: number, drag?: boolean) => Promise<void>;
  editStreamMetadata?: typeof editStreamMetadata;
  getStreamSize?: typeof getStreamSize;
  file?: FileDescriptor;
  organizeStreams?: (start: boolean) => Promise<void>;
  /** Stages an extraction (see {@link extractStream}). */
  extractStream: (index: number, start?: boolean) => void;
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
  const demo = useAtomValue(isDemoVideoAtom);
  const reorder = useAtomValue(stagedReorderAtom);
  const [filter, setFilter] = useAtom(streamFilterAtom);
  return {
    items: useAtomValue(workspaceStreamItemsAtom),
    file: useAtomValue(loadedMediaAtom)?.file,
    probe: useAtomValue(probeStateAtom),
    filter,
    setFilter,
    selectedIndices: useAtomValue(selectedStreamIndicesAtom),
    secondarySubtitleIndex: useAtomValue(secondarySubtitleAtom)?.index,
    canExtractSelectedStreams: useAtomValue(canExtractSelectedStreamsAtom),
    extractSelectedStreams,
    canMergeSelectedSubtitles: useAtomValue(mergeSourcesAtom) !== undefined,
    loadingMergeSelection: useAtomValue(loadingMergeSelectionAtom),
    mergeSelectedSubtitles: async (start) => {
      await recordPendingAction(() => mergeSelectedSubtitles(start));
    },
    selectStream,
    stageAddStream,
    stageRemoveStream,
    organizeStreams:
      demo || (reorder && !isEditableJob(reorder))
        ? undefined
        : async (start) => {
            await recordPendingAction(() => organizeStreams(start));
          },
    reorderStreams:
      demo || (reorder && !isEditableJob(reorder))
        ? undefined
        : async (from, to, drag) => {
            await recordPendingAction(() => reorderStreams(from, to), {
              group: drag ? 'stream-drag' : undefined,
            });
          },
    extractStream,
    getStreamSize: demo ? undefined : getStreamSize,
    editStreamMetadata:
      demo || (reorder && !isEditableJob(reorder))
        ? undefined
        : async (index, edit) => {
            await recordPendingAction(() => editStreamMetadata(index, edit));
          },
    hasStagedChanges: useAtomValue(hasStagedChangesAtom),
  };
}

/**
 * The active layout preset and its setter (the workspace toolbar's Layout
 * buttons) — the setter also remembers the choice as the last layout (see
 * {@link setLayoutPreset}).
 *
 * @returns A `[preset, setPreset]` pair.
 */
export function useLayoutPreset(): readonly [
  LayoutPresetName,
  (preset: LayoutPresetName) => void,
] {
  return [useAtomValue(layoutPresetAtom), setLayoutPreset] as const;
}

/** What {@link usePlayback} returns — matches `PanelVideo`'s props. */
export type PlaybackState = {
  /**
   * The playback clock anchor — changes only on play/pause/seek. Animating
   * UI interpolates it per animation frame (`usePlaybackPosition`); it also
   * carries the playing flag (`startedAt !== undefined`).
   */
  clock: PlaybackClock;
  /**
   * The duration playback runs on (0 with no file): the `<video>` element's
   * once reported, else ffprobe's — see {@link LoadedMedia.playbackDuration}.
   */
  duration: Milliseconds;
  /** Volume percentage, 0–100. */
  volume: number;
  muted: boolean;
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
  /** Steps one frame back, pausing playback first. */
  previousFrame: () => void;
  /** Steps one frame forward, pausing playback first. */
  nextFrame: () => void;
  /** Sets the volume (0–100). */
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  /** Selects the audio track — the waveform's source too (see {@link selectAudio}). */
  selectAudio: (index: number) => void;
  /**
   * Ensures the selected track's waveform is available (see {@link ensureWaveform}).
   */
  ensureWaveform: () => void;
  /** Selects the overlay subtitle track (`undefined` = off). */
  selectSubtitle: (index: number | undefined) => void;
  /**
   * Reports the real `<video>` element's duration once known (see
   * {@link reportVideoMetadata}) — `WorkspacePreview` skips it for the demo
   * file, which runs on its fictional duration on purpose.
   */
  reportVideoMetadata: (duration: Milliseconds) => void;
  /**
   * Corrects clock drift from the real `<video>` element's own position (see
   * {@link syncVideoPosition}).
   */
  syncVideoPosition: (position: Milliseconds) => void;
};

/**
 * The preview's playback state and transport actions. Position deliberately
 * travels as the {@link PlaybackClock} anchor, NOT a per-tick number — the
 * consuming tree stays quiet during playback and the animating leaves
 * interpolate the clock per frame. For the demo file, "playing" is the
 * coarse ticker in {@link setPlaying}; for a real file (see
 * {@link loadMediaPath}), `WorkspacePreview`'s `<video>` element re-anchors
 * the SAME clock from its own timing — this hook's surface doesn't change
 * either way.
 *
 * @returns The current {@link PlaybackState}.
 */
export function usePlayback(): PlaybackState {
  return {
    clock: useAtomValue(playbackClockAtom),
    duration: useAtomValue(playbackDurationAtom),
    ...useAtomValue(volumeAtom),
    selectedAudioIndex: useAtomValue(selectedAudioIndexAtom),
    selectedSubtitleIndex: useAtomValue(overlaySubtitleIndexAtom),
    togglePlay,
    seek,
    jumpBack,
    jumpForward,
    previousFrame,
    nextFrame,
    setVolume,
    toggleMute,
    selectAudio,
    ensureWaveform,
    selectSubtitle,
    reportVideoMetadata,
    syncVideoPosition,
  };
}

/** What {@link useAudioProxy} returns. */
export type AudioProxyView = {
  /** Whether the selected source is a staged external audio file. */
  external: boolean;
  /**
   * The SELECTED track's audio proxy, if it has (or is getting) one — see
   * {@link AudioProxyState}. `undefined` for a track the Preview plays
   * itself, and for one it can't while the conversion is turned off.
   */
  state: AudioProxyState | undefined;
  /** Media time converted so far, while the selected track's proxy converts. */
  convertedUpTo: Milliseconds | undefined;
  /**
   * Re-checks that the selected track gets its proxy (see
   * {@link ensureAudioProxy}) — the Preview calls it when the
   * `convertPreviewAudio` setting changes.
   */
  ensureAudioProxy: () => void;
};

/** The selected track's entry of {@link LoadedMedia.audioProxies}. */
const selectedAudioProxyAtom = atom((get) => {
  const key = get(selectedAudioKeyAtom);
  return key === undefined
    ? undefined
    : get(loadedMediaAtom)?.audioProxies.get(key);
});

/** The selected track's conversion progress (see {@link audioProxyProgressAtom}). */
const selectedAudioProxyProgressAtom = atom((get) => {
  const progress = get(audioProxyProgressAtom);
  return progress?.key === get(selectedAudioKeyAtom)
    ? progress?.outTime
    : undefined;
});

const stagedAudioSelectedAtom = atom(
  (get) => get(selectedStagedAudioAtom) !== undefined
);

/**
 * The selected audio track's audio proxy, for the Preview: whether it
 * plays through one (and its URL) or why it can't yet — kept apart from
 * {@link usePlayback}, since the progress ticks twice a second while a
 * proxy converts and only the Preview needs it.
 *
 * @returns The current {@link AudioProxyView}.
 */
export function useAudioProxy(): AudioProxyView {
  return {
    external: useAtomValue(stagedAudioSelectedAtom),
    state: useAtomValue(selectedAudioProxyAtom),
    convertedUpTo: useAtomValue(selectedAudioProxyProgressAtom),
    ensureAudioProxy,
  };
}

/** Reads the visible panel proportions and applies live or completed resizes. */
export function useWorkspaceLayout(): readonly [
  WorkspaceLayout,
  (layout: WorkspaceLayout, commit: boolean) => void,
] {
  return [useAtomValue(layoutAtom), resizeWorkspaceLayout];
}

function resizeWorkspaceLayout(layout: WorkspaceLayout, commit: boolean): void {
  store.set(layoutAtom, layout);
  if (commit && readSetting('defaultLayout') === 'last') {
    writeSetting('layout', layout);
  }
}
