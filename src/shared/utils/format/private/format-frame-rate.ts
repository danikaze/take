import type { FramesPerSecond } from '@shared/types';

/**
 * Formats a video frame rate (`23.976` → `23.976 fps`).
 *
 * @param frameRate - The frame rate to format, or `undefined` when absent.
 * @returns The formatted frame rate, or `''` when `frameRate` is `undefined`.
 */
export function formatFrameRate(
  frameRate: FramesPerSecond | undefined
): string {
  if (frameRate === undefined) return '';

  return `${frameRate} fps`;
}
