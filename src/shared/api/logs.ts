/**
 * Contract of the `logs` API namespace: the renderer's window onto the
 * APPLICATION log (roadmap 7) — main's logger (`src/main/logs`), whose IPC
 * transport pushes every entry to the window and keeps the most recent
 * ones for hydration. The renderer also LOGS through here: its entries are
 * recorded by main like main's own, so they reach the log file and the
 * Logs screen alike. Implementations live in `src/main/api/logs.ts`.
 */
import type { LogEntry, LogLevel } from '@shared/logs';

/** Methods of the `logs` namespace: the application log. */
export type LogsApiNamespace = {
  /**
   * The entries main still holds in memory — this launch's most recent
   * `LOG_HISTORY_LIMIT`, oldest first. The renderer's mirror hydrates from
   * this once, right after subscribing to `logs.added`.
   */
  list(): Promise<LogEntry[]>;
  /**
   * Records an entry on the renderer's behalf: main stamps it (index, time,
   * source `renderer`) and hands it to every transport like one of its own.
   * Rejects an unknown level or a non-string message (IPC arguments are
   * untrusted) and truncates one longer than `LOG_MESSAGE_MAX_LENGTH`.
   */
  write(level: LogLevel, message: string): Promise<void>;
  /** Opens the folder holding the log files in the OS file manager. */
  showFolder(): Promise<void>;
};

/**
 * The `logs` slice of the bridged-method allowlist, aggregated into
 * `API_METHOD_NAMES` in `./index`. The `satisfies` clause catches a
 * misspelled or non-existent method name.
 */
export const LOGS_METHOD_NAMES = [
  'list',
  'write',
  'showFolder',
] as const satisfies readonly (keyof LogsApiNamespace & string)[];

/**
 * The `logs` namespace's push events (main → renderer; see "Adding an API
 * event" in AGENTS.md). An entry is immutable once recorded, so pushing it
 * IS pushing its full snapshot; and since every entry carries its `index`,
 * the append is idempotent and order-tolerant — the renderer's mirror
 * orders and deduplicates by it.
 */
export type LogsApiEvents = {
  /** Main recorded an entry (its own, or one the renderer forwarded). */
  'logs.added': LogEntry;
};

/**
 * The `logs` slice of the bridged-event allowlist, aggregated into
 * `API_EVENT_NAMES` in `./index`.
 */
export const LOGS_EVENT_NAMES = [
  'logs.added',
] as const satisfies readonly (keyof LogsApiEvents)[];
