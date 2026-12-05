import { Field, Checkbox as HeadlessCheckbox, Label } from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Props for {@link Checkbox}. */
export type CheckboxProps = {
  /** Accessible name when the visible label is supplied by a separate row. */
  ariaLabel?: string;
  /** Whether the box is checked (controlled). */
  checked: boolean;
  /** Called with the next checked state when the user toggles the box. */
  onChange: (checked: boolean) => void;
  /**
   * Optional clickable label rendered next to the box — text, or inline
   * content such as an icon with its text (the box's accessible name is
   * its text content).
   */
  label?: ReactNode;
  /** Disables interaction and dims the control (and its label). */
  disabled?: boolean;
  /**
   * Extra classes. Applied to the wrapping field when `label` is set,
   * otherwise to the box itself.
   */
  className?: string;
};

/**
 * Custom-drawn controlled checkbox (headless-ui `Checkbox`), matching the
 * design tokens in both themes — never the native rendering.
 *
 * @param props - {@link CheckboxProps}.
 * @returns The rendered checkbox, wrapped in a labeled field when `label` is set.
 * @example
 * ```tsx
 * <Checkbox checked={follow} onChange={setFollow} label="Follow playback" />
 * ```
 */
export const Checkbox: FC<CheckboxProps> = ({
  ariaLabel,
  checked,
  onChange,
  label,
  disabled,
  className,
}) => {
  const box = (
    <HeadlessCheckbox
      aria-label={ariaLabel}
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      className={clsx(
        'group inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded border border-line bg-panel',
        'data-checked:border-accent data-checked:bg-accent',
        'data-focus:ring-2 data-focus:ring-accent/50',
        'data-disabled:cursor-not-allowed data-disabled:opacity-40',
        !label && className
      )}
    >
      <svg
        viewBox="0 0 12 12"
        fill="none"
        className="size-3 stroke-white stroke-2 opacity-0 group-data-checked:opacity-100"
      >
        <path d="M2 6.5 5 9l5-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </HeadlessCheckbox>
  );

  if (label === undefined) {
    return box;
  }

  return (
    <Field
      disabled={disabled}
      className={clsx('inline-flex items-center gap-2', className)}
    >
      {box}
      <Label className="inline-flex cursor-pointer items-center gap-1 text-sm text-ink data-disabled:cursor-not-allowed data-disabled:opacity-40">
        {label}
      </Label>
    </Field>
  );
};
