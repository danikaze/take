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
import type { Seconds } from '@shared/types';
import { isOneOf } from '@shared/utils/one-of';

/** The selectable color themes (see {@link ThemeName}). */
export const THEME_NAMES = ['light', 'dark', 'system'] as const;

/** The app's color theme: a fixed one, or `system` following the OS. */
export type ThemeName = (typeof THEME_NAMES)[number];

/** Warning modes for overlapping cues in the Subtitles table. */
export const OVERLAP_WARNINGS = ['never', 'same-language', 'always'] as const;
export type OverlapWarning = (typeof OVERLAP_WARNINGS)[number];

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

/** The Workspace's layout presets, in toolbar order (see {@link LayoutPreset}). */
export const LAYOUT_PRESETS = ['all', 'subs', 'streams'] as const;

/**
 * The Workspace's panel arrangements — quick presets instead of free-form
 * docking: everything, video + subtitle editor, or video + streams. Display
 * labels live in `LAYOUT_PRESET_LABELS` (`@shared/constants`).
 */
export type LayoutPreset = (typeof LAYOUT_PRESETS)[number];

/** The choices of the "Waveform" setting (see {@link WaveformChannelMode}). */
export const WAVEFORM_CHANNEL_MODES = ['stereo', 'mono'] as const;

/**
 * How the timeline's waveform is read: `stereo` keeps left and right when
 * the track has them (drawn left up, right down), `mono` folds every track
 * into one envelope — easier to read when syncing subtitles.
 */
export type WaveformChannelMode = (typeof WAVEFORM_CHANNEL_MODES)[number];

/** The choices of the "Default layout" setting (see {@link DefaultLayout}). */
export const DEFAULT_LAYOUTS = ['last', ...LAYOUT_PRESETS] as const;

/**
 * Which layout preset the Workspace opens a file with: a fixed
 * {@link LayoutPreset}, or `last` to restore whichever preset was showing
 * last (`lastLayout` — remembered across restarts).
 */
export type DefaultLayout = (typeof DEFAULT_LAYOUTS)[number];

/**
 * Smallest accepted jump span. The Playback settings' inputs enforce the
 * same bound, so a value the UI commits is always one the store accepts.
 */
export const MIN_JUMP_SPAN: Seconds = 1;

/**
 * Everything the app persists per user: the preferences the Settings screen
 * edits, plus remembered UI state (`lastLayout`) that no settings row shows.
 * The Settings screen only renders the preferences that exist here (the
 * wireframe's other rows are candidates that arrive together with their
 * feature — see AGENTS.md "Roadmap").
 */
export type AppSettings = {
  /** Color theme, applied as the `dark` class on the document root. */
  theme: ThemeName;
  /** Span of the transport's jump back/forward buttons (`←`/`→`). */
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
  /** Which overlapping cues are tinted red in the cue table. */
  warnOverlappingCues: OverlapWarning;
  /** How the Timeline strip divides its height (see {@link TimelineLayout}). */
  timelineLayout: TimelineLayout;
  /** How the timeline's waveform is read (see {@link WaveformChannelMode}). */
  waveformChannels: WaveformChannelMode;
  /**
   * How many jobs may run at once; the rest queue (`1` = queue everything).
   * NO settings row today: the job manager's queue is serial (roadmap 5.1 B —
   * parallelism is a later improvement), and a row without a feature behind
   * it stays out. The key stays so the store needs no migration then.
   */
  maxParallelJobs: number;
  /** Which layout preset the Workspace opens a file with (see {@link DefaultLayout}). */
  defaultLayout: DefaultLayout;
  /**
   * The layout preset that was showing last — remembered UI state, not a
   * preference: written whenever the Workspace's layout changes (a toolbar
   * button, or the select-a-subtitle auto-switch), read back when
   * `defaultLayout` is `last`.
   */
  lastLayout: LayoutPreset;
  /**
   * What the log FILE records (Settings → Advanced): entries at this level
   * and more severe ones, or nothing (`off`) — main's file transport
   * follows a change at once. The Logs screen always shows every entry,
   * whatever this says (roadmap 7).
   */
  fileLogLevel: LogThreshold;
  /**
   * Absolute path of the `ffmpeg` binary main spawns; `''` = unset, so the
   * first system install detection finds is used (roadmap 4.1/4.3). MAIN-
   * OWNED (see {@link MAIN_OWNED_SETTING_KEYS}): written only by
   * `ffmpeg.setPaths` after a successful probe — never through
   * `settings.set` — and read by main directly. The renderer's view of the
   * resolved binaries is `ffmpeg.getStatus()`, not this value.
   */
  ffmpegPath: string;
  /** Absolute path of the `ffprobe` binary; same rules as {@link AppSettings.ffmpegPath}. */
  ffprobePath: string;
};

/** A persisted setting's key. */
export type SettingKey = keyof AppSettings;

/** Default value of every setting — what a fresh install starts with. */
export const SETTING_DEFAULTS: AppSettings = {
  theme: 'light',
  shortJumpSpan: 5,
  longJumpSpan: 30,
  convertPreviewAudio: true,
  warnOverlappingCues: 'same-language',
  timelineLayout: 'split',
  waveformChannels: 'stereo',
  maxParallelJobs: 2,
  defaultLayout: 'streams',
  lastLayout: 'streams',
  fileLogLevel: 'warn',
  ffmpegPath: '',
  ffprobePath: '',
};

/** Every setting key, in {@link SETTING_DEFAULTS} order. */
export const SETTING_KEYS = Object.keys(
  SETTING_DEFAULTS
) as readonly SettingKey[];

/**
 * The keys only MAIN writes (see {@link MainOwnedSettingKey}): the binary
 * paths, which must never reach the store unprobed. `settings.set` rejects
 * them; the renderer's per-key setting views don't exist for them.
 */
export const MAIN_OWNED_SETTING_KEYS = [
  'ffmpegPath',
  'ffprobePath',
] as const satisfies readonly SettingKey[];

/**
 * A setting key whose value main derives and stores itself — through the
 * `ffmpeg` namespace's probe-validated `setPaths`, later the managed
 * download — rather than the renderer choosing it.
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
  shortJumpSpan: isNumberAtLeast(MIN_JUMP_SPAN),
  longJumpSpan: isNumberAtLeast(MIN_JUMP_SPAN),
  convertPreviewAudio: isBoolean,
  warnOverlappingCues: isOneOf(OVERLAP_WARNINGS),
  timelineLayout: isOneOf(TIMELINE_LAYOUTS),
  waveformChannels: isOneOf(WAVEFORM_CHANNEL_MODES),
  maxParallelJobs: isPositiveInteger,
  defaultLayout: isOneOf(DEFAULT_LAYOUTS),
  lastLayout: isOneOf(LAYOUT_PRESETS),
  fileLogLevel: isLogThreshold,
  ffmpegPath: isString,
  ffprobePath: isString,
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
  const legacyOverlap = source.warnOverlappingCues;
  if (typeof legacyOverlap === 'boolean') {
    settings.warnOverlappingCues = legacyOverlap ? 'always' : 'never';
  }
  return settings;
}

/** Methods of the `settings` namespace: the persisted settings store. */
export type SettingsApiNamespace = {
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
  'getAll',
  'set',
] as const satisfies readonly (keyof SettingsApiNamespace & string)[];
