import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link Stepper}. */
export type StepperProps = {
  /** Current numeric value (controlled). */
  value: number;
  /** Called with the new value after a −/+ click (already clamped). */
  onChange: (value: number) => void;
  /** Amount added/subtracted per click. Defaults to `1`. */
  step?: number;
  /** Lower bound (inclusive). The − button disables at this value. */
  min?: number;
  /** Upper bound (inclusive). The + button disables at this value. */
  max?: number;
  /**
   * Renders the value for display.
   *
   * @example `(v) => `${v > 0 ? '+' : ''}${v} ms``
   */
  format?: (value: number) => string;
  /** Disables both buttons and dims the control. */
  disabled?: boolean;
  /** Native tooltip for the − button. */
  decrementTitle?: string;
  /** Native tooltip for the + button. */
  incrementTitle?: string;
  /** Extra classes for the outer container. */
  className?: string;
};

/**
 * Numeric −/+ stepper (subtitle offset, jump seconds, …).
 *
 * @param props - {@link StepperProps}.
 * @returns The rendered stepper control.
 * @example
 * ```tsx
 * <Stepper
 *   value={offsetMs}
 *   onChange={setOffsetMs}
 *   step={100}
 *   format={(v) => `${v > 0 ? '+' : ''}${v} ms`}
 * />
 * ```
 */
export const Stepper: FC<StepperProps> = ({
  value,
  onChange,
  step = 1,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  format = String,
  disabled,
  decrementTitle,
  incrementTitle,
  className,
}) => {
  /**
   * Restricts a candidate value to the configured bounds.
   *
   * @param next - The unclamped candidate value.
   * @returns The value limited to `[min, max]`.
   */
  const clamp = (next: number): number => Math.min(max, Math.max(min, next));

  const buttonClasses = clsx(
    'bg-app px-2 text-sm text-ink select-none',
    'hover:enabled:bg-line-soft disabled:cursor-not-allowed'
  );

  return (
    <span
      className={clsx(
        'inline-flex items-stretch overflow-hidden rounded-md border border-line bg-panel',
        disabled && 'opacity-40',
        className
      )}
    >
      <button
        type="button"
        title={decrementTitle}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - step))}
        className={clsx(buttonClasses, 'border-r border-line')}
      >
        −
      </button>
      <span className="flex min-w-18 items-center justify-center px-2 py-0.5 font-mono text-xs text-ink">
        {format(value)}
      </span>
      <button
        type="button"
        title={incrementTitle}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + step))}
        className={clsx(buttonClasses, 'border-l border-line')}
      >
        +
      </button>
    </span>
  );
};
