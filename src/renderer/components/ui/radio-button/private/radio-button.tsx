import {
  Field,
  RadioGroup as HeadlessRadioGroup,
  Label,
  Radio,
} from '@headlessui/react';
import { clsx } from 'clsx';
import type { FC, JSX, ReactNode } from 'react';

/**
 * Props for {@link RadioGroup}.
 *
 * @typeParam T - Union of the values the group can hold.
 */
export type RadioGroupProps<T extends string> = {
  /** Currently selected value (controlled). */
  value: T;
  /** Called with the newly selected value. */
  onChange: (value: T) => void;
  /** Disables the whole group. */
  disabled?: boolean;
  /** Extra classes for the group container. */
  className?: string;
  /** The group's {@link RadioButton} children. */
  children: ReactNode;
};

/**
 * Container providing selection state to its {@link RadioButton} children
 * (headless-ui `RadioGroup`).
 *
 * @param props - {@link RadioGroupProps}.
 * @returns The rendered radio group container.
 * @example
 * ```tsx
 * <RadioGroup value={theme} onChange={setTheme}>
 *   <RadioButton value="light" label="Light" />
 *   <RadioButton value="dark" label="Dark" />
 * </RadioGroup>
 * ```
 */
export const RadioGroup = <T extends string>({
  value,
  onChange,
  disabled,
  className,
  children,
}: RadioGroupProps<T>): JSX.Element => {
  return (
    <HeadlessRadioGroup
      value={value}
      onChange={onChange}
      disabled={disabled}
      className={clsx('flex items-center gap-4', className)}
    >
      {children}
    </HeadlessRadioGroup>
  );
};

/** Props for {@link RadioButton}. */
export type RadioButtonProps = {
  /** The value this option represents inside its group. */
  value: string;
  /** Clickable label rendered next to the radio circle. */
  label: string;
  /** Disables this single option. */
  disabled?: boolean;
};

/**
 * One selectable option inside a {@link RadioGroup}; custom-drawn to match
 * the design tokens in both themes.
 *
 * @param props - {@link RadioButtonProps}.
 * @returns The rendered radio option with its label.
 */
export const RadioButton: FC<RadioButtonProps> = ({
  value,
  label,
  disabled,
}) => {
  return (
    <Field disabled={disabled} className="inline-flex items-center gap-2">
      <Radio
        value={value}
        disabled={disabled}
        className={clsx(
          'group inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-panel',
          'data-checked:border-accent data-checked:bg-accent',
          'data-focus:ring-2 data-focus:ring-accent/50',
          'data-disabled:cursor-not-allowed data-disabled:opacity-40'
        )}
      >
        <span className="size-1.5 rounded-full bg-white opacity-0 group-data-checked:opacity-100" />
      </Radio>
      <Label className="cursor-pointer text-sm text-ink data-disabled:cursor-not-allowed data-disabled:opacity-40">
        {label}
      </Label>
    </Field>
  );
};
