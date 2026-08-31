import type { Seconds } from '@shared/types';

/**
 * Formats a short span of seconds compactly, trimming trailing zeros
 * (`2.1` → `2.1s`, `1.8000000000000114` → `1.8s`, `3` → `3s`) — used for cue
 * durations, where `m:ss` would be overkill.
 *
 * @param duration - The span to format, or `undefined` when absent.
 * @returns The formatted span, or `''` when `duration` is `undefined`.
 */
export function formatSecondsBrief(duration: Seconds | undefined): string {
  if (duration === undefined) {
    return '';
  }
  return `${Number(duration.toFixed(2))}s`;
}
