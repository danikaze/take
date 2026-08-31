import type { Resolution } from '@shared/types';

/**
 * Formats a frame size as `width×height` (`[1920, 1080]` → `1920×1080`).
 *
 * @param resolution - The resolution to format, or `undefined` when absent.
 * @returns The formatted resolution, or `''` when `resolution` is `undefined`.
 */
export function formatResolution(resolution: Resolution | undefined): string {
  if (resolution === undefined) return '';

  return `${resolution[0]}×${resolution[1]}`;
}
