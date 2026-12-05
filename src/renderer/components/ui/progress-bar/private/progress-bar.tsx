import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link ProgressBar}. */
export type ProgressBarProps = {
  ariaLabel?: string;
  /** Progress percentage, 0–100 (clamped). Ignored when `indeterminate`. */
  value?: number;
  /** Unknown total — renders a sliding bar instead of a fill. */
  indeterminate?: boolean;
  /** Extra classes merged after the built-in ones (e.g. a width). */
  className?: string;
};

/**
 * Horizontal progress bar for job progress; determinate (percentage fill)
 * or indeterminate (sliding animation).
 *
 * @param props - {@link ProgressBarProps}.
 * @returns The rendered progress bar with proper ARIA attributes.
 */
export const ProgressBar: FC<ProgressBarProps> = ({
  ariaLabel,
  value = 0,
  indeterminate,
  className,
}) => {
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : clamped}
      className={clsx(
        'h-2 overflow-hidden rounded-full border border-line-soft bg-app',
        className
      )}
    >
      <div
        className={clsx(
          'h-full rounded-full bg-accent transition-[width] duration-300',
          indeterminate && 'w-1/3 animate-indeterminate'
        )}
        style={indeterminate ? undefined : { width: `${clamped}%` }}
      />
    </div>
  );
};
