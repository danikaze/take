import type { Bytes, Seconds } from '../../../../../shared/types';
import { clsx } from 'clsx';
import type { FC } from 'react';

/**
 * A file described by structured metadata. The single source of truth for
 * "a file plus the data its details line is formatted from" — every component
 * that displays a file (top bar chip, status bar, …) accepts this type and
 * renders it through {@link FileInfo}, so the formatting is consistent
 * everywhere. All detail fields are optional: callers pass what they have,
 * and only that is shown.
 */
export type FileDescriptor = {
  /** File name, with or without a path (e.g. `sample.mkv`). */
  name: string;
  /** Container/format label (e.g. `mkv`, `matroska`). */
  container?: string;
  /** Media duration; shown as `m:ss` (or `h:mm:ss` from one hour up). */
  duration?: Seconds;
  /** File size; shown human-readable (e.g. `356 MB`). */
  size?: Bytes;
};

/** Formats a duration as `m:ss`, or `h:mm:ss` from one hour up. */
function formatDuration(duration: Seconds): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const seconds = Math.floor(duration % 60);
  const minutes = Math.floor(duration / 60) % 60;
  const hours = Math.floor(duration / 3600);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${minutes}:${pad(seconds)}`;
}

/**
 * Formats a size in bytes as a human-readable string (`356 MB`, `1.4 GB`).
 * 1024-based; one decimal below 10, whole numbers from 10 up.
 */
function formatFileSize(size: Bytes): string {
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

/** Props for {@link FileInfo}. */
export type FileInfoProps = {
  /** The file to display ({@link FileDescriptor}). */
  file: FileDescriptor;
  /**
   * Extra classes merged after the built-in ones (e.g. `font-mono` in the
   * status bar). Font size and family are inherited from the container.
   */
  className?: string;
};

/**
 * A file's name plus a details line (`container · duration · size`) formatted
 * from structured data — the one way files are labeled across the app. Detail
 * fields the {@link FileDescriptor} omits are skipped; with none present only
 * the name renders.
 *
 * @param props - {@link FileInfoProps}.
 * @returns The rendered file label.
 * @example
 * ```tsx
 * <FileInfo file={{ name: 'sample.mkv', container: 'mkv', size: 373293056 }} />
 * // → sample.mkv  mkv · 356 MB
 * ```
 */
export const FileInfo: FC<FileInfoProps> = ({ file, className }) => {
  const details = [
    file.container,
    file.duration !== undefined ? formatDuration(file.duration) : undefined,
    file.size !== undefined ? formatFileSize(file.size) : undefined,
  ]
    .filter((part): part is string => part !== undefined)
    .join(' · ');

  return (
    <span className={clsx('inline-flex items-baseline gap-2', className)}>
      <b className="text-ink">{file.name}</b>
      {details && <span className="text-ink-soft">{details}</span>}
    </span>
  );
};
