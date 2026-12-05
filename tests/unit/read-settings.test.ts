import { expect, it, vi } from 'vitest';

import { readSettings } from '@main/settings';
import { SETTING_DEFAULTS } from '@shared/api';

const { store, warn } = vi.hoisted(() => ({
  store: { store: {} },
  warn: vi.fn(),
}));

vi.mock('@main/logs', () => ({ log: { warn } }));
vi.mock('../../src/main/settings/private/store', () => ({
  getStore: () => store,
}));

it('only warns and rewrites when the stored setting content changes', () => {
  const order = ['en', 'ja', 'es'];
  const valid = { ...SETTING_DEFAULTS, preferredLanguageOrder: order };
  store.store = valid;

  expect(readSettings().preferredLanguageOrder).toEqual(order);
  expect(warn).not.toHaveBeenCalled();
  expect(store.store).toBe(valid);

  store.store = { ...valid, preferredLanguageOrder: ['en', 'ae', 'ja', 'es'] };
  expect(readSettings().preferredLanguageOrder).toEqual(order);
  expect(warn).toHaveBeenCalledOnce();
  expect(store.store).toEqual(valid);
});

it('keeps the OpenSubtitles connection on disk while returning only public settings', () => {
  warn.mockClear();
  const openSubtitles = {
    username: 'demo',
    password: 'ZW5jb2RlZA==',
    encrypted: false,
  };
  store.store = { ...SETTING_DEFAULTS, openSubtitles, unexpected: true };

  expect(readSettings()).not.toHaveProperty('openSubtitles');
  expect(store.store).toEqual({ ...SETTING_DEFAULTS, openSubtitles });
  expect(warn).not.toHaveBeenCalled();
});
