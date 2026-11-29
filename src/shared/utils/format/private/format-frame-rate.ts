import type { FramesPerSecond } from '@shared/types';

const FRAME_RATE_FORMAT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
  roundingMode: 'trunc',
  useGrouping: false,
});

/**
 * Formats a video frame rate with up to two decimal places (`23.976` → `23.97 fps`).
 *
 * @param frameRate - The frame rate to format, or `undefined` when absent.
 * @returns The formatted frame rate, or `''` when `frameRate` is `undefined`.
 */
export function formatFrameRate(
  frameRate: FramesPerSecond | undefined
): string {
  if (frameRate === undefined) return '';

  return `${FRAME_RATE_FORMAT.format(frameRate)} fps`;
}
