/**
 * The application log (roadmap 7): ONE logger for the main process, `log`,
 * called like `console` (`log.error('…', error)`), which stamps each entry
 * and hands it to its TRANSPORTS — the log file, the dev console, and the
 * IPC push to the window — each with its own threshold. `electron`-free by
 * rule (enforced by eslint) and below every other main module in the
 * dependency order, so anything in main can log, layer A included; the
 * transports that need Electron facts (the user-data folder, the window)
 * get them injected by the adapter, `src/main/api/logs.ts`, which attaches
 * them at startup. The renderer logs through the `logs` API namespace into
 * this same logger. NOT for a run's ffmpeg output — that stays on the run
 * (`Run.log`).
 */
import { createLogger } from './private/logger';

export {
  createConsoleTransport,
  formatConsoleLine,
} from './private/console-transport';
export {
  createFileTransport,
  formatFileLine,
  LOG_FILES_KEPT,
  logFileName,
} from './private/file-transport';
export type {
  FileTransport,
  FileTransportOptions,
} from './private/file-transport';
export { createIpcTransport } from './private/ipc-transport';
export type {
  IpcTransport,
  IpcTransportOptions,
} from './private/ipc-transport';
export { createLogger } from './private/logger';
export type {
  ConfigurableLogTransport,
  Logger,
  LoggerOptions,
  LogTransport,
} from './private/logger';

/**
 * The main process's logger — THE way main code logs (never `console.*`):
 * `log.error(…)`, `log.warn(…)`, `log.info(…)`, `log.debug(…)`. Until the
 * adapter attaches the transports at startup (and in unit tests, where none
 * is attached), entries go nowhere.
 */
export const log = createLogger();
