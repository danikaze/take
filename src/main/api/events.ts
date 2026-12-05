import { BrowserWindow } from 'electron';

import { apiEventChannel } from '@shared/api';
import type { ApiEventName, AppApiEvents } from '@shared/api';

/**
 * Pushes one API event to every open window — the main→renderer direction
 * of the API (see "Adding an API event" in AGENTS.md). Each event travels on
 * its own channel, `apiEventChannel(name)` (`take:jobs.changed`), the same
 * per-name rule as the methods; the preload's `events.on` is the matching
 * `ipcRenderer.on`. Payloads must be structured-cloneable. State updates carry full
 * snapshots. Waveform reads can also send request-scoped batches.
 *
 * @typeParam K - The event name.
 * @param name - The namespaced event name (`jobs.changed`).
 * @param payload - The event's payload.
 * @example
 * ```ts
 * manager.on('changed', (job) => emitApiEvent('jobs.changed', job));
 * ```
 */
export function emitApiEvent<K extends ApiEventName>(
  name: K,
  payload: AppApiEvents[K]
): void {
  const channel = apiEventChannel(name);
  for (const window of BrowserWindow.getAllWindows()) {
    if (window.isDestroyed()) continue;
    window.webContents.send(channel, payload);
  }
}
