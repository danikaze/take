/**
 * Main's OWN access to the persisted settings (roadmap 3.17/4.7): the
 * `electron-store` file behind the `settings` API namespace, readable and
 * writable from inside main without an IPC round trip — the binary
 * resolver reads the configured paths here (`src/main/api/ffmpeg.ts` wires
 * it), the job runner will read `maxParallelJobs`. The IPC adapter
 * (`src/main/api/settings.ts`) is a thin caller of this module. Every
 * value crossing this boundary is validated against the contract's
 * per-key guards: what's read is sanitized, what's written is checked.
 */
import { isAbsolute, join, relative, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { app } from 'electron';
import type { Rectangle } from 'electron';

import { log } from '@main/logs';
import {
  isSettingValue,
  sanitizeSettings,
  SETTING_DEFAULTS,
  SETTING_KEYS,
  USER_DATA_FOLDER_LABEL,
} from '@shared/api';
import type { AppSettings, SettingKey } from '@shared/api';
import type { Unsubscribe } from '@shared/utils/emitter';

import { getStore } from './private/store';

export { flushSettings } from './private/store';

/**
 * Reads the main-process window state.
 *
 * @returns The saved bounds, if present.
 */
export function readWindowBounds(): Rectangle | undefined {
  return getStore().get('windowBounds');
}

/**
 * Persists the normal window bounds.
 *
 * @param bounds - The normal window bounds to save.
 */
export function writeWindowBounds(bounds: Rectangle): void {
  getStore().set('windowBounds', bounds);
}

export function readOpenSubtitlesConnection() {
  const value = getStore().get('openSubtitles');
  if (
    typeof value?.username === 'string' &&
    typeof value.password === 'string' &&
    typeof value.encrypted === 'boolean'
  )
    return value;
  return undefined;
}

export function writeOpenSubtitlesConnection(
  username: string,
  password: string,
  encrypted: boolean
): void {
  getStore().set('openSubtitles', { username, password, encrypted });
}

export function formatCacheFolder(folder: string): string {
  if (!isAbsolute(folder)) return folder;
  const suffix = relative(app.getPath('userData'), folder);
  if (!suffix) return USER_DATA_FOLDER_LABEL;
  if (isAbsolute(suffix) || suffix === '..' || suffix.startsWith(`..${sep}`)) {
    return folder;
  }
  return `${USER_DATA_FOLDER_LABEL}/${suffix.split(sep).join('/')}`;
}

export function resolveCacheFolder(): string {
  const configured = readSetting('cacheFolder');
  return isAbsolute(configured)
    ? configured
    : join(app.getPath('userData'), '.cache');
}

/**
 * Every setting, sanitized: a missing, mistyped or out-of-bounds value (a
 * hand-edited or outdated `settings.json`) reads as its default, and the
 * file is healed when anything changed, so what's on disk is what the app
 * actually runs with.
 *
 * @returns A complete, valid {@link AppSettings}.
 */
export function readSettings(): AppSettings {
  const { openSubtitles, windowBounds, ...stored } = getStore().store;
  const settings = sanitizeSettings(stored);
  const healed = SETTING_KEYS.filter(
    (key) => !isDeepStrictEqual(stored[key], settings[key])
  );
  for (const key of healed) {
    log.warn(
      `The stored "${key}" setting (${JSON.stringify(stored[key])}) is not valid: reset to ${JSON.stringify(settings[key])}`
    );
  }
  if (
    healed.length > 0 ||
    Object.keys(stored).some((key) => !Object.hasOwn(settings, key))
  ) {
    getStore().store = {
      ...settings,
      ...(openSubtitles && { openSubtitles }),
      ...(windowBounds && { windowBounds }),
    };
  }
  return settings;
}

/**
 * One setting's current value, sanitized like {@link readSettings} (an
 * invalid stored value reads as the default) but without touching the file.
 *
 * @param key - The setting to read.
 * @returns Its stored value, or the default when the stored one is invalid.
 */
export function readSetting<K extends SettingKey>(key: K): AppSettings[K] {
  const value: unknown = getStore().get(key);
  return isSettingValue(key, value) ? value : SETTING_DEFAULTS[key];
}

/**
 * Persists one setting. Throws on a value the key's guard rejects — a
 * contract violation by the caller, whether that's the renderer over IPC
 * or a main module.
 *
 * @param key - The setting to write.
 * @param value - Its new value.
 */
export function writeSetting<K extends SettingKey>(
  key: K,
  value: AppSettings[K]
): void {
  if (!isSettingValue(key, value)) {
    throw new Error(`Invalid setting: ${key} = ${JSON.stringify(value)}`);
  }
  if (key === 'recentFileLimit' && typeof value === 'number') {
    getStore().set({
      recentFileLimit: value,
      recentFilePaths: readSetting('recentFilePaths').slice(0, value),
    });
    return;
  }
  getStore().set(key, value);
}

/**
 * Listens for changes of one setting, whoever writes it (the renderer
 * through `settings.set`, a main module through {@link writeSetting}) —
 * how main follows a setting live (the log file's level).
 *
 * @param key - The setting to watch.
 * @param listener - Called with each new value, sanitized like {@link readSetting}.
 * @returns A function that stops listening.
 */
export function onSettingChange<K extends SettingKey>(
  key: K,
  listener: (value: AppSettings[K]) => void
): Unsubscribe {
  return getStore().onDidChange(key, (value) => {
    listener(isSettingValue(key, value) ? value : SETTING_DEFAULTS[key]);
  });
}
