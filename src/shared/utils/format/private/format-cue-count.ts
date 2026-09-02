import { plural } from '@shared/utils/plural';

/**
 * Formats a subtitle cue count with its pluralized unit (`498` → `498 cues`,
 * `1` → `1 cue`).
 *
 * @param cueCount - The number of cues, or `undefined` when absent.
 * @returns The formatted count, or `''` when `cueCount` is `undefined`.
 */
export function formatCueCount(cueCount: number | undefined): string {
  if (cueCount === undefined) return '';

  return `${cueCount} ${plural(cueCount, 'cue', 'cues')}`;
}
