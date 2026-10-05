import type { Milliseconds } from '@shared/types';
import { isOneOf } from '@shared/utils/one-of';

/**
 * Application-log data types and helpers shared by every side of the app:
 * the entries main's logger (`src/main/logs`) records, its transports write
 * (the log file, the dev console, the IPC push to the window) and the
 * renderer's Logs screen shows. The application log records what the APP
 * does — a run started or failed, a setting was healed, a renderer error —
 * and is NOT a run's ffmpeg output, which stays on the run itself
 * (`Run.log`, the Jobs screen's collapsible log). Design: roadmap 7 in
 * AGENTS.md.
 */

/** The log levels, most severe first (see {@link LogLevel}). */
export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;

/**
 * How severe a log entry is: `error` (something failed), `warn` (something
 * is off but the app carried on — a healed setting, a probe that failed),
 * `info` (a notable step — a run finished, a file opened) or `debug`
 * (detail for diagnosing — the command a run spawns).
 */
export type LogLevel = (typeof LOG_LEVELS)[number];

/**
 * Whether an untrusted value names a log level.
 *
 * @param value - The candidate (an IPC argument).
 * @returns `true` when `value` is a {@link LogLevel}.
 */
export const isLogLevel = isOneOf(LOG_LEVELS);

/** The thresholds a transport accepts, quietest first (see {@link LogThreshold}). */
export const LOG_THRESHOLDS = ['off', ...LOG_LEVELS] as const;

/**
 * What a log transport lets through: a level — that level and every more
 * severe one pass (`warn` = warnings and errors) — or `off`, which disables
 * the transport.
 */
export type LogThreshold = (typeof LOG_THRESHOLDS)[number];

/**
 * Whether an untrusted value is a log threshold (a stored setting).
 *
 * @param value - The candidate.
 * @returns `true` when `value` is a {@link LogThreshold}.
 */
export const isLogThreshold = isOneOf(LOG_THRESHOLDS);

/**
 * Whether an entry of `level` passes a transport set to `threshold`.
 *
 * @param level - The entry's level.
 * @param threshold - The transport's threshold.
 * @returns `true` when `level` is at least as severe as `threshold` (never for `off`).
 * @example
 * ```ts
 * isLevelEnabled('error', 'warn'); // true
 * isLevelEnabled('debug', 'info'); // false
 * isLevelEnabled('error', 'off'); // false
 * ```
 */
export function isLevelEnabled(
  level: LogLevel,
  threshold: LogThreshold
): boolean {
  if (threshold === 'off') return false;
  return LOG_LEVELS.indexOf(level) <= LOG_LEVELS.indexOf(threshold);
}

/**
 * Which process produced an entry: main's own, or one the renderer
 * forwarded (`logs.write`) — both land in the same log.
 */
export type LogSource = 'main' | 'renderer';

/** One application-log entry, as main recorded it. Immutable once recorded. */
export type LogEntry = {
  /**
   * Position in this launch's log, assigned by main in recording order
   * (0, 1, 2, …) — what the renderer's mirror orders and deduplicates by.
   */
  index: number;
  /** When main recorded it, as epoch milliseconds. */
  time: Milliseconds;
  /** How severe it is. */
  level: LogLevel;
  /** Which process logged it. */
  source: LogSource;
  /** The text, formatted from the logged arguments (see {@link formatLogMessage}). */
  message: string;
};

/**
 * The logging surface both processes expose as `log` — one function per
 * level, called like `console`'s: any arguments, formatted into one message
 * (see {@link formatLogMessage}).
 *
 * @example
 * ```ts
 * log.error('Could not write the session file:', error);
 * log.debug(`Run ${runId} starting: ${command}`);
 * ```
 */
export type LogFunctions = Record<LogLevel, (...args: unknown[]) => void>;

/**
 * How many entries main keeps in memory for the Logs screen (and the
 * renderer's mirror at most holds) — the most recent ones of this launch.
 * The log FILE keeps everything its level lets through.
 */
export const LOG_HISTORY_LIMIT = 2000;

/**
 * The longest message main accepts from the renderer (`logs.write`); a
 * longer one is truncated — the IPC argument is untrusted.
 */
export const LOG_MESSAGE_MAX_LENGTH = 20_000;

/**
 * A JSON replacer that keeps a logged object readable: errors as their
 * name and message (`JSON.stringify` would print `{}`), bigints with their
 * `n`, and repeated references as `[Circular]` (a cycle would throw).
 */
function jsonReplacer(): (key: string, value: unknown) => unknown {
  const seen = new WeakSet<object>();
  return (_key, value) => {
    if (value instanceof Error) {
      return `${value.name}: ${value.message}`;
    }
    if (typeof value === 'bigint') {
      return `${value}n`;
    }
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);
    return value;
  };
}

/** Formats one logged argument (see {@link formatLogMessage}). */
function formatLogArgument(argument: unknown): string {
  if (typeof argument === 'string') {
    return argument;
  }
  if (argument instanceof Error) {
    // V8's stack already starts with "Name: message".
    const text = argument.stack ?? `${argument.name}: ${argument.message}`;
    return argument.cause === undefined
      ? text
      : `${text}\nCaused by: ${formatLogArgument(argument.cause)}`;
  }
  if (typeof argument === 'function') {
    return `[function ${argument.name || 'anonymous'}]`;
  }
  if (typeof argument === 'bigint') {
    return `${argument}n`;
  }
  if (typeof argument !== 'object' || argument === null) {
    return String(argument);
  }
  try {
    return JSON.stringify(argument, jsonReplacer()) ?? String(argument);
  } catch {
    return String(argument);
  }
}

/**
 * Formats the arguments of a `log.<level>(…)` call into the entry's one
 * message, the way `console` would print them: strings verbatim, errors
 * with their stack (and cause), anything else as JSON — joined by spaces.
 * Environment-agnostic, so both processes format the same way.
 *
 * @param args - The logged arguments.
 * @returns The message text.
 * @example
 * ```ts
 * formatLogMessage(['Run', 3, 'failed:', new Error('boom')]);
 * // 'Run 3 failed: Error: boom\n    at …'
 * ```
 */
export function formatLogMessage(args: readonly unknown[]): string {
  return args.map(formatLogArgument).join(' ');
}

/**
 * Merges entries into a log list — the renderer's mirror of main's log,
 * fed by the `logs.added` event and the `logs.list` hydration in either
 * order: entries are keyed by {@link LogEntry.index} (a known index is
 * replaced, never duplicated), the result is sorted by it, and only the
 * most recent `limit` are kept.
 *
 * @param current - The list so far, sorted by index.
 * @param incoming - The entries to merge in, in any order.
 * @param limit - How many entries to keep at most (the most recent).
 * @returns The merged list (a new array).
 * @example
 * ```ts
 * entries = mergeLogEntries(entries, [entry], LOG_HISTORY_LIMIT);
 * ```
 */
export function mergeLogEntries(
  current: readonly LogEntry[],
  incoming: readonly LogEntry[],
  limit: number
): readonly LogEntry[] {
  let previous = current.at(-1)?.index ?? -1;
  let inOrder = true;
  for (const entry of incoming) {
    if (entry.index <= previous) {
      inOrder = false;
      break;
    }
    previous = entry.index;
  }
  // The common case — the next entries, in order — skips the re-sort.
  const merged = inOrder
    ? [...current, ...incoming]
    : [
        ...new Map(
          [...current, ...incoming].map((entry) => [entry.index, entry])
        ).values(),
      ].sort((a, b) => a.index - b.index);
  return merged.length > limit ? merged.slice(-limit) : merged;
}

/** What the Logs screen shows (see {@link filterLogEntries}). */
export type LogFilter = {
  /** Text an entry's message must contain (case-insensitive); empty = any. */
  text: string;
  /** Whether each level is shown. */
  levels: Record<LogLevel, boolean>;
};

/**
 * Whether an entry's message contains the filter text (case-insensitive;
 * an empty or blank text matches everything).
 *
 * @param entry - The entry.
 * @param text - The raw filter text.
 * @returns `true` when the message matches.
 */
export function logEntryMatchesText(entry: LogEntry, text: string): boolean {
  const needle = text.trim().toLowerCase();
  return needle === '' || entry.message.toLowerCase().includes(needle);
}

/**
 * The entries a {@link LogFilter} lets through: a shown level, and a
 * message containing the text.
 *
 * @param entries - The entries.
 * @param filter - The filter.
 * @returns The matching entries, in their order.
 */
export function filterLogEntries(
  entries: readonly LogEntry[],
  filter: LogFilter
): readonly LogEntry[] {
  return entries.filter(
    (entry) =>
      filter.levels[entry.level] && logEntryMatchesText(entry, filter.text)
  );
}
