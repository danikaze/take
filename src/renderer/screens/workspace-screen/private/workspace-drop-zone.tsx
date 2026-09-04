import { clsx } from 'clsx';
import type { FC } from 'react';

import { OpenMediaIcon } from '@renderer/components/ui/icons';

import type { FileDropHandlers } from './use-file-drop';

/** Props for {@link WorkspaceDropZone}. */
export type WorkspaceDropZoneProps = {
  /**
   * Called by a click anywhere in the zone — the caller opens the demo file
   * (the OS open dialog for this path is deferred to the real file API,
   * step 5).
   */
  onClick: () => void;
  /**
   * The drag-and-drop handlers from `useFileDrop` — the screen owns the
   * hook (and its rejection dialog), so the loaded workspace and this zone
   * share one gate.
   */
  dropHandlers: FileDropHandlers;
  /** Whether a file drag is over the zone — highlights it like a hover. */
  isDragOver: boolean;
};

/**
 * The Workspace's empty state: the WHOLE area is the target — clicking
 * anywhere or dropping a file opens media (wireframe note 4). Purely
 * presentational: the click loads the demo file through `onClick`, and drops
 * are handled by the `useFileDrop` handlers the screen passes in (extension
 * gate + "Unsupported file" dialog live there). The wireframe's "Recent
 * files" list stays out until that feature exists (the Settings/About
 * policy).
 *
 * @param props - {@link WorkspaceDropZoneProps}.
 * @returns The rendered drop zone.
 */
export const WorkspaceDropZone: FC<WorkspaceDropZoneProps> = ({
  onClick,
  dropHandlers,
  isDragOver,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      {...dropHandlers}
      className={clsx(
        'group m-2 flex flex-1 cursor-pointer items-center justify-center',
        'rounded-xl border-2 border-dashed',
        'hover:border-accent hover:bg-accent/5',
        isDragOver ? 'border-accent bg-accent/5' : 'border-line'
      )}
    >
      <span
        className={clsx(
          'flex max-w-95 flex-col items-center gap-2 p-4',
          'text-center text-ink-soft group-hover:text-ink',
          isDragOver && 'text-ink'
        )}
      >
        <OpenMediaIcon size={34} />
        <b>Drop a video here to start working</b>
        <span className="text-sm">
          — or click anywhere to open a file (.mp4, .mkv, …)
        </span>
      </span>
    </button>
  );
};
