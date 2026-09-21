import Store from 'electron-store';

import { SETTING_DEFAULTS } from '@shared/api';
import type { AppSettings } from '@shared/api';

/**
 * The on-disk settings store — `settings.json` in `app.getPath('userData')`,
 * written atomically by `electron-store`. Created on first use rather than
 * at import time, so merely loading this module does no disk I/O. `defaults`
 * fills in missing keys on load, so the file always lists every setting
 * (user-inspectable); `clearInvalidConfig` starts over from the defaults if
 * the file isn't valid JSON, instead of failing the whole app at startup.
 * VALUE validity is our own concern, not the store's — see `readSettings`.
 */
let store: Store<AppSettings> | undefined;

/**
 * The store, created on first use (see {@link store}).
 *
 * @returns The one `electron-store` instance of the process.
 */
export function getStore(): Store<AppSettings> {
  store ??= new Store<AppSettings>({
    name: 'settings',
    defaults: SETTING_DEFAULTS,
    clearInvalidConfig: true,
  });
  return store;
}
