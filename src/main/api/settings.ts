import Store from 'electron-store';

import {
  isSettingKey,
  isSettingValue,
  sanitizeSettings,
  SETTING_DEFAULTS,
  SETTING_KEYS,
} from '@shared/api';
import type { AppApi, AppSettings } from '@shared/api';

/**
 * The on-disk settings store — `settings.json` in `app.getPath('userData')`,
 * written atomically by `electron-store`. Created on first use rather than
 * at import time, so merely loading this module does no disk I/O. `defaults`
 * fills in missing keys on load, so the file always lists every setting
 * (user-inspectable); `clearInvalidConfig` starts over from the defaults if
 * the file isn't valid JSON, instead of failing the whole app at startup.
 * VALUE validity is our own concern, not the store's — see `getAll`.
 */
let store: Store<AppSettings> | undefined;

/** The store, created on first use (see {@link store}). */
function getStore(): Store<AppSettings> {
  store ??= new Store<AppSettings>({
    name: 'settings',
    defaults: SETTING_DEFAULTS,
    clearInvalidConfig: true,
  });
  return store;
}

/**
 * Implementations of the `settings` API namespace (contract in
 * `src/shared/api/settings.ts`) over the `electron-store` file. Typing the
 * object as `AppApi['settings']` keeps it in sync with the contract — a
 * missing or mistyped handler is a compile error.
 */
export const settingsHandlers: AppApi['settings'] = {
  async getAll() {
    const stored = getStore().store;
    const settings = sanitizeSettings(stored);
    // Heal the file when sanitizing changed anything (a hand-edited or
    // outdated value), so what's on disk is what the app actually runs with.
    if (SETTING_KEYS.some((key) => stored[key] !== settings[key])) {
      getStore().store = settings;
    }
    return settings;
  },

  async set(key, value) {
    // IPC arguments are untrusted: never write an unknown key or an
    // out-of-contract value to disk.
    if (!isSettingKey(key) || !isSettingValue(key, value)) {
      throw new Error(`Invalid setting: ${key} = ${JSON.stringify(value)}`);
    }
    getStore().set(key, value);
  },
};
