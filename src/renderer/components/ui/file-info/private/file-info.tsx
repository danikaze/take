import { clsx } from 'clsx';
import type { FC } from 'react';

import { DetailLine } from '@renderer/components/ui/detail-line';
import { Path } from '@renderer/components/ui/path';
import type { FileDescriptor } from '@shared/media';

/** Props for {@link FileInfo}. */
export type FileInfoProps = {
  /** The file to display ({@link FileDescriptor}). */
  file: FileDescriptor;
  /** Opens the directory containing the file. */
  onOpenFolder?: () => void;
  /** Side of the path action buttons where their tooltips open. */
  tooltipSide?: 'top' | 'bottom';
  /** Vertical alignment of the filename and its details. */
  align?: 'baseline' | 'center';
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
export const FileInfo: FC<FileInfoProps> = ({
  file,
  onOpenFolder,
  tooltipSide,
  align = 'baseline',
  className,
}) => {
  return (
    <span
      className={clsx(
        'inline-flex min-w-0 gap-2',
        align === 'center' ? 'items-center' : 'items-baseline',
        className
      )}
    >
      <Path
        path={file.path}
        label={file.name}
        onOpenFolder={onOpenFolder}
        tooltipSide={tooltipSide}
      />
      <DetailLine
        className="shrink-0 whitespace-nowrap"
        details={{
          container: file.container,
          duration: file.duration,
          size: file.size,
        }}
      />
    </span>
  );
};
