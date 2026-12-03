import type { AppApi } from '@shared/api';

import { bridge } from './bridge';

/**
 * Renderer-facing wrappers over the `app` API namespace (contract in
 * `src/shared/api/app.ts`). Each is a one-line forward to the preload bridge;
 * the flat names are the renderer-facing convenience.
 */

export const ping: AppApi['app']['ping'] = (message) =>
  bridge().app.ping(message);
export const getAppInfo: AppApi['app']['getInfo'] = () =>
  bridge().app.getInfo();
export const openLicense: AppApi['app']['openLicense'] = (document) =>
  bridge().app.openLicense(document);
export const showPathFolder: AppApi['app']['showPathFolder'] = (path) =>
  bridge().app.showPathFolder(path);
export const setWorkspacePanels: AppApi['app']['setWorkspacePanels'] = (
  panels
) => bridge().app.setWorkspacePanels(panels);
