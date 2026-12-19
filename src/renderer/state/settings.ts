import { atom, getDefaultStore, useAtom } from 'jotai';
import type { WritableAtom } from 'jotai';
import { useEffect } from 'react';

import {
  clearMediaCache as clearMediaCacheRequest,
  getAllSettings,
  getCacheFolder,
  getMediaCacheUsage,
  setSetting,
  showCacheFolder,
  showCacheFolderDialog,
} from '@renderer/api';
import { SETTING_DEFAULTS } from '@shared/api';
import type { AppSettings, RendererSettingKey } from '@shared/api';

import { log } from './logs';

export function readMediaCacheUsage(): Promise<number> {
  return getMediaCacheUsage();
}

export function clearMediaCache(): Promise<number> {
  return clearMediaCacheRequest();
}

/** Resolves the configured cache path for the path copy action. */
export function resolveCacheFolder(): Promise<string> {
  return getCacheFolder();
}

export function openCacheFolder(): void {
  void showCacheFolder().catch((error: unknown) => {
    log.warn('Could not open the cache folder:', error);
  });
}

export async function chooseCacheFolder(
  setFolder: (folder: string) => void
): Promise<void> {
  try {
    const folder = await showCacheFolderDialog();
    if (folder !== undefined) setFolder(folder);
  } catch (error) {
    log.warn('Could not choose a cache folder:', error);
  }
}

/**
 * Settings state: a write-through cache of the main-owned settings store
 * (`electron-store`, `settings.json` in the user-data directory — contract
 * in `src/shared/api/settings.ts`, implementation in
 * `src/main/api/settings.ts`). {@link loadSettings} seeds the cache once,
 * BEFORE the app's first render (`main.tsx` awaits it), so the first paint —
 * the theme class included — already shows the stored values, with no
 * defaults-then-flip flash; every later write updates the cache
 * synchronously and persists in the background. Components only ever see
 * the cache: {@link useSetting} reads and writes like `useState`. The
 * MAIN-OWNED keys (binary paths and recent media paths) have no per-key
 * view here. The renderer reads binary status and checked history through
 * their own APIs. `RendererSettingKey` limits the accessors below.
 */

// The setting VALUE types are re-exported from their canonical home, the API
// contract, so screens keep importing them from the settings domain.
export type {
  AppSettings,
  DefaultLayout,
  ThemeName,
  TimelineLayout,
  WaveformChannelMode,
} from '@shared/api';

const store = getDefaultStore();

/**
 * The cache of every setting — the renderer side's single source of truth.
 * Starts at the defaults only as a placeholder until {@link loadSettings}
 * replaces it with what's on disk.
 */
const settingsAtom = atom<AppSettings>(SETTING_DEFAULTS);

/** The atom behind one setting key, with its exact value type. */
type SettingAtom<K extends RendererSettingKey> = WritableAtom<
  AppSettings[K],
  [AppSettings[K]],
  void
>;

/**
 * One setting's write-through view of {@link settingsAtom}: reads the key
 * (re-rendering its subscribers only when THAT value changes) and, on
 * write, updates the cache immediately, then persists through the API in
 * the background — a failed write (disk trouble) is logged, and the
 * in-memory value stands for the rest of the session.
 */
function settingAtom<K extends RendererSettingKey>(key: K): SettingAtom<K> {
  return atom(
    (get) => get(settingsAtom)[key],
    (get, set, value: AppSettings[K]) => {
      set(settingsAtom, { ...get(settingsAtom), [key]: value });
      void setSetting(key, value).catch((error: unknown) => {
        log.error(`Failed to persist the "${key}" setting:`, error);
      });
    }
  );
}

/**
 * The per-key setting atoms. Module-private: components go through
 * {@link useSetting}; non-React state code reads via {@link readSetting}
 * and writes via {@link writeSetting}.
 */
const settingAtoms = {
  theme: settingAtom('theme'),
  startupMode: settingAtom('startupMode'),
  afterSave: settingAtom('afterSave'),
  editedOutputFormat: settingAtom('editedOutputFormat'),
  recentFileLimit: settingAtom('recentFileLimit'),
  shortcuts: settingAtom('shortcuts'),
  shortJumpSpan: settingAtom('shortJumpSpan'),
  longJumpSpan: settingAtom('longJumpSpan'),
  convertPreviewAudio: settingAtom('convertPreviewAudio'),
  warnOverlappingCues: settingAtom('warnOverlappingCues'),
  timelineLayout: settingAtom('timelineLayout'),
  snapTimelineCues: settingAtom('snapTimelineCues'),
  linkTimelineCueEdges: settingAtom('linkTimelineCueEdges'),
  cueSnapThreshold: settingAtom('cueSnapThreshold'),
  cueLinkThreshold: settingAtom('cueLinkThreshold'),
  maxParallelJobs: settingAtom('maxParallelJobs'),
  defaultLayout: settingAtom('defaultLayout'),
  layout: settingAtom('layout'),
  waveformChannels: settingAtom('waveformChannels'),
  convertAddedSubtitlesToUtf8: settingAtom('convertAddedSubtitlesToUtf8'),
  normalizeWaveform: settingAtom('normalizeWaveform'),
  preferredLanguageOrder: settingAtom('preferredLanguageOrder'),
  streamSizeMode: settingAtom('streamSizeMode'),
  cacheFolder: settingAtom('cacheFolder'),
  cacheMaxSizeMb: settingAtom('cacheMaxSizeMb'),
  cacheMaxAgeDays: settingAtom('cacheMaxAgeDays'),
  cacheMaxFiles: settingAtom('cacheMaxFiles'),
  subtitleCacheMaxFiles: settingAtom('subtitleCacheMaxFiles'),
  organizeNameStreams: settingAtom('organizeNameStreams'),
  organizeRemoveUnmatchedAudio: settingAtom('organizeRemoveUnmatchedAudio'),
  organizeRemoveUnmatchedSubtitles: settingAtom(
    'organizeRemoveUnmatchedSubtitles'
  ),
  organizeRemoveTitleMatches: settingAtom('organizeRemoveTitleMatches'),
  fileLogLevel: settingAtom('fileLogLevel'),
  ffmpegUpdateSchedule: settingAtom('ffmpegUpdateSchedule'),
  takeUpdateSchedule: settingAtom('takeUpdateSchedule'),
} satisfies Record<RendererSettingKey, unknown>;

/**
 * Fetches every persisted setting from the main process into the cache.
 * Awaited by `main.tsx` before the first render — one IPC round trip, so
 * the stored theme and layout are in place for the first paint. A failure
 * (no preload bridge, unreadable store) rejects and thereby stops the app
 * from rendering at all: fail loudly, like the bridge's own guard.
 *
 * @returns Resolves once the cache holds the stored settings.
 */
export async function loadSettings(): Promise<void> {
  store.set(settingsAtom, await getAllSettings());
}

/**
 * Settings hook — the only way components read or change a setting. Returns
 * the current value and a setter, like `useState`; a set persists to disk
 * in the background (see {@link settingAtom}).
 *
 * @param key - The setting to access.
 * @returns A `[value, setValue]` pair for that setting.
 * @example
 * ```tsx
 * const [warnOverlaps, setWarnOverlaps] = useSetting('warnOverlappingCues');
 * ```
 */
export function useSetting<K extends RendererSettingKey>(
  key: K
): readonly [AppSettings[K], (value: AppSettings[K]) => void] {
  // The cast narrows the union of all setting atoms back to the one for K —
  // guaranteed by the record construction, but beyond TS's inference here.
  const [value, setValue] = useAtom(
    settingAtoms[key] as unknown as SettingAtom<K>
  );
  return [value, setValue] as const;
}

/**
 * Reads a setting's current value outside React — for state-layer code that
 * needs it at action time (jump spans, the default layout on file load, the
 * job runner's parallelism cap). Non-reactive by design: callers get the
 * value at the moment of the call.
 *
 * @param key - The setting to read.
 * @returns The setting's current value.
 */
export function readSetting<K extends RendererSettingKey>(
  key: K
): AppSettings[K] {
  return store.get(settingsAtom)[key];
}

/**
 * Writes a setting outside React — the counterpart of {@link readSetting}
 * for state-layer code that REMEMBERS something (the Workspace's last
 * layout). Same write-through as {@link useSetting}'s setter: cache first,
 * disk in the background.
 *
 * @param key - The setting to write.
 * @param value - Its new value.
 */
export function writeSetting<K extends RendererSettingKey>(
  key: K,
  value: AppSettings[K]
): void {
  store.set(settingAtoms[key] as unknown as SettingAtom<K>, value);
}

/**
 * Applies the theme setting to the DOM: toggles the `dark` class on the
 * document root, switching the design-token values in `main.css` (the same
 * mechanism Storybook's theme toolbar uses). `system` follows the OS through
 * `prefers-color-scheme` — Chromium tracks the OS theme live, so the class
 * updates the moment the OS switches. Call it once from the app shell; it
 * keeps the class in sync for the app's lifetime.
 */
export function useThemeClass(): void {
  const [theme] = useSetting('theme');
  useEffect(() => {
    const root = document.documentElement.classList;
    if (theme !== 'system') {
      root.toggle('dark', theme === 'dark');
      return;
    }
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => root.toggle('dark', query.matches);
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [theme]);
}
