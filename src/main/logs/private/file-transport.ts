import { closeSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { readdir, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { LogEntry, LogThreshold } from '@shared/logs';
import type { Milliseconds } from '@shared/types';
import { formatLogTimestamp } from '@shared/utils/format';

import type { ConfigurableLogTransport } from './logger';

/**
 * How many log files the folder keeps — the files of the last ten
 * launches, the running one included; {@link FileTransport.sweep} deletes
 * the older ones at startup.
 */
export const LOG_FILES_KEPT = 10;

/** The names {@link logFileName} produces — the only files the sweep ever deletes. */
const LOG_FILE_NAME_PATTERN = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.txt$/;

/** Pads a number to two digits with a leading zero. */
function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * The log file name of a launch: its LOCAL start date and time, with dashes
 * instead of colons (Windows forbids `:` in file names) —
 * `2026-10-05_14-03-27.txt`. The names sort chronologically, which is what
 * the sweep relies on.
 *
 * @param startedAt - When the launch started (epoch milliseconds).
 * @returns The file name, without a directory.
 */
export function logFileName(startedAt: Milliseconds): string {
  const date = new Date(startedAt);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  return `${day}_${time}.txt`;
}

/**
 * Formats an entry as one line of the log file: the full local timestamp,
 * the level and the source (`2026-10-05 14:03:27.123 [warn] [main] …`). A
 * multi-line message (a stack trace) keeps its line breaks.
 *
 * @param entry - The entry.
 * @returns The line, WITH its trailing newline.
 */
export function formatFileLine(entry: LogEntry): string {
  return `${formatLogTimestamp(entry.time)} [${entry.level}] [${entry.source}] ${entry.message}\n`;
}

/** Options for {@link createFileTransport}. */
export type FileTransportOptions = {
  /** The folder the log files live in (`<userData>/logs`); created on the first write. */
  directory: string;
  /** The initial threshold — the `fileLogLevel` setting. */
  level: LogThreshold;
  /** When this launch started, naming its file (defaults to now). */
  startedAt?: Milliseconds;
  /** How many files to keep, this launch's included (defaults to {@link LOG_FILES_KEPT}). */
  keep?: number;
  /**
   * Called ONCE when writing fails (a full disk, a read-only folder). The
   * transport turns itself off first, so reporting the failure through the
   * logger can't recurse into it.
   */
  onError?: (error: unknown) => void;
};

/** The file transport (see {@link createFileTransport}). */
export type FileTransport = ConfigurableLogTransport & {
  /** Absolute path of this launch's log file (it exists once something was written). */
  readonly path: string;
  /**
   * Deletes the oldest log files beyond the kept count — only files named
   * like {@link logFileName}'s, never this launch's. Run once at startup.
   *
   * @returns The names of the deleted files.
   */
  sweep(): Promise<string[]>;
  /** Closes the file; the transport takes nothing afterwards. Call on quit. */
  close(): void;
};

/**
 * The file transport: appends every entry its threshold lets through to
 * this launch's file, `<directory>/<launch date and time>.txt` (see
 * {@link logFileName}). The file is created on the FIRST write — a launch
 * that logs nothing at the configured level leaves no empty file behind —
 * and written synchronously, so the lines before a crash are on disk.
 * The threshold follows the `fileLogLevel` setting live (`setLevel`).
 *
 * @param options - {@link FileTransportOptions}.
 * @returns The transport.
 * @example
 * ```ts
 * const file = createFileTransport({ directory, level: 'warn' });
 * log.addTransport(file);
 * void file.sweep();
 * ```
 */
export function createFileTransport(
  options: FileTransportOptions
): FileTransport {
  const { directory } = options;
  const path = join(directory, logFileName(options.startedAt ?? Date.now()));
  let threshold = options.level;
  let descriptor: number | undefined;
  let stopped = false;

  /** Creates the folder if needed and opens the file for appending. */
  function open(): number {
    mkdirSync(directory, { recursive: true });
    return openSync(path, 'a');
  }

  return {
    path,
    get level() {
      return stopped ? 'off' : threshold;
    },
    setLevel(next) {
      threshold = next;
    },
    write(entry) {
      try {
        descriptor ??= open();
        writeSync(descriptor, formatFileLine(entry));
      } catch (error) {
        stopped = true;
        options.onError?.(error);
      }
    },
    async sweep() {
      const keep = options.keep ?? LOG_FILES_KEPT;
      const current = basename(path);
      const names = await readdir(directory).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      });
      const older = names
        .filter((name) => LOG_FILE_NAME_PATTERN.test(name) && name !== current)
        .sort()
        .reverse();
      const deleted = older.slice(Math.max(0, keep - 1));
      await Promise.all(deleted.map((name) => unlink(join(directory, name))));
      return deleted;
    },
    close() {
      stopped = true;
      if (descriptor === undefined) return;
      closeSync(descriptor);
      descriptor = undefined;
    },
  };
}
