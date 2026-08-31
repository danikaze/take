import { clsx } from 'clsx';
import type { FC } from 'react';

import { DetailLine } from '@renderer/components/ui/detail-line';
import type { Bytes, Milliseconds } from '@shared/types';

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
  duration?: Milliseconds;
  /** File size; shown human-readable (e.g. `356 MB`). */
  size?: Bytes;
};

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
 * A file's name plus its details line (`container · duration · size`) — the
 * one way files are labeled across the app. The typed fields pass straight
 * to {@link DetailLine}, which owns their formatting and ordering; fields the
 * {@link FileDescriptor} omits are skipped, and with none present only the
 * name renders.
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
  return (
    <span className={clsx('inline-flex items-baseline gap-2', className)}>
      <b className="text-ink">{file.name}</b>
      <DetailLine
        details={{
          container: file.container,
          duration: file.duration,
          size: file.size,
        }}
      />
    </span>
  );
};
