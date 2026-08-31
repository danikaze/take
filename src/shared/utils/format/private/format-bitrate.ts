import type { BitsPerSecond } from '@shared/types';

/**
 * Formats a bit rate as kb/s below 1 Mb/s and Mb/s above (`320000` →
 * `320 kb/s`, `1500000` → `1.5 Mb/s`). 1000-based, as ffmpeg reports rates.
 *
 * @param bitrate - The bit rate to format, or `undefined` when absent.
 * @returns The formatted bit rate, or `''` when `bitrate` is `undefined`.
 */
export function formatBitrate(bitrate: BitsPerSecond | undefined): string {
  if (bitrate === undefined) return '';

  return bitrate >= 1_000_000
    ? `${(bitrate / 1_000_000).toFixed(1)} Mb/s`
    : `${Math.round(bitrate / 1000)} kb/s`;
}
