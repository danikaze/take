import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `ffmpeg` API namespace (contract in
 * `src/shared/api/ffmpeg.ts`). Each is a one-line forward to the preload
 * bridge; only `state/ffmpeg.ts` calls them (state is the only caller of
 * the API — see AGENTS.md "State management"). The snapshot also arrives
 * as the `ffmpeg.statusChanged` push event (see `./events`).
 */

export const getFfmpegResolution: AppApi['ffmpeg']['getResolution'] = () =>
  bridge().ffmpeg.getResolution();
export const selectFfmpegSource: AppApi['ffmpeg']['selectSource'] = (
  source,
  useDetection
) => bridge().ffmpeg.selectSource(source, useDetection);
export const detectSystemBinaries: AppApi['ffmpeg']['detectSystem'] = () =>
  bridge().ffmpeg.detectSystem();
export const setBinaryPaths: AppApi['ffmpeg']['setPaths'] = (paths) =>
  bridge().ffmpeg.setPaths(paths);

export const getFfmpegUpdateCheck: AppApi['ffmpeg']['getUpdateCheck'] = () =>
  bridge().ffmpeg.getUpdateCheck();
export const listFfmpegBuilds: AppApi['ffmpeg']['listBuilds'] = () =>
  bridge().ffmpeg.listBuilds();
export const installFfmpegBuild: AppApi['ffmpeg']['installBuild'] = (
  id,
  useInstalled
) => bridge().ffmpeg.installBuild(id, useInstalled);
export const cancelFfmpegInstall: AppApi['ffmpeg']['cancelInstall'] = () =>
  bridge().ffmpeg.cancelInstall();
export const chooseExistingFfmpeg: AppApi['ffmpeg']['chooseExisting'] = () =>
  bridge().ffmpeg.chooseExisting();
