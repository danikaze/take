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

it('preserves main-process fields when healing settings', () => {
  warn.mockClear();
  const openSubtitles = {
    username: 'demo',
    password: 'ZW5jb2RlZA==',
    encrypted: false,
  };
  const windowBounds = { x: -200, y: 40, width: 980, height: 700 };
  const valid = { ...SETTING_DEFAULTS, openSubtitles, windowBounds };
  store.store = { ...valid, unexpected: true };

  expect(readSettings()).toEqual(SETTING_DEFAULTS);
  expect(store.store).toEqual(valid);
  expect(warn).not.toHaveBeenCalled();
});
