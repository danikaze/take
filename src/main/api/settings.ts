import { log } from '@main/logs';
import { readSettings, writeSetting } from '@main/settings';
import {
  isMainOwnedSettingKey,
  isSettingKey,
  isSettingValue,
} from '@shared/api';
import type { AppApi } from '@shared/api';

/**
 * Implementations of the `settings` API namespace (contract in
 * `src/shared/api/settings.ts`) over main's settings module
 * (`src/main/settings`, the `electron-store` file). Thin by design: validate
 * the untrusted arguments, forward. Typing the object as `AppApi['settings']`
 * keeps it in sync with the contract — a missing or mistyped handler is a
 * compile error.
 */
export const settingsHandlers: AppApi['settings'] = {
  async getAll() {
    return readSettings();
  },

  async set(key, value) {
    // IPC arguments are untrusted: never write an unknown key or an
    // out-of-contract value to disk — and never a main-owned key (the
    // binary paths), which only `ffmpeg.setPaths` writes, after probing.
    if (
      !isSettingKey(key) ||
      isMainOwnedSettingKey(key) ||
      !isSettingValue(key, value)
    ) {
      throw new Error(`Invalid setting: ${key} = ${JSON.stringify(value)}`);
    }
    writeSetting(key, value);
    log.debug(`Setting "${key}" set to ${JSON.stringify(value)}`);
  },
};
