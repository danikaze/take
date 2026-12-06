import {
  Dialog as HeadlessDialog,
  DialogPanel,
  DialogTitle,
} from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { Button, type ButtonVariant } from '@renderer/components/ui/button';
import { CloseIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';

/** Width preset of a {@link Dialog}. */
export type DialogSize = 'sm' | 'md' | 'lg';

/**
 * Argument passed to a {@link DialogAction}'s `onClick` — lets the handler
 * close the dialog without capturing an outer `close`/`onClose` reference
 * (which, for a `useDialog`-managed dialog, isn't even assignable yet at the
 * point the `actions` array is written).
 */
export type DialogActionApi = {
  /** Closes the dialog — same effect as the close button, Escape, or a backdrop click. */
  close: () => void;
};

/** One action button rendered in a {@link Dialog}'s footer. */
export type DialogAction = {
  /** Button label. */
  label: ReactNode;
  /** Click handler. Extra args are ignored, so a plain `() => void` still works. */
  onClick: (api: DialogActionApi) => void;
  /** Visual style, per `ui/button`'s variants. Defaults to `secondary`. */
  type?: ButtonVariant;
};

/** Props for {@link Dialog}. */
export type DialogProps = {
  /** Whether the dialog is shown (controlled). */
  open: boolean;
  /** Called when the user dismisses the dialog (Escape, backdrop click, or the close button). */
  onClose: () => void;
  /** Heading rendered at the top of the panel. */
  title?: ReactNode;
  /** Action buttons, rendered right-aligned below the body. */
  actions?: readonly DialogAction[];
  /** Hides the top-right close button (wired to `onClose` when shown). Defaults to `false`. */
  hideCloseButton?: boolean;
  /** Width preset. Defaults to `md`. */
  size?: DialogSize;
  /** Extra classes for the dialog panel. */
  className?: string;
  /** Allows Workspace shortcuts while focus is on dialog controls. */
  allowWorkspaceShortcuts?: boolean;
  /** The dialog body. */
  children: ReactNode;
};

const SIZE_CLASSES: Record<DialogSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

/**
 * Centered dialog with a dimmed backdrop (headless-ui `Dialog`, so focus
 * trapping, Escape, and backdrop dismissal are handled). Renders `null`
 * while `open` is `false` instead of mounting hidden, so it's cheap to keep
 * in a tree unconditionally — see `useDialog` for a hook that manages the
 * `open` state for you.
 *
 * @param props - {@link DialogProps}.
 * @returns The rendered dialog (portal-mounted by headless-ui), or `null` when closed.
 * @example
 * ```tsx
 * <Dialog
 *   open={confirming}
 *   onClose={() => setConfirming(false)}
 *   title="Discard pending job?"
 *   actions={[
 *     { label: 'Cancel', onClick: ({ close }) => close() },
 *     {
 *       label: 'Discard & continue',
 *       onClick: ({ close }) => { discard(); close(); },
 *       type: 'danger',
 *     },
 *   ]}
 * >
 *   <p>Loading a new file resets the workspace.</p>
 * </Dialog>
 * ```
 */
export const Dialog: FC<DialogProps> = ({
  open,
  onClose,
  title,
  actions,
  hideCloseButton,
  size = 'md',
  className,
  allowWorkspaceShortcuts,
  children,
}) => {
  if (!open) return null;

  return (
    <HeadlessDialog
      open={open}
      onClose={onClose}
      className="relative z-50"
      data-workspace-shortcuts={allowWorkspaceShortcuts ? '' : undefined}
    >
      <div aria-hidden className="fixed inset-0 bg-black/45" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel
          className={clsx(
            'relative w-full rounded-xl border border-line bg-panel p-4 text-ink shadow-xl',
            SIZE_CLASSES[size],
            className
          )}
        >
          {!hideCloseButton && (
            <Tooltip content="Close" className="absolute top-2 right-2">
              <Button
                variant="ghost"
                size="sm"
                square
                ariaLabel="Close"
                onClick={onClose}
              >
                <CloseIcon size={13} />
              </Button>
            </Tooltip>
          )}
          {title !== undefined && (
            <DialogTitle className="mb-3 pr-6 text-base font-semibold">
              {title}
            </DialogTitle>
          )}
          {children}
          {actions !== undefined && actions.length > 0 && (
            <div className="mt-4 flex justify-end gap-2">
              {actions.map((action, index) => (
                <Button
                  key={index}
                  variant={action.type ?? 'secondary'}
                  onClick={() => action.onClick({ close: onClose })}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          )}
        </DialogPanel>
      </div>
    </HeadlessDialog>
  );
};
