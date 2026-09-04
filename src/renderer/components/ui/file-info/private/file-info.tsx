import { clsx } from 'clsx';
import type { FC } from 'react';

import { Code } from '@renderer/components/ui/code';
import { DetailLine } from '@renderer/components/ui/detail-line';
import type { FileDescriptor } from '@renderer/shared/media';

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
      <Code>{file.name}</Code>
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
