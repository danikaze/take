import {
  API_CHANNEL_PREFIX,
  API_METHOD_NAMES,
  apiChannel,
  createApiBridge,
} from '../../src/shared/api';
import { describe, expect, it, vi } from 'vitest';

describe('apiChannel', () => {
  it('prefixes method names with the API channel prefix', () => {
    expect(apiChannel('ping')).toBe(`${API_CHANNEL_PREFIX}ping`);
    expect(apiChannel('getAppInfo')).toBe(`${API_CHANNEL_PREFIX}getAppInfo`);
  });
});

describe('API_METHOD_NAMES', () => {
  it('contains no duplicates', () => {
    expect(new Set(API_METHOD_NAMES).size).toBe(API_METHOD_NAMES.length);
  });
});

describe('createApiBridge', () => {
  it('exposes exactly the allowlisted methods', () => {
    const bridge = createApiBridge(vi.fn());
    expect(Object.keys(bridge).sort()).toEqual([...API_METHOD_NAMES].sort());
  });

  it('routes each call to its channel with the original arguments', async () => {
    const invoke = vi
      .fn()
      .mockResolvedValue({ echoed: 'hi', receivedAt: 'now' });
    const bridge = createApiBridge(invoke);

    await bridge.ping('hi');

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(apiChannel('ping'), 'hi');
  });

  it('returns the resolved value from the invoke function', async () => {
    const result = {
      echoed: 'round-trip',
      receivedAt: '2026-01-01T00:00:00.000Z',
    };
    const bridge = createApiBridge(vi.fn().mockResolvedValue(result));

    await expect(bridge.ping('round-trip')).resolves.toEqual(result);
  });
});
