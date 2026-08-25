import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Width preset of a {@link Modal}. */
export type ModalSize = 'sm' | 'md' | 'lg';

/** Props for {@link Modal}. */
export type ModalProps = {
  /** Whether the dialog is shown (controlled). */
  open: boolean;
  /** Called when the user dismisses the dialog (Escape, backdrop click). */
  onClose: () => void;
  /** Heading rendered at the top of the panel. */
  title?: ReactNode;
  /** Action buttons, rendered right-aligned below the body. */
  footer?: ReactNode;
  /** Width preset. Defaults to `md`. */
  size?: ModalSize;
  /** Extra classes for the dialog panel. */
  className?: string;
  /** The dialog body. */
  children: ReactNode;
};

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
};

/**
 * Centered modal dialog with a dimmed backdrop (headless-ui `Dialog`, so
 * focus trapping, Escape, and backdrop dismissal are handled).
 *
 * @param props - {@link ModalProps}.
 * @returns The rendered dialog (portal-mounted by headless-ui).
 * @example
 * ```tsx
 * <Modal
 *   open={confirming}
 *   onClose={() => setConfirming(false)}
 *   title="Discard pending job?"
 *   footer={
 *     <>
 *       <Button onClick={() => setConfirming(false)}>Cancel</Button>
 *       <Button variant="danger" onClick={discard}>Discard</Button>
 *     </>
 *   }
 * >
 *   <p>Loading a new file resets the workspace.</p>
 * </Modal>
 * ```
 */
export const Modal: FC<ModalProps> = ({
  open,
  onClose,
  title,
  footer,
  size = 'md',
  className,
  children,
}) => {
  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <div aria-hidden className="fixed inset-0 bg-black/45" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel
          className={clsx(
            'w-full rounded-xl border border-line bg-panel p-4 text-ink shadow-xl',
            SIZE_CLASSES[size],
            className
          )}
        >
          {title !== undefined && (
            <DialogTitle className="mb-3 text-base font-semibold">
              {title}
            </DialogTitle>
          )}
          {children}
          {footer !== undefined && (
            <div className="mt-4 flex justify-end gap-2">{footer}</div>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
};
