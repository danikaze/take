import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link Badge}. */
export type BadgeProps = {
  /** The number to display. Zero or negative renders nothing. */
  count: number;
  /** Values above this render as `${max}+`. Defaults to `99`. */
  max?: number;
  /** Extra classes merged after the built-in ones. */
  className?: string;
};

/**
 * Small counter bubble (e.g. pending/running jobs on the nav rail).
 *
 * @param props - {@link BadgeProps}.
 * @returns The rendered bubble, or `null` when `count` is zero or negative.
 */
export const Badge: FC<BadgeProps> = ({ count, max = 99, className }) => {
  if (count <= 0) {
    return null;
  }

  return (
    <span
      className={clsx(
        'inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-white',
        className
      )}
    >
      {count > max ? `${max}+` : String(count)}
    </span>
  );
};
