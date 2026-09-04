import { describe, expect, it, vi } from 'vitest';

import {
  API_CHANNEL_PREFIX,
  API_METHOD_NAMES,
  apiChannel,
  createApiBridge,
} from '@shared/api';

describe('apiChannel', () => {
  it('builds namespaced channel names under the API prefix', () => {
    expect(apiChannel('app', 'ping')).toBe(`${API_CHANNEL_PREFIX}app.ping`);
    expect(apiChannel('app', 'getInfo')).toBe(
      `${API_CHANNEL_PREFIX}app.getInfo`
    );
  });
});

describe('API_METHOD_NAMES', () => {
  it('contains no duplicate methods within a namespace', () => {
    for (const methods of Object.values(API_METHOD_NAMES)) {
      expect(new Set(methods).size).toBe(methods.length);
    }
  });
});

describe('createApiBridge', () => {
  it('exposes exactly the allowlisted namespaces and methods', () => {
    const bridge = createApiBridge(vi.fn()) as unknown as Record<
      string,
      Record<string, unknown>
    >;

    expect(Object.keys(bridge).sort()).toEqual(
      Object.keys(API_METHOD_NAMES).sort()
    );
    for (const [namespace, methods] of Object.entries(API_METHOD_NAMES)) {
      expect(Object.keys(bridge[namespace] ?? {}).sort()).toEqual(
        [...methods].sort()
      );
    }
  });

  it('routes each call to its namespaced channel with the original arguments', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValue({ echoed: 'hi', receivedAt: 'now' });
    const bridge = createApiBridge(invoke);

    await bridge.app.ping('hi');

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(apiChannel('app', 'ping'), 'hi');
  });

  it('forwards every argument of a multi-argument method', async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    const bridge = createApiBridge(invoke);

    await bridge.settings.set('theme', 'dark');

    expect(invoke).toHaveBeenCalledWith(
      apiChannel('settings', 'set'),
      'theme',
      'dark'
    );
  });

  it('returns the resolved value from the invoke function', async () => {
    const result = {
      echoed: 'round-trip',
      receivedAt: '2026-01-01T00:00:00.000Z',
    };
    const bridge = createApiBridge(vi.fn().mockResolvedValue(result));

    await expect(bridge.app.ping('round-trip')).resolves.toEqual(result);
  });
});
