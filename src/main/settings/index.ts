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
import {
  isSettingValue,
  sanitizeSettings,
  SETTING_DEFAULTS,
  SETTING_KEYS,
} from '@shared/api';
import type { AppSettings, SettingKey } from '@shared/api';

import { getStore } from './private/store';

/**
 * Every setting, sanitized: a missing, mistyped or out-of-bounds value (a
 * hand-edited or outdated `settings.json`) reads as its default, and the
 * file is healed when anything changed, so what's on disk is what the app
 * actually runs with.
 *
 * @returns A complete, valid {@link AppSettings}.
 */
export function readSettings(): AppSettings {
  const stored = getStore().store;
  const settings = sanitizeSettings(stored);
  if (SETTING_KEYS.some((key) => stored[key] !== settings[key])) {
    getStore().store = settings;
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
  getStore().set(key, value);
}
