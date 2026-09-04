import type { FC, ReactNode } from 'react';

import { Code } from '@renderer/components/ui/code';
import { Dialog } from '@renderer/components/ui/dialog';

/** What the user is about to do with the loaded file (see {@link DiscardChangesDialog}). */
export type DiscardChangesAction = 'open' | 'close';

/** Props for {@link DiscardChangesDialog}. */
export type DiscardChangesDialogProps = {
  /** Whether the dialog is shown (controlled). */
  open: boolean;
  /** What proceeds if the user confirms: opening other media, or closing. */
  action: DiscardChangesAction;
  /** Name of the loaded file — the one whose changes would be lost. */
  fileName: string;
  /**
   * Name of the file about to be opened. Omitted when it isn't known up
   * front (the demo file today, an OS-dialog pick later) or when closing.
   */
  nextFileName?: string;
  /** Whether the loaded file has staged stream changes (pending add/remove jobs). */
  hasStagedChanges: boolean;
  /** Whether the loaded file has unapplied subtitle edits. */
  hasUnsavedEdits: boolean;
  /** Called by the danger action: discard the changes and proceed. */
  onConfirm: () => void;
  /** Called by Cancel, Escape, a backdrop click, or the close button: nothing changes. */
  onCancel: () => void;
};

/**
 * What would be lost, in words (`staged stream changes and unsaved subtitle
 * edits`). Falls back to a generic phrase if neither flag is set — the
 * dialog shouldn't show then, but the copy must never read as empty.
 */
function describeChanges(
  hasStagedChanges: boolean,
  hasUnsavedEdits: boolean
): string {
  const parts: string[] = [];
  if (hasStagedChanges) {
    parts.push('staged stream changes');
  }
  if (hasUnsavedEdits) {
    parts.push('unsaved subtitle edits');
  }
  return parts.length > 0 ? parts.join(' and ') : 'unsaved changes';
}

/** The clause naming what proceeds on confirmation (`Opening episode-02.mkv`). */
function describeAction(
  action: DiscardChangesAction,
  nextFileName: string | undefined
): ReactNode {
  if (action === 'close') return 'Closing it';
  if (!nextFileName) return 'Opening another file';
  return (
    <>
      Opening <Code>{nextFileName}</Code>
    </>
  );
}

/**
 * The confirmation shown when opening other media or closing would lose the
 * loaded file's unsaved work: names the file (`ui/code`), what exactly is at
 * stake (staged stream changes, unsaved subtitle edits, or both), and what
 * proceeds if confirmed. Cancel — or any other dismissal — changes nothing.
 * Purely presentational: the app shell drives it from the workspace state's
 * pending media request.
 *
 * @param props - {@link DiscardChangesDialogProps}.
 * @returns The rendered dialog, or `null` while closed.
 * @example
 * ```tsx
 * <DiscardChangesDialog
 *   open={request !== undefined}
 *   action="open"
 *   fileName="sample.mkv"
 *   nextFileName="episode-02.mkv"
 *   hasStagedChanges
 *   hasUnsavedEdits={false}
 *   onConfirm={confirm}
 *   onCancel={cancel}
 * />
 * ```
 */
export const DiscardChangesDialog: FC<DiscardChangesDialogProps> = ({
  open,
  action,
  fileName,
  nextFileName,
  hasStagedChanges,
  hasUnsavedEdits,
  onConfirm,
  onCancel,
}) => {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="Discard unsaved changes?"
      actions={[
        { label: 'Cancel', onClick: onCancel },
        {
          label: `Discard and ${action}`,
          onClick: onConfirm,
          type: 'danger',
        },
      ]}
    >
      <p className="text-sm">
        <Code>{fileName}</Code> has{' '}
        {describeChanges(hasStagedChanges, hasUnsavedEdits)}.{' '}
        {describeAction(action, nextFileName)} will discard them.
      </p>
    </Dialog>
  );
};
