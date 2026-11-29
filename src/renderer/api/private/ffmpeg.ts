import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `ffmpeg` API namespace (contract in
 * `src/shared/api/ffmpeg.ts`). Each is a one-line forward to the preload
 * bridge; only `state/ffmpeg.ts` calls them (state is the only caller of
 * the API — see AGENTS.md "State management"). The snapshot also arrives
 * as the `ffmpeg.statusChanged` push event (see `./events`).
 */

export const getFfmpegStatus: AppApi['ffmpeg']['getStatus'] = () =>
  bridge().ffmpeg.getStatus();
export const detectSystemBinaries: AppApi['ffmpeg']['detectSystem'] = () =>
  bridge().ffmpeg.detectSystem();
export const setBinaryPaths: AppApi['ffmpeg']['setPaths'] = (paths) =>
  bridge().ffmpeg.setPaths(paths);

export const listFfmpegBuilds: AppApi['ffmpeg']['listBuilds'] = () =>
  bridge().ffmpeg.listBuilds();
export const installFfmpegBuild: AppApi['ffmpeg']['installBuild'] = (id) =>
  bridge().ffmpeg.installBuild(id);
export const cancelFfmpegInstall: AppApi['ffmpeg']['cancelInstall'] = () =>
  bridge().ffmpeg.cancelInstall();
export const chooseExistingFfmpeg: AppApi['ffmpeg']['chooseExisting'] = () =>
  bridge().ffmpeg.chooseExisting();
