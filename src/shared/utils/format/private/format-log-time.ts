import type { Milliseconds } from '@shared/types';

/** Pads a number to `width` digits with leading zeros. */
function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

/**
 * Formats a log entry's time as the LOCAL clock time with milliseconds
 * (`14:03:27.123`) — what the Logs screen shows: its entries all belong to
 * the running launch, so the date would only repeat.
 *
 * @param time - Epoch milliseconds.
 * @returns `HH:MM:SS.mmm`, 24-hour, local time.
 */
export function formatLogTime(time: Milliseconds): string {
  const date = new Date(time);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

/**
 * Formats a log entry's time as the LOCAL date and clock time with
 * milliseconds (`2026-10-05 14:03:27.123`) — what each line of the log
 * file starts with, so a file read days later still dates every entry.
 *
 * @param time - Epoch milliseconds.
 * @returns `YYYY-MM-DD HH:MM:SS.mmm`, 24-hour, local time.
 */
export function formatLogTimestamp(time: Milliseconds): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${formatLogTime(time)}`;
}
