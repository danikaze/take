/**
 * Formats an ISO 8601 timestamp as its calendar date part
 * (`2026-09-01T12:30:00+02:00` → `2026-09-01`).
 *
 * @param timestamp - The ISO 8601 timestamp to format, or `undefined` when absent.
 * @returns The `YYYY-MM-DD` date part, or `''` when `timestamp` is `undefined`.
 */
export function formatIsoDate(timestamp: string | undefined): string {
  return timestamp?.slice(0, 10) ?? '';
}
