import { describe, expect, it } from 'vitest';

import {
  isSettingKey,
  isSettingValue,
  sanitizeSettings,
  SETTING_DEFAULTS,
  SETTING_KEYS,
} from '@shared/api';

describe('isSettingKey', () => {
  it('accepts every declared key', () => {
    for (const key of SETTING_KEYS) expect(isSettingKey(key)).toBe(true);
  });

  it('rejects unknown keys, inherited names, and non-strings', () => {
    expect(isSettingKey('ffmpegPath')).toBe(false);
    expect(isSettingKey('toString')).toBe(false);
    expect(isSettingKey(42)).toBe(false);
    expect(isSettingKey(undefined)).toBe(false);
  });
});

describe('isSettingValue', () => {
  it('accepts every default', () => {
    for (const key of SETTING_KEYS) {
      expect(isSettingValue(key, SETTING_DEFAULTS[key])).toBe(true);
    }
  });

  it('checks the string-literal settings against their unions', () => {
    expect(isSettingValue('theme', 'system')).toBe(true);
    expect(isSettingValue('theme', 'blue')).toBe(false);
    expect(isSettingValue('timelineLayout', 'overlay')).toBe(true);
    expect(isSettingValue('timelineLayout', 'stacked')).toBe(false);
    expect(isSettingValue('defaultLayout', 'last')).toBe(true);
    expect(isSettingValue('defaultLayout', 'subs')).toBe(true);
    expect(isSettingValue('lastLayout', 'subs')).toBe(true);
    // `last` is a choice of the default-layout setting, never a preset.
    expect(isSettingValue('lastLayout', 'last')).toBe(false);
    expect(isSettingValue('theme', 1)).toBe(false);
  });

  it('bounds the numeric settings', () => {
    expect(isSettingValue('shortJumpSpan', 1)).toBe(true);
    expect(isSettingValue('shortJumpSpan', 2.5)).toBe(true);
    expect(isSettingValue('shortJumpSpan', 0.5)).toBe(false);
    expect(isSettingValue('longJumpSpan', Number.NaN)).toBe(false);
    expect(isSettingValue('longJumpSpan', Number.POSITIVE_INFINITY)).toBe(
      false
    );
    expect(isSettingValue('longJumpSpan', '30')).toBe(false);
    expect(isSettingValue('maxParallelJobs', 4)).toBe(true);
    expect(isSettingValue('maxParallelJobs', 0)).toBe(false);
    expect(isSettingValue('maxParallelJobs', 1.5)).toBe(false);
  });

  it('requires real booleans for flags', () => {
    expect(isSettingValue('warnOverlappingCues', false)).toBe(true);
    expect(isSettingValue('warnOverlappingCues', 'true')).toBe(false);
    expect(isSettingValue('warnOverlappingCues', 0)).toBe(false);
  });
});

describe('sanitizeSettings', () => {
  it('returns the defaults for nothing, or for junk', () => {
    expect(sanitizeSettings(undefined)).toEqual(SETTING_DEFAULTS);
    expect(sanitizeSettings(null)).toEqual(SETTING_DEFAULTS);
    expect(sanitizeSettings('nope')).toEqual(SETTING_DEFAULTS);
    expect(sanitizeSettings([])).toEqual(SETTING_DEFAULTS);
  });

  it('keeps valid values, replaces invalid ones, drops unknown keys', () => {
    const result = sanitizeSettings({
      theme: 'dark',
      shortJumpSpan: 0,
      defaultLayout: 'last',
      lastLayout: 'nowhere',
      legacy: true,
    });
    expect(result).toEqual({
      ...SETTING_DEFAULTS,
      theme: 'dark',
      defaultLayout: 'last',
    });
    expect(result).not.toHaveProperty('legacy');
  });

  it('always returns a fresh object, never the defaults themselves', () => {
    expect(sanitizeSettings({})).not.toBe(SETTING_DEFAULTS);
    expect(sanitizeSettings({})).toEqual(SETTING_DEFAULTS);
  });
});
