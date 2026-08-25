import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/** Props for {@link FilterChip}. */
export type FilterChipProps = {
  /** Whether this chip is the active filter. */
  selected?: boolean;
  /** Called when the chip is clicked. */
  onClick?: () => void;
  /** Disables interaction and dims the chip. */
  disabled?: boolean;
  /** Extra classes merged after the built-in ones. */
  className?: string;
  /** The chip content (short text or a single icon). */
  children: ReactNode;
};

/**
 * Pill-shaped toggle used for list filters (All / video / audio / subs).
 *
 * @param props - {@link FilterChipProps}.
 * @returns The rendered chip button.
 */
export const FilterChip: FC<FilterChipProps> = ({
  selected,
  onClick,
  disabled,
  className,
  children,
}) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={clsx(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap',
        'disabled:cursor-not-allowed disabled:opacity-40',
        selected
          ? 'border-accent bg-accent-soft text-ink'
          : 'border-line bg-panel text-ink-soft hover:enabled:border-ink-soft',
        className
      )}
    >
      {children}
    </button>
  );
};
