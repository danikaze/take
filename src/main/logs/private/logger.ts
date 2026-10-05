import { formatLogMessage, isLevelEnabled } from '@shared/logs';
import type {
  LogEntry,
  LogFunctions,
  LogLevel,
  LogSource,
  LogThreshold,
} from '@shared/logs';
import type { Milliseconds } from '@shared/types';
import type { Unsubscribe } from '@shared/utils/emitter';

/**
 * One destination of the log (the file, the dev console, the IPC push to the
 * window — see the `create…Transport` factories). The logger asks each
 * transport's `level` on EVERY entry, so a transport changes its threshold
 * live by changing what `level` returns.
 */
export type LogTransport = {
  /** The most verbose level this transport takes, or `off` (it takes nothing). */
  readonly level: LogThreshold;
  /**
   * Writes one entry its `level` let through. Must not throw: a transport
   * handles its own failures (the logger swallows a throw, so one broken
   * transport can never silence the others — or recurse into itself).
   */
  write(entry: LogEntry): void;
};

/** A {@link LogTransport} whose threshold can be changed (a setting, a dev toggle). */
export type ConfigurableLogTransport = LogTransport & {
  /**
   * Changes the threshold; applies from the next entry on.
   *
   * @param level - The new threshold (`off` disables the transport).
   */
  setLevel(level: LogThreshold): void;
};

/**
 * The application logger: one function per level (see {@link LogFunctions})
 * plus the plumbing — {@link Logger.record} for entries produced in another
 * process, and the transports. With no transport attached, entries go
 * nowhere (what the unit tests of the modules that log rely on).
 */
export type Logger = LogFunctions & {
  /**
   * Records an already-formatted entry — the renderer's forwarded log
   * (`logs.write`). Main's own code calls the level functions instead.
   *
   * @param level - The entry's level.
   * @param message - The formatted message.
   * @param source - Which process logged it.
   * @returns The recorded entry.
   */
  record(level: LogLevel, message: string, source: LogSource): LogEntry;
  /**
   * Attaches a transport: every entry recorded from now on that passes its
   * `level` reaches its `write`.
   *
   * @param transport - The transport to attach.
   * @returns A function that detaches it.
   */
  addTransport(transport: LogTransport): Unsubscribe;
};

/** Options for {@link createLogger}. */
export type LoggerOptions = {
  /** The clock entries are stamped with (defaults to `Date.now`); injectable for tests. */
  now?: () => Milliseconds;
};

/**
 * Creates a logger. The app has ONE (`log`, `src/main/logs`); tests create
 * their own.
 *
 * @param options - {@link LoggerOptions}.
 * @returns A new, transport-less {@link Logger}.
 * @example
 * ```ts
 * const logger = createLogger();
 * logger.addTransport(createConsoleTransport('debug'));
 * logger.warn('Setting reset to its default:', key);
 * ```
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const now = options.now ?? Date.now;
  const transports = new Set<LogTransport>();
  let nextIndex = 0;

  /** Stamps an entry and hands it to every transport whose threshold it passes. */
  function record(
    level: LogLevel,
    message: string,
    source: LogSource
  ): LogEntry {
    const entry: LogEntry = {
      index: nextIndex++,
      time: now(),
      level,
      source,
      message,
    };
    // Copy: a transport may detach itself (or another) while writing.
    for (const transport of [...transports]) {
      if (!isLevelEnabled(level, transport.level)) continue;
      try {
        transport.write(entry);
      } catch {
        // A transport must handle its own failures (see LogTransport.write);
        // reporting this one through the log could recurse into it.
      }
    }
    return entry;
  }

  /** The level function for `level`: formats the arguments, records from main. */
  const at =
    (level: LogLevel) =>
    (...args: unknown[]): void => {
      record(level, formatLogMessage(args), 'main');
    };

  return {
    error: at('error'),
    warn: at('warn'),
    info: at('info'),
    debug: at('debug'),
    record,
    addTransport(transport) {
      transports.add(transport);
      return () => {
        transports.delete(transport);
      };
    },
  };
}
