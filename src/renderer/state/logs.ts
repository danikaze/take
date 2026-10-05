import { atom, getDefaultStore, useAtomValue, useSetAtom } from 'jotai';

import * as api from '@renderer/api';
import {
  filterLogEntries,
  formatLogMessage,
  LOG_HISTORY_LIMIT,
  logEntryMatchesText,
  mergeLogEntries,
} from '@shared/logs';
import type { LogEntry, LogFilter, LogFunctions, LogLevel } from '@shared/logs';

/**
 * Logs state: the renderer's side of the application log (roadmap 7).
 * Three parts:
 * - {@link log} — the RENDERER's logger, THE way renderer code logs (never
 *   `console.*`): each entry is forwarded to main (`logs.write`), which
 *   records it like its own, so it reaches the log file and the Logs screen.
 * - The MIRROR of main's log the Logs screen shows: main OWNS it, its IPC
 *   transport pushes every entry (`logs.added`), and {@link loadLogs}
 *   subscribes from boot — not only while the screen is mounted — then
 *   hydrates from `logs.list`; entries are merged by index, so the two
 *   arrival orders can't clobber each other.
 * - The Logs screen's filter (text + shown levels) — irreducible UI state,
 *   kept here so it survives switching screens (not restarts).
 */

const store = getDefaultStore();

/** Main's log as mirrored so far, oldest first, at most `LOG_HISTORY_LIMIT` entries. */
const logEntriesAtom = atom<readonly LogEntry[]>([]);

/** The filter every level shown and no text — the screen's initial state. */
const SHOW_EVERYTHING: LogFilter = {
  text: '',
  levels: { error: true, warn: true, info: true, debug: true },
};

/** The Logs screen's filter. */
const logFilterAtom = atom<LogFilter>(SHOW_EVERYTHING);

/** The entries the filter lets through. */
const filteredLogEntriesAtom = atom((get) =>
  filterLogEntries(get(logEntriesAtom), get(logFilterAtom))
);

/**
 * How many entries of each level match the filter TEXT — the counts next
 * to the level checkboxes, which therefore say what checking a level would
 * add.
 */
const logLevelCountsAtom = atom((get) => {
  const { text } = get(logFilterAtom);
  const counts: Record<LogLevel, number> = {
    error: 0,
    warn: 0,
    info: 0,
    debug: 0,
  };
  for (const entry of get(logEntriesAtom)) {
    if (!logEntryMatchesText(entry, text)) continue;
    counts[entry.level] += 1;
  }
  return counts;
});

/** Whether main has logged anything this launch (as far as the mirror knows). */
const hasLogEntriesAtom = atom((get) => get(logEntriesAtom).length > 0);

/** Merges entries into the mirror (see `mergeLogEntries`). */
function addEntries(entries: readonly LogEntry[]): void {
  store.set(
    logEntriesAtom,
    mergeLogEntries(store.get(logEntriesAtom), entries, LOG_HISTORY_LIMIT)
  );
}

/**
 * Starts mirroring main's log: subscribes to `logs.added` FIRST, then
 * hydrates from `logs.list()` — what main logged before this window
 * subscribed (its startup, or everything before a reload). Started from
 * `main.tsx` but not awaited: nothing in the first paint depends on it.
 *
 * @returns Resolves once the hydration is merged in.
 */
export async function loadLogs(): Promise<void> {
  api.onApiEvent('logs.added', (entry) => addEntries([entry]));
  addEntries(await api.listLogEntries());
}

/**
 * Forwards one entry to main. Async so that a missing bridge (no preload)
 * rejects like a failed call instead of throwing at the call site.
 */
async function sendToMain(level: LogLevel, message: string): Promise<void> {
  await api.writeLogEntry(level, message);
}

/** The level function for `level` (see {@link log}). */
function forward(level: LogLevel): (...args: unknown[]) => void {
  return (...args) => {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console -- the renderer's console transport: `npm run dev` echoes every entry to DevTools, live objects included
      console[level](...args);
    }
    const message = formatLogMessage(args);
    sendToMain(level, message).catch((error: unknown) => {
      // eslint-disable-next-line no-console -- the log itself is unreachable, so the console is the last resort
      console.error('Could not forward a log entry to main:', error, message);
    });
  };
}

/**
 * The renderer's logger — THE way renderer code logs (never `console.*`):
 * `log.error(…)`, `log.warn(…)`, `log.info(…)`, `log.debug(…)`, called like
 * `console`'s. Every entry is formatted here and forwarded to main, which
 * records it (source `renderer`) and hands it to its transports — the log
 * file, the dev terminal, and back to this window's Logs screen. Under
 * `npm run dev` it also echoes to DevTools. Only state code and screens
 * can reach it (`shared/` and `ui/` components are props-only).
 *
 * @example
 * ```ts
 * log.error(`Failed to persist the "${key}" setting:`, error);
 * ```
 */
export const log: LogFunctions = {
  error: forward('error'),
  warn: forward('warn'),
  info: forward('info'),
  debug: forward('debug'),
};

/**
 * Logs what nothing else catches in the window: uncaught errors and
 * unhandled promise rejections. Call once, at boot (`main.tsx`).
 */
export function logUncaughtErrors(): void {
  window.addEventListener('error', (event) => {
    log.error('Uncaught error:', event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    log.error('Unhandled promise rejection:', event.reason);
  });
}

/**
 * Opens the folder holding the log files in the OS file manager — the Logs
 * screen's "Show logs folder".
 */
export function showLogsFolder(): void {
  api.showLogsFolder().catch((error: unknown) => {
    log.error('Could not open the logs folder:', error);
  });
}

/** The logs actions, as one stable object for {@link useLogsActions}. */
const LOGS_ACTIONS = { showLogsFolder } as const;

/** What {@link useLogsActions} returns. */
export type LogsActions = typeof LOGS_ACTIONS;

/**
 * The entries the Logs screen shows: the mirror, through the filter.
 *
 * @returns The matching entries, oldest first.
 */
export function useFilteredLogEntries(): readonly LogEntry[] {
  return useAtomValue(filteredLogEntriesAtom);
}

/**
 * Per level, how many entries match the filter text (whatever the level
 * checkboxes say) — the counts next to the checkboxes.
 *
 * @returns The count per {@link LogLevel}.
 */
export function useLogLevelCounts(): Record<LogLevel, number> {
  return useAtomValue(logLevelCountsAtom);
}

/**
 * Whether main has logged anything this launch — the Logs screen tells "no
 * entries yet" apart from "no entries match".
 *
 * @returns `true` once the mirror holds an entry.
 */
export function useHasLogEntries(): boolean {
  return useAtomValue(hasLogEntriesAtom);
}

/** What {@link useLogFilter} returns. */
export type LogFilterControls = {
  /** The current filter. */
  filter: LogFilter;
  /** Replaces the filter text. */
  setText: (text: string) => void;
  /** Shows or hides one level. */
  setLevelShown: (level: LogLevel, shown: boolean) => void;
};

/**
 * The Logs screen's filter: its text and the shown levels, with setters.
 *
 * @returns The {@link LogFilterControls}.
 */
export function useLogFilter(): LogFilterControls {
  const filter = useAtomValue(logFilterAtom);
  const setFilter = useSetAtom(logFilterAtom);
  return {
    filter,
    setText: (text) => setFilter((current) => ({ ...current, text })),
    setLevelShown: (level, shown) =>
      setFilter((current) => ({
        ...current,
        levels: { ...current.levels, [level]: shown },
      })),
  };
}

/**
 * The logs actions for components ("Show logs folder"). A stable object —
 * safe to destructure in render.
 *
 * @returns The {@link LogsActions}.
 */
export function useLogsActions(): LogsActions {
  return LOGS_ACTIONS;
}
