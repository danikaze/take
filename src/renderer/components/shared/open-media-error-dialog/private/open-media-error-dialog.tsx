import type { FC } from 'react';

import { Code } from '@renderer/components/ui/code';
import { Dialog } from '@renderer/components/ui/dialog';
import type { MediaOpenErrorKind } from '@shared/api';

/** Props for {@link OpenMediaErrorDialog}. */
export type OpenMediaErrorDialogProps = {
  /** Whether the dialog is shown (controlled). */
  open: boolean;
  /** Name of the file that could not be opened. */
  fileName: string;
  /**
   * Why it could not be opened — picks the explanation (the classified
   * `MediaOpenErrorKind` of `@shared/api`, main's kinds plus the renderer's
   * `no-path`).
   */
  kind: MediaOpenErrorKind;
  /** Called by OK, Escape, a backdrop click, or the close button. */
  onClose: () => void;
};

/**
 * The explanation per cause, in plain words — never the system message,
 * which belongs in a log. A record, so a new kind without copy fails to
 * typecheck.
 */
const CAUSE_COPY: Record<MediaOpenErrorKind, string> = {
  'no-path': 'It has no location on disk this app can read from.',
  'not-found': 'It could not be found — it may have been moved or deleted.',
  'not-a-file': 'It is not a file.',
  'unreadable':
    'It could not be read. Check that you have permission to read it.',
};

/**
 * The dialog shown when a media file could not be opened at all — the path
 * names nothing (moved, deleted), a folder, something unreadable, or a
 * dropped `File` with no file on disk behind it: names the file
 * (`ui/code`) and explains the cause. Dismissing changes nothing — the
 * previously loaded file, if any, is still there. Purely presentational:
 * the app shell drives it from the workspace state's open failure.
 *
 * @param props - {@link OpenMediaErrorDialogProps}.
 * @returns The rendered dialog, or `null` while closed.
 * @example
 * ```tsx
 * <OpenMediaErrorDialog
 *   open={failure !== undefined}
 *   fileName="episode-02.mkv"
 *   kind="not-found"
 *   onClose={dismiss}
 * />
 * ```
 */
export const OpenMediaErrorDialog: FC<OpenMediaErrorDialogProps> = ({
  open,
  fileName,
  kind,
  onClose,
}) => {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Could not open file"
      actions={[{ label: 'OK', onClick: ({ close }) => close() }]}
    >
      <p className="text-sm">
        <Code>{fileName}</Code> could not be opened. {CAUSE_COPY[kind]}
      </p>
    </Dialog>
  );
};
