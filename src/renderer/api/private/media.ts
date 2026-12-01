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
  streamIndex
) => bridge().media.readSubtitles(path, streamIndex);

export const readStagedSubtitles: AppApi['media']['readStagedSubtitles'] = (
  jobId
) => bridge().media.readStagedSubtitles(jobId);
export const readMediaWaveform: AppApi['media']['readWaveform'] = (
  path,
  streamIndex,
  channels
) => bridge().media.readWaveform(path, streamIndex, channels);

export const readStagedWaveform: AppApi['media']['readStagedWaveform'] = (
  jobId,
  channels
) => bridge().media.readStagedWaveform(jobId, channels);
export const prepareMediaAudioProxy: AppApi['media']['prepareAudioProxy'] = (
  path,
  streamIndex
) => bridge().media.prepareAudioProxy(path, streamIndex);

export const prepareStagedAudioProxy: AppApi['media']['prepareStagedAudioProxy'] =
  (jobId) => bridge().media.prepareStagedAudioProxy(jobId);
