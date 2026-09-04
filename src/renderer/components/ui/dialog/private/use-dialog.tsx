import { useCallback, useState } from 'react';
import type { FC } from 'react';

import { Dialog as DialogComponent, type DialogProps } from './dialog';

/**
 * Static configuration for {@link useDialog} — everything {@link DialogProps}
 * needs except `open`/`onClose`, which the hook manages internally.
 */
export type UseDialogOptions = Omit<DialogProps, 'open' | 'onClose'> & {
  /**
   * Extra side effect run whenever the dialog closes, however it does — an
   * action's `close()`, the top-right close button, Escape, or a backdrop
   * click. Unlike an action's own `onClick`, this always runs regardless of
   * which path closed the dialog; use it for cleanup that must happen no
   * matter how the user dismisses it (e.g. resetting a screen that has
   * nothing left to show).
   */
  onClose?: () => void;
};

/** Return value of {@link useDialog}. */
export type UseDialogResult = {
  /** Opens the dialog. */
  show: () => void;
  /** Closes the dialog — the same effect as the user dismissing it. */
  close: () => void;
  /** The dialog element. Render it unconditionally; it's `null` while closed. */
  Dialog: FC;
};

/**
 * Wraps {@link Dialog} with its own `open` state, so callers don't need a
 * state variable in every component that shows one.
 *
 * @param options - {@link UseDialogOptions} — the dialog's content and
 *   actions, fixed for the lifetime of this hook call.
 * @returns {@link UseDialogResult}.
 * @example
 * ```tsx
 * const { show, Dialog } = useDialog({
 *   title: 'Discard pending job?',
 *   children: <p>Loading a new file resets the workspace.</p>,
 *   actions: [
 *     { label: 'Cancel', onClick: ({ close }) => close() },
 *     {
 *       label: 'Discard & continue',
 *       onClick: ({ close }) => { discard(); close(); },
 *       type: 'danger',
 *     },
 *   ],
 * });
 *
 * return (
 *   <>
 *     <Button onClick={show}>Open media…</Button>
 *     <Dialog />
 *   </>
 * );
 * ```
 * @example
 * Cleanup that must run on ANY dismissal, not just a named action:
 * ```tsx
 * const { show, Dialog } = useDialog({
 *   title: 'Playback error',
 *   onClose: closeFile, // runs for the X button and Escape too, not just OK
 *   children: <p>{fileName} could not be played.</p>,
 *   actions: [{ label: 'OK', onClick: ({ close }) => close() }],
 * });
 * ```
 */
export function useDialog(options: UseDialogOptions): UseDialogResult {
  const { onClose, ...dialogOptions } = options;
  const [open, setOpen] = useState(false);

  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    setOpen(false);
    onClose?.();
  }, [onClose]);

  const DialogView = useCallback<FC>(
    () => <DialogComponent {...dialogOptions} open={open} onClose={close} />,
    [dialogOptions, open, close]
  );

  return { show, close, Dialog: DialogView };
}
