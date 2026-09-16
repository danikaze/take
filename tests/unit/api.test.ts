import { describe, expect, it, vi } from 'vitest';

import {
  API_CHANNEL_PREFIX,
  API_EVENT_NAMES,
  API_METHOD_NAMES,
  apiChannel,
  apiEventChannel,
  createApiBridge,
  isApiEventName,
} from '@shared/api';
import type { ApiNamespaceName } from '@shared/api';

/**
 * A bridge over mocks: `listen` records the per-channel listeners the preload
 * would hand to `ipcRenderer.on`, and `emit` plays main's `webContents.send`.
 */
function createTestBridge(invoke = vi.fn()) {
  const subscriptions = new Map<string, Set<(payload: unknown) => void>>();
  const listen = vi.fn(
    (channel: string, listener: (payload: unknown) => void) => {
      const set = subscriptions.get(channel) ?? new Set();
      subscriptions.set(channel, set);
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    }
  );
  const bridge = createApiBridge(invoke, listen);
  const emit = (channel: string, payload: unknown): void => {
    for (const listener of subscriptions.get(channel) ?? []) listener(payload);
  };
  return { bridge, invoke, listen, emit };
}

describe('apiChannel', () => {
  it('builds namespaced channel names under the app-named prefix', () => {
    expect(API_CHANNEL_PREFIX).toBe('take:');
    expect(apiChannel('app', 'ping')).toBe('take:app.ping');
    expect(apiChannel('app', 'getInfo')).toBe(
      `${API_CHANNEL_PREFIX}app.getInfo`
    );
  });
});

describe('apiEventChannel', () => {
  it('follows the same rule as method channels', () => {
    expect(apiEventChannel('jobs.changed')).toBe('take:jobs.changed');
  });

  it('never collides with a method channel (handle and send would share the string)', () => {
    const methodChannels = new Set(
      Object.entries(API_METHOD_NAMES).flatMap(([namespace, methods]) =>
        methods.map((method) =>
          apiChannel(namespace as ApiNamespaceName, method)
        )
      )
    );
    for (const name of API_EVENT_NAMES) {
      expect(methodChannels.has(apiEventChannel(name))).toBe(false);
    }
  });
});

describe('API_METHOD_NAMES', () => {
  it('contains no duplicate methods within a namespace', () => {
    for (const methods of Object.values(API_METHOD_NAMES)) {
      expect(new Set(methods).size).toBe(methods.length);
    }
  });
});

describe('API_EVENT_NAMES', () => {
  it('contains no duplicates, each namespaced under a known namespace', () => {
    expect(new Set(API_EVENT_NAMES).size).toBe(API_EVENT_NAMES.length);
    for (const name of API_EVENT_NAMES) {
      const [namespace] = name.split('.');
      expect(Object.keys(API_METHOD_NAMES)).toContain(namespace);
    }
  });

  it('is what isApiEventName accepts', () => {
    for (const name of API_EVENT_NAMES) expect(isApiEventName(name)).toBe(true);
    expect(isApiEventName('jobs.exploded')).toBe(false);
    expect(isApiEventName(42)).toBe(false);
  });
});

describe('createApiBridge', () => {
  it('exposes exactly the allowlisted namespaces and methods, plus events', () => {
    const { bridge } = createTestBridge();
    const raw = bridge as unknown as Record<string, Record<string, unknown>>;

    expect(Object.keys(raw).sort()).toEqual(
      [...Object.keys(API_METHOD_NAMES), 'events'].sort()
    );
    for (const [namespace, methods] of Object.entries(API_METHOD_NAMES)) {
      expect(Object.keys(raw[namespace] ?? {}).sort()).toEqual(
        [...methods].sort()
      );
    }
    expect(Object.keys(raw['events'] ?? {})).toEqual(['on']);
  });

  it('routes each call to its namespaced channel with the original arguments', async () => {
    const { bridge, invoke } = createTestBridge(
      vi.fn().mockResolvedValue({ echoed: 'hi', receivedAt: 'now' })
    );

    await bridge.app.ping('hi');

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith(apiChannel('app', 'ping'), 'hi');
  });

  it('forwards every argument of a multi-argument method', async () => {
    const { bridge, invoke } = createTestBridge(
      vi.fn().mockResolvedValue(undefined)
    );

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
    const { bridge } = createTestBridge(vi.fn().mockResolvedValue(result));

    await expect(bridge.app.ping('round-trip')).resolves.toEqual(result);
  });

  describe('events', () => {
    it('subscribes to nothing until asked', () => {
      const { listen } = createTestBridge();
      expect(listen).not.toHaveBeenCalled();
    });

    it("subscribes a listener to that event's own channel, receiving payloads only", () => {
      const { bridge, listen, emit } = createTestBridge();
      const onChanged = vi.fn();
      const onRemoved = vi.fn();
      bridge.events.on('jobs.changed', onChanged);
      bridge.events.on('jobs.removed', onRemoved);

      expect(listen).toHaveBeenCalledWith(
        apiEventChannel('jobs.removed'),
        onRemoved
      );
      emit(apiEventChannel('jobs.removed'), { id: 'job-1' });

      expect(onRemoved).toHaveBeenCalledExactlyOnceWith({ id: 'job-1' });
      expect(onChanged).not.toHaveBeenCalled();
    });

    it('stops delivering after unsubscribe', () => {
      const { bridge, emit } = createTestBridge();
      const listener = vi.fn();
      const stop = bridge.events.on('jobs.removed', listener);

      emit(apiEventChannel('jobs.removed'), { id: 'a' });
      stop();
      emit(apiEventChannel('jobs.removed'), { id: 'b' });

      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('rejects a name outside the allowlist without touching any channel', () => {
      const { bridge, listen } = createTestBridge();
      const on = bridge.events.on as unknown as (
        name: string,
        listener: () => void
      ) => void;
      expect(() => on('jobs.exploded', vi.fn())).toThrow(/Unknown API event/);
      expect(listen).not.toHaveBeenCalled();
    });
  });
});
