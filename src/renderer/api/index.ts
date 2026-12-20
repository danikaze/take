/**
 * Typed application API for the state layer.
 *
 * State code imports plain async functions from this module and never
 * touches IPC, channels, or `window.appApi` directly:
 *
 *   const info = await getAppInfo()
 *
 * Each export simply forwards to the preload bridge, so the signatures here
 * are always the ones declared in `src/shared/api`. The wrappers live in one
 * `private/<namespace>.ts` per API namespace (mirroring
 * `src/shared/api/<namespace>.ts`), all re-exported flat from this index;
 * `private/events.ts` wraps the push-event subscription every namespace's
 * events arrive through, and `private/files.ts` the preload-native
 * `window.appFiles` helpers (no IPC behind them).
 */
export {
  getAppInfo,
  openLicense,
  ping,
  setWorkspacePanels,
  showPathFolder,
} from './private/app';
export {
  showAddStreamDialog,
  showCacheFolderDialog,
  showOpenMediaDialog,
} from './private/dialogs';
export { onApiEvent } from './private/events';
export {
  cancelFfmpegInstall,
  chooseExistingFfmpeg,
  installFfmpegBuild,
  listFfmpegBuilds,
  getFfmpegUpdateCheck,
  detectSystemBinaries,
  getFfmpegResolution,
  selectFfmpegSource,
  setBinaryPaths,
} from './private/ffmpeg';
export { getPathForFile } from './private/files';
export {
  cancelRun,
  createJob,
  discardJob,
  discardPlannedRuns,
  dismissDoneRuns,
  dismissRun,
  listJobs,
  listRuns,
  restorePendingJobs,
  runAllJobs,
  runJobAlone,
  startRun,
  updateSubtitleCues,
} from './private/jobs';
export { listLogEntries, showLogsFolder, writeLogEntry } from './private/logs';
export {
  clearMediaCache,
  closeMediaFile,
  getMediaCacheUsage,
  listRecentMediaFiles,
  showMediaFolder,
  openMediaFile,
  restoreMediaOnStartup,
  prepareMediaAudioProxy,
  prepareStagedAudioProxy,
  probeMediaFile,
  readMediaSubtitles,
  readMediaSubtitleTracks,
  readStagedSubtitles,
  readMediaWaveform,
  readStagedWaveform,
  readMediaStreamSize,
} from './private/media';
export {
  getCacheFolder,
  getAllSettings,
  setSetting,
  showCacheFolder,
} from './private/settings';
export {
  getAppUpdateStatus,
  checkForAppUpdates,
  downloadAppUpdate,
  restartForAppUpdate,
} from './private/updates';
export {
  subtitleConnectionStatus,
  saveSubtitleConnection,
  searchSubtitles,
  downloadSubtitles,
  getSubtitleQuota,
  testSubtitleConnection,
  onSubtitleDownloadProgress,
} from './private/subtitle-connections';
