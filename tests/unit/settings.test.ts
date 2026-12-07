import { describe, expect, it } from 'vitest';

import {
  isMainOwnedSettingKey,
  isSettingKey,
  isSettingValue,
  MAIN_OWNED_SETTING_KEYS,
  sanitizeSettings,
  SETTING_DEFAULTS,
  SETTING_KEYS,
} from '@shared/api';

describe('isSettingKey', () => {
  it('accepts every declared key', () => {
    for (const key of SETTING_KEYS) expect(isSettingKey(key)).toBe(true);
  });

  it('rejects unknown keys, inherited names, and non-strings', () => {
    expect(isSettingKey('ffmpegVersion')).toBe(false);
    expect(isSettingKey('toString')).toBe(false);
    expect(isSettingKey(42)).toBe(false);
    expect(isSettingKey(undefined)).toBe(false);
  });
});

describe('isMainOwnedSettingKey', () => {
  it('reserves binary paths and recent file history for main', () => {
    expect(MAIN_OWNED_SETTING_KEYS).toEqual([
      'ffmpegPath',
      'ffprobePath',
      'ffmpegConfiguration',
      'ffmpegUpdateCheck',
      'takeUpdateCheckedAt',
      'recentFilePaths',
      'resumeFilePath',
    ]);
    for (const key of MAIN_OWNED_SETTING_KEYS) {
      expect(isSettingKey(key)).toBe(true);
      expect(isMainOwnedSettingKey(key)).toBe(true);
    }
    expect(isMainOwnedSettingKey('theme')).toBe(false);
    expect(isMainOwnedSettingKey(undefined)).toBe(false);
  });
});

describe('isSettingValue', () => {
  it('enables snap and disables linked cue edges by default', () => {
    expect(SETTING_DEFAULTS.snapTimelineCues).toBe(true);
    expect(SETTING_DEFAULTS.linkTimelineCueEdges).toBe(false);
    expect(SETTING_DEFAULTS.cueSnapThreshold).toBe(100);
    expect(SETTING_DEFAULTS.cueLinkThreshold).toBe(1000);
  });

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
    expect(isSettingValue('waveformChannels', 'mono')).toBe(true);
    expect(isSettingValue('waveformChannels', '5.1')).toBe(false);
    expect(isSettingValue('defaultLayout', 'last')).toBe(true);
    expect(isSettingValue('defaultLayout', 'subs')).toBe(true);
    expect(isSettingValue('layout', SETTING_DEFAULTS.layout)).toBe(true);
    expect(isSettingValue('layout', 'subs')).toBe(false);
    expect(
      isSettingValue('layout', { preview: [0.6, 1], streams: [0.5, 1] })
    ).toBe(false);
    expect(isSettingValue('theme', 1)).toBe(false);
  });

  it('migrates the last preset and its resized panels into one layout', () => {
    const settings = sanitizeSettings({
      lastLayout: 'subs',
      workspacePanelSizes: { subs: { columns: [0.34, 0.66], timeline: 0.25 } },
    });
    expect(settings.layout).toEqual({
      preview: [0.34, 0.75],
      subs: [0.66, 0.75],
      timeline: [1, 0.25],
    });
    expect(settings).not.toHaveProperty('lastLayout');
    expect(settings).not.toHaveProperty('workspacePanelSizes');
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
    expect(isSettingValue('recentFileLimit', 0)).toBe(true);
    expect(isSettingValue('recentFileLimit', -1)).toBe(false);
    expect(isSettingValue('recentFileLimit', 1.5)).toBe(false);
  });

  it('accepts a log threshold — a level, or off — for the log file', () => {
    expect(isSettingValue('fileLogLevel', 'off')).toBe(true);
    expect(isSettingValue('fileLogLevel', 'debug')).toBe(true);
    expect(isSettingValue('fileLogLevel', 'warn')).toBe(true);
    expect(isSettingValue('fileLogLevel', 'warning')).toBe(false);
    expect(isSettingValue('fileLogLevel', 2)).toBe(false);
  });

  it('requires real booleans for flags', () => {
    expect(isSettingValue('convertPreviewAudio', true)).toBe(true);
    expect(isSettingValue('convertPreviewAudio', 'off')).toBe(false);
  });

  it('accepts any string as a binary path — the probe validates it, not the store', () => {
    expect(isSettingValue('ffmpegPath', '')).toBe(true);
    expect(isSettingValue('ffmpegPath', '/opt/homebrew/bin/ffmpeg')).toBe(true);
    expect(isSettingValue('ffprobePath', 'relative/ffprobe')).toBe(true);
    expect(isSettingValue('ffprobePath', undefined)).toBe(false);
    expect(isSettingValue('ffprobePath', 42)).toBe(false);
  });
});

describe('sanitizeSettings', () => {
  it('migrates the Name streams checkbox to the equivalent naming mode', () => {
    expect(
      sanitizeSettings({ organizeNameStreams: true }).organizeNameStreams
    ).toBe('add-missing');
    expect(
      sanitizeSettings({ organizeNameStreams: false }).organizeNameStreams
    ).toBe('unchanged');
  });

  it('preserves a valid language order and filters legacy unflagged languages', () => {
    const order = ['en', 'ja', 'es'];
    expect(
      sanitizeSettings({ preferredLanguageOrder: order }).preferredLanguageOrder
    ).toEqual(order);
    expect(
      sanitizeSettings({ preferredLanguageOrder: ['en', 'ae', 'ja', 'es'] })
        .preferredLanguageOrder
    ).toEqual(order);
  });

  it('returns the defaults for nothing, or for junk', () => {
    expect(sanitizeSettings(undefined)).toEqual(SETTING_DEFAULTS);
    expect(sanitizeSettings(null)).toEqual(SETTING_DEFAULTS);
    expect(sanitizeSettings('nope')).toEqual(SETTING_DEFAULTS);
    expect(sanitizeSettings([])).toEqual(SETTING_DEFAULTS);
  });

  it('migrates the old overlap warning checkbox and preserves dropdown values', () => {
    expect(sanitizeSettings({}).warnOverlappingCues).toBe('same-language');
    expect(
      sanitizeSettings({ warnOverlappingCues: true }).warnOverlappingCues
    ).toBe('always');
    expect(
      sanitizeSettings({ warnOverlappingCues: false }).warnOverlappingCues
    ).toBe('never');
    expect(
      sanitizeSettings({ warnOverlappingCues: 'same-language' })
        .warnOverlappingCues
    ).toBe('same-language');
    expect(isSettingValue('warnOverlappingCues', true)).toBe(false);
  });

  it('keeps valid values, replaces invalid ones, drops unknown keys', () => {
    const result = sanitizeSettings({
      theme: 'dark',
      shortJumpSpan: 0,
      defaultLayout: 'last',
      lastLayout: 'nowhere',
      ffmpegPath: '/opt/homebrew/bin/ffmpeg',
      ffprobePath: null,
      legacy: true,
    });
    expect(result).toEqual({
      ...SETTING_DEFAULTS,
      theme: 'dark',
      defaultLayout: 'last',
      ffmpegPath: '/opt/homebrew/bin/ffmpeg',
    });
    expect(result).not.toHaveProperty('legacy');
  });

  it('always returns a fresh object, never the defaults themselves', () => {
    expect(sanitizeSettings({})).not.toBe(SETTING_DEFAULTS);
    expect(sanitizeSettings({})).toEqual(SETTING_DEFAULTS);
  });
});
