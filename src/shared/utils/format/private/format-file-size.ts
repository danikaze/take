import type { Bytes } from '@shared/types';

/**
 * Formats a size in bytes as a human-readable string (`373293056` →
 * `356 MB`, `1503238554` → `1.4 GB`). 1024-based; one decimal below 10,
 * whole numbers from 10 up.
 *
 * @param size - The size to format, or `undefined` when absent.
 * @returns The formatted size, or `''` when `size` is `undefined`.
 */
export function formatFileSize(size: Bytes | undefined): string {
  if (size === undefined) return '';

  let value = size;
  let unitLabel = 'B';
  for (const unit of ['KB', 'MB', 'GB', 'TB']) {
    if (value < 1024) {
      break;
    }
    value /= 1024;
    unitLabel = unit;
  }
  const rounded =
    value >= 10 || Number.isInteger(value)
      ? Math.round(value)
      : value.toFixed(1);
  return `${rounded} ${unitLabel}`;
}
