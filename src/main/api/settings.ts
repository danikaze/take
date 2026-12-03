import { mkdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { app, shell } from 'electron';

import { log } from '@main/logs';
import {
  formatCacheFolder,
  readSettings,
  resolveCacheFolder,
  writeSetting,
} from '@main/settings';
import {
  isMainOwnedSettingKey,
  isSettingKey,
  isSettingValue,
  USER_DATA_FOLDER_LABEL,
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
  async getCacheFolder() {
    return resolveCacheFolder();
  },

  async showCacheFolder() {
    const folder = resolveCacheFolder();
    try {
      await mkdir(folder, { recursive: true });
      const error = await shell.openPath(folder);
      if (error)
        log.warn(`Could not open the cache folder ${folder}: ${error}`);
    } catch (error) {
      log.warn(`Could not open the cache folder ${folder}:`, error);
    }
  },

  async getAll() {
    const settings = readSettings();
    return {
      ...settings,
      cacheFolder: formatCacheFolder(settings.cacheFolder),
    };
  },

  async set(key, value) {
    if (key === 'cacheFolder' && typeof value === 'string') {
      const prefix = `${USER_DATA_FOLDER_LABEL}/`;
      if (value === USER_DATA_FOLDER_LABEL || value.startsWith(prefix)) {
        const folder = join(
          app.getPath('userData'),
          value.slice(prefix.length)
        );
        if (formatCacheFolder(folder) === value) {
          writeSetting('cacheFolder', folder);
          return;
        }
      }
    }
    // IPC arguments are untrusted: never write an unknown key or an
    // out-of-contract value to disk, or a key reserved for main.
    if (
      !isSettingKey(key) ||
      isMainOwnedSettingKey(key) ||
      !isSettingValue(key, value) ||
      (key === 'cacheFolder' &&
        value !== '' &&
        (typeof value !== 'string' || !isAbsolute(value)))
    ) {
      throw new Error(`Invalid setting: ${key} = ${JSON.stringify(value)}`);
    }
    writeSetting(key, value);
    log.debug(`Setting "${key}" set to ${JSON.stringify(value)}`);
  },
};
