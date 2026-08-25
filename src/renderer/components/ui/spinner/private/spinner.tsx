import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link Spinner}. */
export type SpinnerProps = {
  /** Rendered width and height, in pixels. Defaults to `18`. */
  size?: number;
  /** Extra classes (e.g. a text color — the spinner inherits it). */
  className?: string;
};

/**
 * Rotating activity indicator for in-flight work (analyzing a file,
 * waiting on a job).
 *
 * @param props - {@link SpinnerProps}.
 * @returns The rendered spinning SVG.
 */
export const Spinner: FC<SpinnerProps> = ({ size = 18, className }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      role="status"
      aria-label="Loading"
      className={clsx('animate-spin text-ink-soft', className)}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2.5"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
};
