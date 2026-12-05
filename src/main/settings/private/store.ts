import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { app } from 'electron';
import type { Rectangle } from 'electron';
import Store from 'electron-store';

import { log } from '@main/logs';
import { SETTING_DEFAULTS } from '@shared/api';
import type { AppSettings } from '@shared/api';
import type { Milliseconds } from '@shared/types';

/** The store's name — its file is `<name>.json` in the user-data folder. */
const STORE_NAME = 'settings';
const SAVE_INTERVAL: Milliseconds = 250;

/**
 * The on-disk settings store — `settings.json` in `app.getPath('userData')`,
 * written atomically by `electron-store`. Created on first use rather than
 * at import time, so merely loading this module does no disk I/O. `defaults`
 * fills in missing keys on load, so the file always lists every setting
 * (user-inspectable); `clearInvalidConfig` starts over from the defaults if
 * the file isn't valid JSON, instead of failing the whole app at startup.
 * VALUE validity is our own concern, not the store's — see `readSettings`.
 */
type StoredSettings = Partial<AppSettings> & {
  openSubtitles?: { username: string; password: string; encrypted: boolean };
  windowBounds?: Rectangle;
};

class SettingsStore extends Store<StoredSettings> {
  private ready = true;
  private pending: StoredSettings | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  override get store(): StoredSettings {
    return this.pending ? structuredClone(this.pending) : super.store;
  }

  override set store(value: StoredSettings) {
    // electron-store applies defaults through this setter during super().
    if (!this.ready) {
      super.store = value;
      log.debug('Updated settings.json on disk');
      return;
    }
    this.pending = structuredClone(value);
    this.timer ??= setTimeout(() => this.flush(), SAVE_INTERVAL);
    this.events.dispatchEvent(new Event('change'));
  }

  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const pending = this.pending;
    if (!pending) return;
    try {
      super.store = pending;
      if (this.pending === pending) {
        this.pending = undefined;
      }
      log.debug('Updated settings.json on disk');
    } catch (error) {
      log.warn('Failed to save settings:', error);
    }
  }
}

let store: SettingsStore | undefined;

/** Flushes pending settings writes without creating an unused store. */
export function flushSettings(): void {
  store?.flush();
}

/**
 * What the settings file looks like before the store opens it — the store
 * itself recovers silently (a missing file is created, an unparseable one
 * replaced, both from the defaults), so this is the one chance to log it.
 */
function inspectSettingsFile(path: string): 'missing' | 'invalid' | 'valid' {
  if (!existsSync(path)) {
    return 'missing';
  }
  try {
    JSON.parse(readFileSync(path, 'utf8'));
    return 'valid';
  } catch {
    return 'invalid';
  }
}

/**
 * The store, created on first use (see {@link store}). Logs when it had to
 * create the file from the defaults, or replace an unreadable one.
 *
 * @returns The one `electron-store` instance of the process.
 */
export function getStore(): Store<StoredSettings> {
  if (store) return store;
  const path = join(app.getPath('userData'), `${STORE_NAME}.json`);
  const state = inspectSettingsFile(path);
  const defaults: Partial<AppSettings> = { ...SETTING_DEFAULTS };
  // Keep a missing layout visible to the sanitizer on existing installs so
  // it can migrate legacy layout fields before the store fills the default.
  if (state === 'valid') delete defaults.layout;
  store = new SettingsStore({
    name: STORE_NAME,
    defaults,
    clearInvalidConfig: true,
  });
  if (state === 'missing') {
    log.info(`No settings file yet: created ${store.path} with the defaults`);
  } else if (state === 'invalid') {
    log.warn(
      `The settings file ${store.path} was not valid JSON: started over from the defaults`
    );
  }
  return store;
}
