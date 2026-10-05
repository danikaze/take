import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { app, shell } from 'electron';

import {
  createConsoleTransport,
  createFileTransport,
  createIpcTransport,
  log,
} from '@main/logs';
import type { IpcTransport } from '@main/logs';
import { onSettingChange, readSetting } from '@main/settings';
import type { AppApi } from '@shared/api';
import { isLogLevel, LOG_MESSAGE_MAX_LENGTH } from '@shared/logs';
import type { LogThreshold } from '@shared/logs';

import { emitApiEvent } from './events';

/**
 * The IPC transport (see {@link registerLogging}) — kept so `logs.list`
 * can answer from its history.
 */
let ipcTransport: IpcTransport | undefined;

/** The folder the log files live in: `<userData>/logs`. */
function logsDirectory(): string {
  return join(app.getPath('userData'), 'logs');
}

/**
 * The console transport's threshold: everything in development (an
 * unpackaged run — `npm run dev`, the e2e suite), `off` in packaged builds,
 * whose stdout nobody reads.
 */
function consoleLevel(): LogThreshold {
  return app.isPackaged ? 'off' : 'debug';
}

/**
 * Attaches the application log's transports to main's logger (roadmap 7)
 * — FIRST thing at app ready, so what the startup logs is captured:
 * - **IPC** — every entry, always: pushed to the window as `logs.added`
 *   and kept for `logs.list` (the window loads after main has logged).
 * - **console** — {@link consoleLevel}: on in development, off when packaged.
 * - **file** — the `fileLogLevel` setting (default `warn`), followed live:
 *   this launch's `<userData>/logs/<date and time>.txt`, the folder swept
 *   to the last `LOG_FILES_KEPT` launches.
 *
 * The IPC and console transports attach before the settings are read, so
 * what opening the settings store logs (a file created from the defaults)
 * is already captured.
 */
export function registerLogging(): void {
  ipcTransport = createIpcTransport({
    send: (entry) => emitApiEvent('logs.added', entry),
  });
  log.addTransport(ipcTransport);
  log.addTransport(createConsoleTransport(consoleLevel()));

  const file = createFileTransport({
    directory: logsDirectory(),
    level: readSetting('fileLogLevel'),
    onError: (error) => {
      log.error('Could not write the log file; it stays off:', error);
    },
  });
  log.addTransport(file);
  onSettingChange('fileLogLevel', (level) => {
    file.setLevel(level);
    log.info(`The log file level is now "${level}"`);
  });
  app.on('will-quit', () => {
    log.info('Quitting');
    file.close();
  });
  void file
    .sweep()
    .then((deleted) => {
      if (deleted.length === 0) return;
      log.debug(`Deleted ${deleted.length} old log file(s):`, deleted);
    })
    .catch((error: unknown) => {
      log.warn('Could not delete the old log files:', error);
    });

  log.info(
    `Starting version ${app.getVersion()} (Electron ${process.versions.electron}, ${process.platform}-${process.arch}, ${app.isPackaged ? 'packaged' : 'unpackaged'})`
  );
  // The file only exists once an entry reaches its level (see
  // `createFileTransport`), so say so: a quiet launch at `warn` leaves none.
  log.debug(
    file.level === 'off'
      ? 'Log file: off (Settings → Advanced → Log file)'
      : `Log file (created on its first "${file.level}" or more severe entry): ${file.path}`
  );
}

/**
 * Implementations of the `logs` API namespace (contract in
 * `src/shared/api/logs.ts`) over main's logger. Thin by design: validate
 * the untrusted arguments, forward. Typing the object as `AppApi['logs']`
 * keeps it in sync with the contract.
 */
export const logsHandlers: AppApi['logs'] = {
  async list() {
    return ipcTransport?.entries() ?? [];
  },

  async write(level, message) {
    // IPC arguments are untrusted: a known level and a string, bounded.
    if (!isLogLevel(level) || typeof message !== 'string') {
      throw new Error(
        `Invalid log entry: ${JSON.stringify(level)} ${typeof message}`
      );
    }
    log.record(level, message.slice(0, LOG_MESSAGE_MAX_LENGTH), 'renderer');
  },

  async showFolder() {
    const directory = logsDirectory();
    await mkdir(directory, { recursive: true });
    const error = await shell.openPath(directory);
    if (error === '') return;
    log.warn(`Could not open the logs folder ${directory}: ${error}`);
  },
};
