import { clsx } from 'clsx';
import { useState } from 'react';
import type { DragEvent, FC } from 'react';

import { Code } from '@renderer/components/ui/code';
import { useDialog } from '@renderer/components/ui/dialog';
import { OpenMediaIcon } from '@renderer/components/ui/icons';
import { isVideoFileName } from '@shared/utils/video-file';

/** Props for {@link WorkspaceDropZone}. */
export type WorkspaceDropZoneProps = {
  /**
   * Called by a click anywhere in the zone (no file — the caller loads the
   * demo file), or by dropping a RECOGNIZED video file on it (see
   * `isVideoFileName` — an unrecognized drop is rejected right here with a
   * dialog and never reaches the caller, so the workspace never flips into
   * a "loaded" state for a file it can't actually play). No ffmpeg/ffprobe
   * involved — the caller backs the Preview's `<video>` element with it
   * (see `loadRealMedia`); the OS-level open dialog for the click path is
   * still deferred to the real file API, step 5.
   */
  onOpen: (file?: File) => void;
};

/**
 * The Workspace's empty state: the WHOLE area is the target — clicking
 * anywhere or dropping a file opens media (wireframe note 4). Clicking loads
 * the demo file (the real OS open dialog needs main-process IPC, deferred to
 * step 5); dropping a recognized video file forwards it to the caller
 * (`loadRealMedia`). Dropping anything else (image, archive, document, …) is
 * rejected right here with a dialog naming the file — the caller's `onOpen`
 * never runs for it. The wireframe's "Recent files" list stays out until
 * that feature exists (the Settings/About policy).
 *
 * @param props - {@link WorkspaceDropZoneProps}.
 * @returns The rendered drop zone.
 */
export const WorkspaceDropZone: FC<WorkspaceDropZoneProps> = ({ onOpen }) => {
  const [rejectedName, setRejectedName] = useState<string>();
  const { show, Dialog } = useDialog({
    title: 'Unsupported file',
    children: rejectedName && (
      <p>
        <Code>{rejectedName}</Code> is not a supported video file. Try{' '}
        <Code>.mp4</Code>, <Code>.mkv</Code>, <Code>.mov</Code>,{' '}
        <Code>.webm</Code>, or a similar video format.
      </p>
    ),
    actions: [{ label: 'OK', onClick: ({ close }) => close() }],
  });

  /** Accepts the drop (the browser rejects it without `preventDefault`). */
  const allowDrop = (event: DragEvent): void => {
    event.preventDefault();
  };

  const handleDrop = (event: DragEvent): void => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file && !isVideoFileName(file.name)) {
      setRejectedName(file.name);
      show();
      return;
    }
    onOpen(file);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => onOpen()}
        onDragOver={allowDrop}
        onDrop={handleDrop}
        className={clsx(
          'group m-2 flex flex-1 cursor-pointer items-center justify-center',
          'rounded-xl border-2 border-dashed border-line',
          'hover:border-accent hover:bg-accent/5'
        )}
      >
        <span
          className={clsx(
            'flex max-w-95 flex-col items-center gap-2 p-4',
            'text-center text-ink-soft group-hover:text-ink'
          )}
        >
          <OpenMediaIcon size={34} />
          <b>Drop a video here to start working</b>
          <span className="text-sm">
            — or click anywhere to open a file (.mp4, .mkv, …)
          </span>
        </span>
      </button>
      <Dialog />
    </>
  );
};
