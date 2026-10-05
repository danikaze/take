import { useRef, useState } from 'react';
import type { DragEvent, FC } from 'react';

import { Code } from '@renderer/components/ui/code';
import { useDialog } from '@renderer/components/ui/dialog';
import { log } from '@renderer/state/logs';
import { isVideoFileName } from '@shared/utils/video-file';

/** The drag-and-drop handlers {@link useFileDrop} returns — spread onto the target element. */
export type FileDropHandlers = {
  /** Counts the drag in (see `isDragOver`). */
  onDragEnter: (event: DragEvent) => void;
  /** Accepts the drop (the browser refuses it without `preventDefault`). */
  onDragOver: (event: DragEvent) => void;
  /** Counts the drag out. */
  onDragLeave: (event: DragEvent) => void;
  /** Gates the dropped file and opens it. */
  onDrop: (event: DragEvent) => void;
};

/** What {@link useFileDrop} returns. */
export type UseFileDropResult = {
  /** Spread onto the element that accepts drops. */
  dropHandlers: FileDropHandlers;
  /** Whether a FILE drag is currently over the target — drives the "drop here" highlight. */
  isDragOver: boolean;
  /**
   * The "Unsupported file" rejection dialog. Render it unconditionally next
   * to the target; it's `null` while closed.
   */
  UnsupportedFileDialog: FC;
};

/** Whether a drag carries files (rather than text, links, …). */
function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer.types.includes('Files');
}

/**
 * File drag-and-drop for a Workspace drop target — shared by the empty
 * state's drop zone and the loaded workspace, so both gate and react the
 * same way. Only drags carrying files count: `isDragOver` (for the
 * highlight) follows an enter/leave depth counter, since every child element
 * fires its own enter/leave pair while the pointer crosses it. A recognized
 * video file (`isVideoFileName` — a client-side extension allowlist, a
 * pre-filter for the obviously wrong, not authoritative: a corrupt or
 * undecodable file still only surfaces through the `<video>` element, see
 * `WorkspacePreview`) goes to `onOpen`; anything else is rejected right here
 * with a dialog naming it, and `onOpen` never runs for it — so the workspace
 * never asks about discarding changes for a file it couldn't open anyway.
 *
 * @param onOpen - Receives the accepted file (see `openDroppedFile` in
 *   `state/workspace.ts`, which resolves its OS path and opens it).
 * @returns {@link UseFileDropResult}.
 * @example
 * ```tsx
 * const { dropHandlers, isDragOver, UnsupportedFileDialog } =
 *   useFileDrop(openDroppedFile);
 * return (
 *   <section {...dropHandlers} className={clsx(isDragOver && 'border-accent')}>
 *     …
 *     <UnsupportedFileDialog />
 *   </section>
 * );
 * ```
 */
export function useFileDrop(onOpen: (file: File) => void): UseFileDropResult {
  const [isDragOver, setIsDragOver] = useState(false);
  const dragDepth = useRef(0);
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

  const onDragEnter = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setIsDragOver(true);
  };

  const onDragOver = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const onDragLeave = (event: DragEvent): void => {
    if (!hasFiles(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current > 0) return;
    setIsDragOver(false);
  };

  const onDrop = (event: DragEvent): void => {
    event.preventDefault();
    dragDepth.current = 0;
    setIsDragOver(false);
    const { files } = event.dataTransfer;
    const file = files[0];
    if (!file) return;
    if (files.length > 1) {
      log.debug(`${files.length} files dropped: only ${file.name} is used`);
    }
    if (!isVideoFileName(file.name)) {
      // Expected, and the user is told: a note, not a malfunction.
      log.info(`Rejected the dropped ${file.name}: not a supported video file`);
      setRejectedName(file.name);
      show();
      return;
    }
    onOpen(file);
  };

  return {
    dropHandlers: { onDragEnter, onDragOver, onDragLeave, onDrop },
    isDragOver,
    UnsupportedFileDialog: Dialog,
  };
}
