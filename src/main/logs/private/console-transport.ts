import type { LogEntry, LogLevel, LogThreshold } from '@shared/logs';
import { formatLogTime } from '@shared/utils/format';

import type { ConfigurableLogTransport } from './logger';

/** The `console` method each level prints through (stderr for errors and warnings). */
const CONSOLE_METHODS: Record<LogLevel, (line: string) => void> = {
  error: (line) => console.error(line),
  warn: (line) => console.warn(line),
  info: (line) => console.info(line),
  debug: (line) => console.debug(line),
};

/**
 * Formats an entry as one console line: the clock time, the level, the
 * source when it isn't main (`14:03:27.123 [warn] [renderer] …`).
 *
 * @param entry - The entry.
 * @returns The line, without a trailing newline.
 */
export function formatConsoleLine(entry: LogEntry): string {
  const source = entry.source === 'main' ? '' : ` [${entry.source}]`;
  return `${formatLogTime(entry.time)} [${entry.level}]${source} ${entry.message}`;
}

/**
 * The console transport: prints every entry it takes to the process's
 * console — the terminal `npm run dev` runs in. Enabled in development,
 * `off` in packaged builds (the adapter, `src/main/api/logs.ts`, decides).
 *
 * @param level - The initial threshold.
 * @returns The transport.
 */
export function createConsoleTransport(
  level: LogThreshold
): ConfigurableLogTransport {
  let threshold = level;
  return {
    get level() {
      return threshold;
    },
    setLevel(next) {
      threshold = next;
    },
    write(entry) {
      CONSOLE_METHODS[entry.level](formatConsoleLine(entry));
    },
  };
}
