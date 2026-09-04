import { useCallback, useState } from 'react';
import type { FC } from 'react';

import { Dialog as DialogComponent, type DialogProps } from './dialog';

/**
 * Static configuration for {@link useDialog} — everything {@link DialogProps}
 * needs except `open`/`onClose`, which the hook manages internally.
 */
export type UseDialogOptions = Omit<DialogProps, 'open' | 'onClose'>;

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
 */
export function useDialog(options: UseDialogOptions): UseDialogResult {
  const [open, setOpen] = useState(false);

  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const DialogView = useCallback<FC>(
    () => <DialogComponent {...options} open={open} onClose={close} />,
    [options, open, close]
  );

  return { show, close, Dialog: DialogView };
}
