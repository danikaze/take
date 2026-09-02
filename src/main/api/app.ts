import { app } from 'electron';

import { BUILD_INFO } from '@main/build-info';
import type { AppApi } from '@shared/api';

/**
 * Implementations of the `app` API namespace: app-level information and
 * diagnostics. Typing the object as `AppApi['app']` keeps it in sync with
 * the contract in `src/shared/api` — a missing or mistyped handler is a
 * compile error.
 */
export const appHandlers: AppApi['app'] = {
  async ping(message) {
    return { echoed: message, receivedAt: new Date().toISOString() };
  },

  async getInfo() {
    return {
      productName: BUILD_INFO.productName,
      description: BUILD_INFO.description,
      author: BUILD_INFO.author,
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? 'unknown',
      chromeVersion: process.versions.chrome ?? 'unknown',
      nodeVersion: process.versions.node,
      platform: process.platform,
      commitHash: BUILD_INFO.commitHash,
      commitDate: BUILD_INFO.commitDate,
      // Resolvable once ffmpeg binaries are bundled (step 4); consumers skip
      // rendering it until then.
      ffmpegVersion: undefined,
    };
  },
};
