/**
 * Contract of the `settings` API namespace: the persisted settings' shape,
 * defaults, and runtime validation, plus the namespace's method signatures
 * and allowlist slice. Implementations live in `src/main/api/settings.ts`,
 * over an `electron-store` file in the app's user-data directory
 * (`settings.json`) — main-OWNED, so the main process can read what it
 * needs itself (the configured binary paths, roadmap step 4;
 * `maxParallelJobs` for the queue runner with step 5) through its internal
 * `src/main/settings` module. The renderer caches the whole object in
 * jotai (`src/renderer/state/settings.ts`) and writes through here — except
 * the {@link MAIN_OWNED_SETTING_KEYS}, which only main writes.
 */
import { isLogThreshold } from '@shared/logs';
import type { LogThreshold } from '@shared/logs';
import {
  hasPreferredLanguageFlag,
  ISO_639_1_LANGUAGE_NAMES,
} from '@shared/media/stream-languages';
import type { Milliseconds, Seconds } from '@shared/types';
import { isOneOf } from '@shared/utils/one-of';

import { isFfmpegConfiguration } from './ffmpeg';
import type { FfmpegConfiguration } from './ffmpeg';
import type { FfmpegUpdateCheck } from './ffmpeg-install';
/** The selectable color themes (see {@link ThemeName}). */
import { isShortcutOverrides } from './shortcuts';
import type { ShortcutOverrides } from './shortcuts';

export const THEME_NAMES = ['light', 'dark', 'system'] as const;

/** The app's color theme: a fixed one, or `system` following the OS. */
export type ThemeName = (typeof THEME_NAMES)[number];

export const STARTUP_MODES = ['welcome', 'resume'] as const;
export type StartupMode = (typeof STARTUP_MODES)[number];

const AFTER_SAVE_MODES = ['revert', 'keep', 'open'] as const;
export type AfterSaveMode = (typeof AFTER_SAVE_MODES)[number];

export const EDITED_OUTPUT_FORMATS = ['source', 'mkv', 'mp4'] as const;
export type EditedOutputFormat = (typeof EDITED_OUTPUT_FORMATS)[number];

export const FFMPEG_UPDATE_SCHEDULES = [
  'never',
  'startup',
  'weekly',
  'monthly',
] as const;
export type FfmpegUpdateSchedule = (typeof FFMPEG_UPDATE_SCHEDULES)[number];

/** Warning modes for overlapping cues in the Subtitles table. */
export const OVERLAP_WARNINGS = ['never', 'same-language', 'always'] as const;
export type OverlapWarning = (typeof OVERLAP_WARNINGS)[number];

export const STREAM_NAMING_MODES = [
  'add-missing',
  'remove-canonical',
  'unchanged',
] as const;
export type StreamNamingMode = (typeof STREAM_NAMING_MODES)[number];

export const STREAM_SIZE_MODES = [
  'never',
  'on-click',
  'on-open',
  'always',
] as const;
export type StreamSizeMode = (typeof STREAM_SIZE_MODES)[number];

export const USER_DATA_FOLDER_LABEL = '<userData>';

export const STREAM_TITLE_MATCH_MAX_LENGTH = 256;

export function isStreamTitleMatch(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= STREAM_TITLE_MATCH_MAX_LENGTH &&
    value.trim().length > 0 &&
    !/[\n\r\u2028\u2029]/u.test(value) &&
    !value.includes('\0')
  );
}

/** The Timeline strip's height divisions (see {@link TimelineLayout}). */
export const TIMELINE_LAYOUTS = ['split', 'cues', 'overlay'] as const;

/**
 * How the Timeline strip divides its height: waveform/cues 50/50, a taller
 * cue lane over a compact waveform, or cue blocks overlaid on a full-height
 * waveform. Mirrors `TimelineLayout` in `components/shared/timeline` (the
 * component stays decoupled from the settings contract); structural typing
 * joins them at the workspace screen.
 */
export type TimelineLayout = (typeof TIMELINE_LAYOUTS)[number];

/** The Workspace's layout presets, in toolbar order (see {@link LayoutPresetName}). */
export const LAYOUT_PRESETS = ['all', 'subs', 'streams'] as const;

/**
 * The Workspace's panel arrangements — quick presets instead of free-form
 * docking: everything, video + subtitle editor, or video + streams. Display
 * labels live in `LAYOUT_PRESET_LABELS` (`@shared/constants`).
 */
export type LayoutPresetName = (typeof LAYOUT_PRESETS)[number];

export const LAYOUT_PANELS = [
  'preview',
  'streams',
  'subs',
  'timeline',
] as const;
export type LayoutPreset = (typeof LAYOUT_PANELS)[number];
export type LayoutSize = [width: number, height: number];
export type WorkspaceLayout = Partial<Record<LayoutPreset, LayoutSize>>;

/** Enabled panels and default proportions of each toolbar preset. */
export const WORKSPACE_LAYOUT_PRESETS: Record<
  LayoutPresetName,
  WorkspaceLayout
> = {
  all: {
    preview: [0.38, 0.75],
    streams: [0.24, 0.75],
    subs: [0.38, 0.75],
    timeline: [1, 0.25],
  },
  subs: { preview: [0.46, 0.75], subs: [0.54, 0.75], timeline: [1, 0.25] },
  streams: { preview: [0.58, 1], streams: [0.42, 1] },
};

/** Identifies the toolbar preset by its enabled panels. */
export function getLayoutPresetName(layout: WorkspaceLayout): LayoutPresetName {
  return layout.subs ? (layout.streams ? 'all' : 'subs') : 'streams';
}

/** The choices of the "Waveform" setting (see {@link WaveformChannelMode}). */
export const WAVEFORM_CHANNEL_MODES = ['stereo', 'mono'] as const;

/**
 * How the Timeline's waveform is displayed: `stereo` keeps left and right when
 * the track has them (drawn left up, right down), `mono` folds every track
 * into one envelope — easier to read when syncing subtitles.
 */
export type WaveformChannelMode = (typeof WAVEFORM_CHANNEL_MODES)[number];

/** The choices of the "Default layout" setting (see {@link DefaultLayout}). */
export const DEFAULT_LAYOUTS = ['last', ...LAYOUT_PRESETS] as const;

/**
 * Which layout preset the Workspace opens a file with: a fixed
 * {@link LayoutPresetName}, or `last` to restore whichever preset was showing
 * last (`layout` — remembered across restarts).
 */
export type DefaultLayout = (typeof DEFAULT_LAYOUTS)[number];

/**
 * Smallest accepted jump span. The Playback settings' inputs enforce the
 * same bound, so a value the UI commits is always one the store accepts.
 */
export const MIN_JUMP_SPAN: Seconds = 1;

/**
 * Everything the app persists per user: the preferences the Settings screen
 * edits, plus remembered UI state (`layout`) that no settings row shows.
 * The Settings screen only renders the preferences that exist here (the
 * wireframe's other rows are candidates that arrive together with their
 * feature — see AGENTS.md "Roadmap").
 */
export type AppSettings = {
  /** Color theme, applied as the `dark` class on the document root. */
  theme: ThemeName;
  /** Whether startup opens Welcome or resumes the file left open. */
  startupMode: StartupMode;
  /** Workspace behavior after writing an edited copy. */
  afterSave: AfterSaveMode;
  /** Container for edited media copies. */
  editedOutputFormat: EditedOutputFormat;
  /** Main-owned path of the file left open; empty when there is none. */
  resumeFilePath: string;
  /** Maximum number of recent media files to remember; zero disables history. */
  recentFileLimit: number;
  /** Main-owned history of opened media paths, newest first. */
  recentFilePaths: string[];
  /** Span of the transport's jump back/forward buttons (`←`/`→`). */
  shortcuts: ShortcutOverrides;
  shortJumpSpan: Seconds;
  /** Span of the long jump (`Shift+←`/`Shift+→`). */
  longJumpSpan: Seconds;
  /**
   * Convert an audio track the Preview can't decode (AC-3, DTS, … — see
   * `isPreviewPlayableAudio`) into a temporary audio proxy it can play.
   * Each conversion reads the whole file and takes CPU, so it can be turned
   * off: such tracks then play silent in the Preview. Main follows a change
   * at once — turning it off stops the conversions in flight.
   */
  convertPreviewAudio: boolean;
  /** Convert external text subtitle snapshots to UTF-8 without a BOM when staged. */
  convertAddedSubtitlesToUtf8: boolean;
  /** Which overlapping cues are tinted red in the cue table. */
  warnOverlappingCues: OverlapWarning;
  /** How the Timeline strip divides its height (see {@link TimelineLayout}). */
  timelineLayout: TimelineLayout;
  snapTimelineCues: boolean;
  linkTimelineCueEdges: boolean;
  cueSnapThreshold: Milliseconds;
  cueLinkThreshold: Milliseconds;
  /** How the Timeline's waveform is displayed (see {@link WaveformChannelMode}). */
  waveformChannels: WaveformChannelMode;
  /** Scale the Timeline waveform to the selected track's 99th-percentile peak. */
  normalizeWaveform: boolean;
  /** Preferred language codes in priority order for the Streams organizer. */
  preferredLanguageOrder: string[];
  /** When to measure and display stream sizes. */
  streamSizeMode: StreamSizeMode;
  cacheFolder: string;
  cacheMaxSizeMb: number;
  cacheMaxAgeDays: number;
  cacheMaxFiles: number;
  subtitleCacheMaxFiles: number;
  /** How Organize edits titles based on each track's language. */
  organizeNameStreams: StreamNamingMode;
  /** Stage unmatched audio streams for removal when organizing. */
  organizeRemoveUnmatchedAudio: boolean;
  /** Stage unmatched subtitle streams for removal when organizing. */
  organizeRemoveUnmatchedSubtitles: boolean;
  /** Remove tracks with titles containing any of these texts when organizing. */
  organizeRemoveTitleMatches: string[];
  /**
   * How many jobs may run at once; the rest queue (`1` = queue everything).
   * NO settings row today: the job manager's queue is serial (roadmap 5.1 B —
   * parallelism is a later improvement), and a row without a feature behind
   * it stays out. The key stays so the store needs no migration then.
   */
  maxParallelJobs: number;
  /** Which layout preset the Workspace opens a file with (see {@link DefaultLayout}). */
  defaultLayout: DefaultLayout;
  /** The enabled Workspace panels and their last remembered proportions. */
  layout: WorkspaceLayout;
  /**
   * What the log FILE records (Settings → Advanced): entries at this level
   * and more severe ones, or nothing (`off`) — main's file transport
   * follows a change at once. The Logs screen always shows every entry,
   * whatever this says (roadmap 7).
   */
  fileLogLevel: LogThreshold;
  /** Legacy executable paths read when migrating to ffmpegConfiguration. */
  ffmpegPath: string;
  ffprobePath: string;
  /** Main-owned source preference, installation paths, and last used system pair. */
  ffmpegConfiguration: FfmpegConfiguration | null;
  ffmpegUpdateSchedule: FfmpegUpdateSchedule;
  takeUpdateSchedule: FfmpegUpdateSchedule;
  takeUpdateCheckedAt: number | null;
  ffmpegUpdateCheck: FfmpegUpdateCheck | null;
};

/** A persisted setting's key. */
export type SettingKey = keyof AppSettings;

/** Default value of every setting — what a fresh install starts with. */
export const SETTING_DEFAULTS: AppSettings = {
  theme: 'system',
  startupMode: 'resume',
  afterSave: 'keep',
  editedOutputFormat: 'source',
  resumeFilePath: '',
  recentFileLimit: 10,
  recentFilePaths: [],
  shortcuts: {},
  shortJumpSpan: 5,
  longJumpSpan: 30,
  convertPreviewAudio: true,
  convertAddedSubtitlesToUtf8: true,
  warnOverlappingCues: 'same-language',
  timelineLayout: 'overlay',
  snapTimelineCues: true,
  linkTimelineCueEdges: false,
  cueSnapThreshold: 100,
  cueLinkThreshold: 1000,
  waveformChannels: 'stereo',
  normalizeWaveform: true,
  preferredLanguageOrder: [],
  streamSizeMode: 'on-click',
  cacheFolder: '',
  cacheMaxSizeMb: 1024,
  cacheMaxAgeDays: 30,
  cacheMaxFiles: 10,
  subtitleCacheMaxFiles: 100,
  organizeNameStreams: 'unchanged',
  organizeRemoveUnmatchedAudio: false,
  organizeRemoveUnmatchedSubtitles: false,
  organizeRemoveTitleMatches: [],
  maxParallelJobs: 2,
  defaultLayout: 'last',
  layout: WORKSPACE_LAYOUT_PRESETS.streams,
  fileLogLevel: 'warn',
  ffmpegPath: '',
  ffprobePath: '',
  ffmpegConfiguration: null,
  ffmpegUpdateSchedule: 'weekly',
  takeUpdateSchedule: 'startup',
  takeUpdateCheckedAt: null,
  ffmpegUpdateCheck: null,
};

/** Every setting key, in {@link SETTING_DEFAULTS} order. */
export const SETTING_KEYS = Object.keys(
  SETTING_DEFAULTS
) as readonly SettingKey[];

/**
 * The keys only main writes (see {@link MainOwnedSettingKey}).
 * `settings.set` rejects them.
 */
export const MAIN_OWNED_SETTING_KEYS = [
  'ffmpegPath',
  'ffprobePath',
  'ffmpegConfiguration',
  'ffmpegUpdateCheck',
  'takeUpdateCheckedAt',
  'recentFilePaths',
  'resumeFilePath',
] as const satisfies readonly SettingKey[];

/**
 * A setting key whose value main derives and stores itself.
 */
export type MainOwnedSettingKey = (typeof MAIN_OWNED_SETTING_KEYS)[number];

/**
 * A setting key the renderer may write through `settings.set` (and read
 * through its per-key `useSetting` views): every key except the
 * {@link MainOwnedSettingKey}s.
 */
export type RendererSettingKey = Exclude<SettingKey, MainOwnedSettingKey>;

/**
 * Whether a setting key is main-owned (see {@link MAIN_OWNED_SETTING_KEYS}).
 *
 * @param key - The candidate key.
 * @returns `true` when `key` is a {@link MainOwnedSettingKey}.
 */
export const isMainOwnedSettingKey = isOneOf(MAIN_OWNED_SETTING_KEYS);

/** Type guard for a finite number of at least `min`. */
const isNumberAtLeast =
  (min: number) =>
  (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value >= min;

/** Type guard for a positive (`>= 1`) integer. */
const isPositiveInteger = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1;

/** Type guard for a boolean. */
const isBoolean = (value: unknown): value is boolean =>
  typeof value === 'boolean';

/**
 * Type guard for a string — a stored binary path. Any string is storable
 * (`''` = unset); whether it is absolute, exists and IS the binary is the
 * probe's business, not the store's (roadmap 4.3).
 */
const isString = (value: unknown): value is string => typeof value === 'string';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isShare = (value: unknown): value is number =>
  typeof value === 'number' && value > 0 && value <= 1;

const sharesEqual = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

function isWorkspaceLayout(value: unknown): value is WorkspaceLayout {
  if (!isRecord(value)) return false;
  const layout: WorkspaceLayout = {};
  const isPanel = isOneOf(LAYOUT_PANELS);
  for (const [key, size] of Object.entries(value)) {
    if (!isPanel(key) || !Array.isArray(size) || size.length !== 2)
      return false;
    const [width, height] = size as unknown[];
    if (!isShare(width) || !isShare(height)) return false;
    layout[key] = [width, height];
  }
  const { preview, streams, subs, timeline } = layout;
  if (!preview || (!streams && !subs) || Boolean(subs) !== Boolean(timeline))
    return false;
  return (
    sharesEqual(preview[0] + (streams?.[0] ?? 0) + (subs?.[0] ?? 0), 1) &&
    sharesEqual(preview[1] + (timeline?.[1] ?? 0), 1) &&
    (!streams || sharesEqual(streams[1], preview[1])) &&
    (!subs || sharesEqual(subs[1], preview[1])) &&
    (!timeline || timeline[0] === 1)
  );
}

/** Converts the former preset name and its saved proportions into one layout. */
function migrateWorkspaceLayout(
  source: Record<string, unknown>
): WorkspaceLayout | undefined {
  const preset = source.lastLayout;
  if (!isOneOf(LAYOUT_PRESETS)(preset)) return undefined;
  const defaults = WORKSPACE_LAYOUT_PRESETS[preset];
  const sizes = isRecord(source.workspacePanelSizes)
    ? source.workspacePanelSizes[preset]
    : undefined;
  if (!isRecord(sizes)) return defaults;

  const layout: WorkspaceLayout = { ...defaults };
  const columns = LAYOUT_PANELS.filter(
    (panel) => panel !== 'timeline' && defaults[panel]
  );
  const widths: unknown[] = Array.isArray(sizes.columns)
    ? Array.from(sizes.columns)
    : [];
  const validWidths =
    widths.length === columns.length &&
    widths.every(isShare) &&
    sharesEqual(
      widths.reduce((sum, share) => sum + share, 0),
      1
    );
  const timeline =
    defaults.timeline && isShare(sizes.timeline) && sizes.timeline < 1
      ? sizes.timeline
      : defaults.timeline?.[1];
  columns.forEach((panel, index) => {
    layout[panel] = [
      validWidths ? widths[index]! : defaults[panel]![0],
      timeline === undefined ? 1 : 1 - timeline,
    ];
  });
  if (timeline !== undefined) layout.timeline = [1, timeline];
  return isWorkspaceLayout(layout) ? layout : defaults;
}

/**
 * One runtime type guard per setting: what a stored or IPC-received value
 * must satisfy to be accepted (see {@link isSettingValue}) — the types of
 * {@link AppSettings} plus the product bounds ({@link MIN_JUMP_SPAN}, a
 * whole number of parallel jobs).
 */
const SETTING_VALIDATORS: {
  readonly [K in SettingKey]: (value: unknown) => value is AppSettings[K];
} = {
  theme: isOneOf(THEME_NAMES),
  startupMode: isOneOf(STARTUP_MODES),
  afterSave: isOneOf(AFTER_SAVE_MODES),
  editedOutputFormat: isOneOf(EDITED_OUTPUT_FORMATS),
  resumeFilePath: isString,
  recentFileLimit: (value): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
  recentFilePaths: (value): value is string[] =>
    Array.isArray(value) &&
    Array.from(value).every(isString) &&
    new Set(value).size === value.length,
  shortcuts: isShortcutOverrides,
  shortJumpSpan: isNumberAtLeast(MIN_JUMP_SPAN),
  longJumpSpan: isNumberAtLeast(MIN_JUMP_SPAN),
  convertPreviewAudio: isBoolean,
  convertAddedSubtitlesToUtf8: isBoolean,
  warnOverlappingCues: isOneOf(OVERLAP_WARNINGS),
  timelineLayout: isOneOf(TIMELINE_LAYOUTS),
  snapTimelineCues: isBoolean,
  linkTimelineCueEdges: isBoolean,
  cueSnapThreshold: isPositiveInteger,
  cueLinkThreshold: isPositiveInteger,
  waveformChannels: isOneOf(WAVEFORM_CHANNEL_MODES),
  normalizeWaveform: isBoolean,
  preferredLanguageOrder: (value): value is string[] =>
    Array.isArray(value) &&
    Array.from(value).every(
      (code: unknown) =>
        typeof code === 'string' && hasPreferredLanguageFlag(code)
    ) &&
    new Set(value).size === value.length,
  streamSizeMode: isOneOf(STREAM_SIZE_MODES),
  cacheFolder: (value): value is string =>
    typeof value === 'string' && !value.includes('\0'),
  cacheMaxSizeMb: isNumberAtLeast(0),
  cacheMaxAgeDays: isNumberAtLeast(0),
  subtitleCacheMaxFiles: (value): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
  cacheMaxFiles: (value): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
  organizeNameStreams: isOneOf(STREAM_NAMING_MODES),
  organizeRemoveUnmatchedAudio: isBoolean,
  organizeRemoveUnmatchedSubtitles: isBoolean,
  organizeRemoveTitleMatches: (value): value is string[] =>
    Array.isArray(value) &&
    Array.from(value).every(isStreamTitleMatch) &&
    new Set(value).size === value.length,
  maxParallelJobs: isPositiveInteger,
  defaultLayout: isOneOf(DEFAULT_LAYOUTS),
  layout: isWorkspaceLayout,
  fileLogLevel: isLogThreshold,
  ffmpegPath: isString,
  ffprobePath: isString,
  ffmpegConfiguration: (value): value is AppSettings['ffmpegConfiguration'] =>
    value === null || isFfmpegConfiguration(value),
  ffmpegUpdateSchedule: isOneOf(FFMPEG_UPDATE_SCHEDULES),
  takeUpdateSchedule: isOneOf(FFMPEG_UPDATE_SCHEDULES),
  takeUpdateCheckedAt: (value): value is number | null =>
    value === null || isPositiveInteger(value),
  ffmpegUpdateCheck: (value): value is AppSettings['ffmpegUpdateCheck'] => {
    if (value === null) return true;
    if (typeof value !== 'object') return false;
    const check = value as Partial<FfmpegUpdateCheck>;
    return (
      isPositiveInteger(check.checkedAt) &&
      isString(check.latestVersion) &&
      check.latestVersion.length > 0
    );
  },
};

/**
 * Whether an untrusted value names a setting.
 *
 * @param key - The candidate key (an IPC argument, a stored object's key).
 * @returns `true` when `key` is a {@link SettingKey}.
 */
export function isSettingKey(key: unknown): key is SettingKey {
  return typeof key === 'string' && Object.hasOwn(SETTING_VALIDATORS, key);
}

/**
 * Whether an untrusted value is acceptable for a setting — the runtime
 * counterpart of {@link AppSettings}' types (see {@link SETTING_VALIDATORS}).
 * The main process checks every write against it; {@link sanitizeSettings}
 * checks every read.
 *
 * @param key - The setting the value is meant for.
 * @param value - The candidate value.
 * @returns `true` when `value` may be stored under `key`.
 */
export function isSettingValue<K extends SettingKey>(
  key: K,
  value: unknown
): value is AppSettings[K] {
  return SETTING_VALIDATORS[key](value);
}

/** Copies `value` into `target[key]` when it passes the setting's guard. */
function assignIfValid<K extends SettingKey>(
  target: AppSettings,
  key: K,
  value: unknown
): void {
  if (!isSettingValue(key, value)) return;
  target[key] = value;
}

/**
 * Coerces whatever was stored (or nothing at all) into a valid
 * {@link AppSettings}: every key present, each value passing its guard —
 * anything missing, mistyped, or out of bounds (a hand-edited
 * `settings.json`, a value from an older version) falls back to its
 * {@link SETTING_DEFAULTS} entry, and unknown keys are dropped.
 *
 * @param stored - The raw stored object — or anything else (`undefined`, junk).
 * @returns A complete, valid settings object (always a new object).
 */
export function sanitizeSettings(stored: unknown): AppSettings {
  const source: Record<string, unknown> =
    typeof stored === 'object' && stored !== null
      ? (stored as Record<string, unknown>)
      : {};
  const settings: AppSettings = { ...SETTING_DEFAULTS };
  for (const key of SETTING_KEYS) assignIfValid(settings, key, source[key]);
  const shortcuts = source.shortcuts;
  if (shortcuts && typeof shortcuts === 'object' && !Array.isArray(shortcuts)) {
    const current: Record<string, unknown> = { ...shortcuts };
    if (
      Object.hasOwn(current, 'nextCueMoveMode') ||
      Object.hasOwn(current, 'previousCueMoveMode')
    ) {
      delete current.nextCueMoveMode;
      delete current.previousCueMoveMode;
      assignIfValid(settings, 'shortcuts', current);
    }
  }
  settings.recentFilePaths = settings.recentFilePaths.slice(
    0,
    settings.recentFileLimit
  );
  if (source.organizeNameStreams === true)
    settings.organizeNameStreams = 'add-missing';
  const storedOrder = source.preferredLanguageOrder;
  if (
    Array.isArray(storedOrder) &&
    Array.from(storedOrder).every(
      (code: unknown): code is string =>
        typeof code === 'string' &&
        Object.hasOwn(ISO_639_1_LANGUAGE_NAMES, code)
    )
  ) {
    assignIfValid(
      settings,
      'preferredLanguageOrder',
      storedOrder.filter(hasPreferredLanguageFlag)
    );
  }
  if (source.layout === undefined) {
    settings.layout = migrateWorkspaceLayout(source) ?? settings.layout;
  }
  const legacyOverlap = source.warnOverlappingCues;
  if (typeof legacyOverlap === 'boolean') {
    settings.warnOverlappingCues = legacyOverlap ? 'always' : 'never';
  }
  return settings;
}

/** Methods of the `settings` namespace: the persisted settings store. */
export type SettingsApiNamespace = {
  /** Opens the resolved cache folder in the system file manager. */
  showCacheFolder(): Promise<void>;
  /** Returns the actual absolute cache directory for copying to the clipboard. */
  getCacheFolder(): Promise<string>;
  /**
   * Every setting, sanitized (see {@link sanitizeSettings}) — the renderer's
   * cache seeds from this once, before its first render.
   */
  getAll(): Promise<AppSettings>;
  /**
   * Persists one setting. Rejects an unknown key, a main-owned key
   * ({@link MAIN_OWNED_SETTING_KEYS} — the binary paths change only through
   * `ffmpeg.setPaths`, which probes them first) or an invalid value (see
   * {@link isSettingValue}) — IPC arguments are untrusted.
   */
  set<K extends RendererSettingKey>(
    key: K,
    value: AppSettings[K]
  ): Promise<void>;
};

/**
 * The `settings` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const SETTINGS_METHOD_NAMES = [
  'showCacheFolder',
  'getCacheFolder',
  'getAll',
  'set',
] as const satisfies readonly (keyof SettingsApiNamespace & string)[];
