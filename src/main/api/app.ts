import { app } from 'electron';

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
      // Resolvable once ffmpeg binaries are bundled (step 4); consumers skip
      // rendering it until then. Static identity/environment facts are NOT
      // served here — the preload bakes them into `window.appConstants`.
      ffmpegVersion: undefined,
      isPackaged: app.isPackaged,
    };
  },
};
