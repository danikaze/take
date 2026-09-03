import { clsx } from 'clsx';
import { useId, useState } from 'react';
import type { FC, ReactNode } from 'react';

/** Props for {@link Tooltip}. */
export type TooltipProps = {
  /** The bubble content (usually a short sentence). */
  content: ReactNode;
  /** Which side of the trigger the bubble appears on. Defaults to `top`. */
  side?: 'top' | 'bottom';
  /**
   * Horizontal alignment of the bubble relative to the trigger. Defaults to
   * `center`; use `start`/`end` when a centered bubble would clip against a
   * nearby container edge.
   */
  align?: 'center' | 'start' | 'end';
  /** Extra classes for the wrapping trigger span. */
  className?: string;
  /** The trigger element(s) the tooltip is attached to. */
  children: ReactNode;
};

/**
 * Hover/focus tooltip (headless-ui has no Tooltip primitive). Replaces the
 * native `title` attribute for consistent, theme-aware visuals.
 *
 * @param props - {@link TooltipProps}.
 * @returns The trigger wrapped in a span that shows the bubble on hover/focus.
 * @example
 * ```tsx
 * <Tooltip content="Video streams">
 *   <FilterChip selected={filter === 'video'}>
 *     <VideoStreamIcon size={14} />
 *   </FilterChip>
 * </Tooltip>
 * ```
 */
export const Tooltip: FC<TooltipProps> = ({
  content,
  side = 'top',
  align = 'center',
  className,
  children,
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <span
      className={clsx('relative inline-flex', className)}
      aria-describedby={open ? id : undefined}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span
          id={id}
          role="tooltip"
          className={clsx(
            'pointer-events-none absolute z-50 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-app shadow-md',
            side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            align === 'center' && 'left-1/2 -translate-x-1/2',
            align === 'start' && 'left-0',
            align === 'end' && 'right-0'
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
};
