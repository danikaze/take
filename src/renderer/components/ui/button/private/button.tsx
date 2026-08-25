import { Button as HeadlessButton } from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Visual style of a {@link Button}. */
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

/** Size preset of a {@link Button}. */
export type ButtonSize = 'sm' | 'md';

/** Props for {@link Button}. */
export type ButtonProps = {
  /**
   * Visual style: `primary` for the main action of a view, `secondary`
   * (default) for regular actions, `danger` for destructive ones, `ghost`
   * for low-emphasis inline actions.
   */
  variant?: ButtonVariant;
  /** Size preset. `md` (default) for regular use, `sm` for dense toolbars. */
  size?: ButtonSize;
  /** Native button type. Defaults to `button` (never submits forms by accident). */
  type?: 'button' | 'submit';
  /** Disables interaction and dims the button. */
  disabled?: boolean;
  /** Native tooltip text. Prefer the `Tooltip` component for user-facing hints. */
  title?: string;
  /** Extra classes merged after the built-in ones. */
  className?: string;
  /** Click handler. */
  onClick?: () => void;
  /** Button content (text, icons, or both). */
  children: ReactNode;
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border-accent bg-accent text-white data-hover:brightness-110 data-active:brightness-90',
  secondary: 'border-line bg-panel text-ink data-hover:border-ink-soft',
  danger: 'border-danger bg-transparent text-danger data-hover:bg-danger-soft',
  ghost:
    'border-transparent bg-transparent text-ink-soft data-hover:bg-line-soft data-hover:text-ink',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'gap-1 px-2 py-0.5 text-xs',
  md: 'gap-1.5 px-3 py-1.5 text-sm',
};

/**
 * The standard action button (headless-ui `Button` under the hood, so
 * hover/active/focus/disabled states come from `data-*` attributes).
 *
 * @param props - {@link ButtonProps}.
 * @returns The rendered button element.
 * @example
 * ```tsx
 * <Button variant="primary" size="sm" onClick={runJob}>
 *   Run now
 * </Button>
 * ```
 */
export const Button: FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  disabled,
  title,
  className,
  onClick,
  children,
}) => {
  return (
    <HeadlessButton
      type={type}
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={clsx(
        'inline-flex items-center justify-center rounded-md border font-medium whitespace-nowrap',
        'focus:outline-none data-focus:ring-2 data-focus:ring-accent/50',
        'data-disabled:cursor-not-allowed data-disabled:opacity-40',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
    >
      {children}
    </HeadlessButton>
  );
};
