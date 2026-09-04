import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

/**
 * Color scheme a {@link FilterChip} takes while selected: colored border +
 * soft background of the same hue, content in ink. Lets a chip match the
 * color of what it filters (e.g. the stream-type tag colors).
 */
export type FilterChipTone = 'accent' | 'ok' | 'warn' | 'danger';

/** The selected-state classes per {@link FilterChipTone}. */
const SELECTED_TONE_CLASSES: Record<FilterChipTone, string> = {
  accent: 'border-accent bg-accent-soft text-ink',
  ok: 'border-ok bg-ok-soft text-ink',
  warn: 'border-warn bg-warn-soft text-ink',
  danger: 'border-danger bg-danger-soft text-ink',
};

/** Props for {@link FilterChip}. */
export type FilterChipProps = {
  /** Whether this chip is the active filter. */
  selected?: boolean;
  /** Color scheme while selected ({@link FilterChipTone}). Defaults to `accent`. */
  tone?: FilterChipTone;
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
  tone = 'accent',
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
          ? SELECTED_TONE_CLASSES[tone]
          : 'border-line bg-panel text-ink-soft hover:enabled:border-ink-soft',
        className
      )}
    >
      {children}
    </button>
  );
};
