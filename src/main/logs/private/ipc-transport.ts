import { LOG_HISTORY_LIMIT } from '@shared/logs';
import type { LogEntry } from '@shared/logs';

import type { LogTransport } from './logger';

/** Options for {@link createIpcTransport}. */
export type IpcTransportOptions = {
  /**
   * Delivers one entry to the window(s) — `emitApiEvent('logs.added', …)`,
   * injected by the adapter so this module stays `electron`-free.
   */
  send: (entry: LogEntry) => void;
  /** How many recent entries {@link IpcTransport.entries} keeps (defaults to `LOG_HISTORY_LIMIT`). */
  limit?: number;
};

/** The IPC transport (see {@link createIpcTransport}). */
export type IpcTransport = LogTransport & {
  /**
   * The most recent entries, oldest first — what `logs.list` answers, so a
   * window that subscribes late (it loads after main has logged, or
   * reloads) still sees them.
   *
   * @returns A copy of the kept entries.
   */
  entries(): LogEntry[];
};

/**
 * The IPC transport: hands EVERY entry to the window — its level is fixed at
 * `debug` and can't be changed, because the Logs screen filters by level
 * itself — and keeps the most recent ones for the window's hydration.
 *
 * @param options - {@link IpcTransportOptions}.
 * @returns The transport.
 */
export function createIpcTransport(options: IpcTransportOptions): IpcTransport {
  const limit = options.limit ?? LOG_HISTORY_LIMIT;
  const history: LogEntry[] = [];
  return {
    level: 'debug',
    write(entry) {
      history.push(entry);
      if (history.length > limit) {
        history.splice(0, history.length - limit);
      }
      options.send(entry);
    },
    entries() {
      return [...history];
    },
  };
}
