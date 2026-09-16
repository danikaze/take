import type { ApiEvents } from '@shared/api';

import { bridge } from './bridge';

/**
 * Subscribes to one push event from main (`window.appApi.events.on`, see
 * "Adding an API event" in AGENTS.md) — the typed listener receives the
 * payload only. Only state code calls it (the state domain that owns the
 * mirrored data writes its atoms from the listener); components never see
 * events.
 *
 * @example
 * ```ts
 * const stop = onApiEvent('jobs.changed', (job) => upsert(job));
 * ```
 */
export const onApiEvent: ApiEvents['on'] = (name, listener) =>
  bridge().events.on(name, listener);
