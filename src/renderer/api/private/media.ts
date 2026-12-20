import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `media` API namespace (contract in
 * `src/shared/api/media.ts`). Each is a one-line forward to the preload
 * bridge; only `state/workspace.ts` calls them (state is the only caller of
 * the API — see AGENTS.md "State management"). Named `…MediaFile` so they
 * never shadow the workspace state's own `openMedia`/`closeFile` actions,
 * which call them.
 */

export const openMediaFile: AppApi['media']['open'] = (path) =>
  bridge().media.open(path);
export const restoreMediaOnStartup: AppApi['media']['restoreOnStartup'] = () =>
  bridge().media.restoreOnStartup();
/** Fetches the recent media history with fresh file status. */
export const listRecentMediaFiles: AppApi['media']['listRecent'] = () =>
  bridge().media.listRecent();
export const closeMediaFile: AppApi['media']['close'] = () =>
  bridge().media.close();
export const getMediaCacheUsage: AppApi['media']['getCacheUsage'] = () =>
  bridge().media.getCacheUsage();
export const clearMediaCache: AppApi['media']['clearCache'] = () =>
  bridge().media.clearCache();
export const showMediaFolder: AppApi['media']['showFolder'] = () =>
  bridge().media.showFolder();
export const probeMediaFile: AppApi['media']['probe'] = (path) =>
  bridge().media.probe(path);
export const readMediaStreamSize: AppApi['media']['readStreamSize'] = (
  path,
  streamIndex,
  startScan
) => bridge().media.readStreamSize(path, streamIndex, startScan);
export const readMediaSubtitles: AppApi['media']['readSubtitles'] = (
  path,
  streamIndex,
  encoding
) => bridge().media.readSubtitles(path, streamIndex, encoding);

export const readMediaSubtitleTracks: AppApi['media']['readSubtitleTracks'] = (
  path,
  streamIndexes
) => bridge().media.readSubtitleTracks(path, streamIndexes);

export const readStagedSubtitles: AppApi['media']['readStagedSubtitles'] = (
  jobId
) => bridge().media.readStagedSubtitles(jobId);
export const readMediaWaveform: AppApi['media']['readWaveform'] = (
  path,
  streamIndex,
  channels,
  cacheOnly,
  requestId
) =>
  bridge().media.readWaveform(
    path,
    streamIndex,
    channels,
    cacheOnly,
    requestId
  );

export const readStagedWaveform: AppApi['media']['readStagedWaveform'] = (
  jobId,
  channels,
  cacheOnly,
  requestId
) => bridge().media.readStagedWaveform(jobId, channels, cacheOnly, requestId);
export const prepareMediaAudioProxy: AppApi['media']['prepareAudioProxy'] = (
  path,
  streamIndex,
  cacheOnly,
  waveform
) => bridge().media.prepareAudioProxy(path, streamIndex, cacheOnly, waveform);

export const prepareStagedAudioProxy: AppApi['media']['prepareStagedAudioProxy'] =
  (jobId, cacheOnly, waveform) =>
    bridge().media.prepareStagedAudioProxy(jobId, cacheOnly, waveform);
