import { getDefaultStore, useAtom } from 'jotai';
import type { WritableAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { useEffect } from 'react';

import type { Seconds } from '@shared/types';

/** The app's color theme: a fixed one, or `system` following the OS. */
export type ThemeName = 'light' | 'dark' | 'system';

/**
 * How the Timeline strip divides its height: waveform/cues 50/50, a taller
 * cue lane over a compact waveform, or cue blocks overlaid on a full-height
 * waveform. Mirrors `TimelineLayout` in `components/shared/timeline` (state
 * may not import components — see "State management" in AGENTS.md);
 * structural typing joins them at the workspace screen.
 */
export type TimelineLayout = 'split' | 'cues' | 'overlay';

/**
 * Every implemented setting and its value type. The Settings screen only
 * renders what exists here (the wireframe's other rows are candidates that
 * arrive together with their feature — see AGENTS.md "Roadmap").
 */
export type AppSettings = {
  /** Color theme, applied as the `dark` class on the document root. */
  theme: ThemeName;
  /** Span of the transport's jump back/forward buttons (`←`/`→`). */
  shortJumpSpan: Seconds;
  /** Span of the long jump (`Shift+←`/`Shift+→`). */
  longJumpSpan: Seconds;
  /** Tint overlapping cues red in the cue table (and later the timeline). */
  warnOverlappingCues: boolean;
  /** How the Timeline strip divides its height (see {@link TimelineLayout}). */
  timelineLayout: TimelineLayout;
  /** How many jobs may run at once; the rest queue (`1` = queue everything). */
  maxParallelJobs: number;
};

/** Default value of every setting — what a fresh install starts with. */
export const SETTING_DEFAULTS: AppSettings = {
  theme: 'light',
  shortJumpSpan: 5,
  longJumpSpan: 30,
  warnOverlappingCues: true,
  timelineLayout: 'split',
  maxParallelJobs: 2,
};

/**
 * One persisted setting atom: stored in `localStorage` under a stable
 * `settings.<key>` key and read synchronously at init (`getOnInit`) so the
 * first render — and the theme class — already reflect the stored value.
 */
function settingAtom<K extends keyof AppSettings>(key: K) {
  return atomWithStorage<AppSettings[K]>(
    `settings.${key}`,
    SETTING_DEFAULTS[key],
    undefined,
    { getOnInit: true }
  );
}

/**
 * The per-key setting atoms. Module-private: components go through
 * {@link useSetting}; non-React state code reads via {@link readSetting}.
 */
const settingAtoms = {
  theme: settingAtom('theme'),
  shortJumpSpan: settingAtom('shortJumpSpan'),
  longJumpSpan: settingAtom('longJumpSpan'),
  warnOverlappingCues: settingAtom('warnOverlappingCues'),
  timelineLayout: settingAtom('timelineLayout'),
  maxParallelJobs: settingAtom('maxParallelJobs'),
} satisfies Record<keyof AppSettings, unknown>;

/** The atom behind one setting key, with its exact value type. */
type SettingAtom<K extends keyof AppSettings> = WritableAtom<
  AppSettings[K],
  [AppSettings[K]],
  void
>;

/**
 * Settings hook — the only way components read or change a setting. Returns
 * the current value and a setter, like `useState`; the value persists in
 * `localStorage` across restarts.
 *
 * @param key - The setting to access.
 * @returns A `[value, setValue]` pair for that setting.
 * @example
 * ```tsx
 * const [warnOverlaps, setWarnOverlaps] = useSetting('warnOverlappingCues');
 * ```
 */
export function useSetting<K extends keyof AppSettings>(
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
 * needs it at action time (jump spans, the job runner's parallelism cap).
 * Non-reactive by design: callers get the value at the moment of the call.
 *
 * @param key - The setting to read.
 * @returns The setting's current value.
 */
export function readSetting<K extends keyof AppSettings>(
  key: K
): AppSettings[K] {
  return getDefaultStore().get(settingAtoms[key] as unknown as SettingAtom<K>);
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
