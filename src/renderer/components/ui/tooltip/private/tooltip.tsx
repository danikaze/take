import { clsx } from 'clsx';
import { useId, useState } from 'react';
import type { CSSProperties, FC, ReactNode, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';

/** Props for {@link Tooltip}. */
export type TooltipProps = {
  /** The bubble content (usually a short sentence). */
  content: ReactNode;
  /** Which side of the trigger the bubble appears on. Defaults to `top`. */
  side?: 'top' | 'bottom';
  /**
   * Where the bubble sits relative to the trigger's CENTER — the arrow
   * always points at that center; alignment moves the bubble, not the arrow
   * tip's target. `center` (default) centers the bubble on it; `start` grows
   * the bubble rightward, `end` leftward — use them when a centered bubble
   * would hang past a nearby window edge.
   */
  align?: 'center' | 'start' | 'end';
  /** Extra classes for the wrapping trigger span. */
  className?: string;
  /** Lets keyboard users focus the wrapper of a disabled control. */
  focusable?: boolean;
  /** The trigger element(s) the tooltip is attached to. */
  children: ReactNode;
};

/** Air between the trigger and the bubble's arrow tip, in pixels. */
const TRIGGER_GAP = 6;

/**
 * Distance from the bubble's start/end edge to the arrow's CENTER, in
 * pixels: the arrow's fixed corner inset (`left-2.5`/`right-2.5` → 10px)
 * plus half the `size-2` (8px) arrow. The anchor math offsets the bubble by
 * this much, so the corner-pinned arrow still points at the trigger's
 * center — keep it in sync with those classes.
 */
const ARROW_CENTER_INSET = 14;

/**
 * Hover/focus tooltip (headless-ui has no Tooltip primitive). Replaces the
 * native `title` attribute for consistent, theme-aware visuals. The bubble
 * renders through a portal into `document.body`, anchored to the trigger's
 * viewport rect — so no ancestor's `overflow` or stacking context can clip
 * or cover it — and carries a small arrow pointing at the trigger, placed on
 * the bubble edge that faces it (per `side`, shifted per `align`). The
 * bubble is as wide as its content up to `max-w-xs`, wrapping longer
 * content onto several lines.
 *
 * @param props - {@link TooltipProps}.
 * @returns The trigger wrapped in a span; while hovered/focused, the bubble
 *   renders into a body-level portal.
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
  focusable,
  children,
}) => {
  const [rect, setRect] = useState<DOMRect>();
  const id = useId();

  /** Opens the bubble, capturing the trigger's current viewport rect. */
  const show = (event: SyntheticEvent<HTMLSpanElement>): void => {
    setRect(event.currentTarget.getBoundingClientRect());
  };

  const hide = (): void => setRect(undefined);

  /**
   * The bubble's viewport anchor point; the translate classes below shift
   * the bubble off it (e.g. fully up for `top`, half left for `center`).
   * Horizontally everything is derived from the trigger's CENTER: `start`
   * and `end` offset the bubble by {@link ARROW_CENTER_INSET} so its
   * corner-pinned arrow points exactly at that center.
   */
  const anchor = (trigger: DOMRect): CSSProperties => {
    const centerX = trigger.left + trigger.width / 2;
    return {
      top:
        side === 'top'
          ? trigger.top - TRIGGER_GAP
          : trigger.bottom + TRIGGER_GAP,
      left:
        align === 'center'
          ? centerX
          : align === 'start'
            ? centerX - ARROW_CENTER_INSET
            : centerX + ARROW_CENTER_INSET,
    };
  };

  return (
    <span
      className={clsx('inline-flex', className)}
      tabIndex={focusable ? 0 : undefined}
      aria-describedby={rect ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {rect &&
        createPortal(
          <span
            id={id}
            role="tooltip"
            style={anchor(rect)}
            className={clsx(
              'pointer-events-none fixed z-50 rounded-md px-2 py-1',
              'bg-ink text-xs text-app shadow-md',
              // As wide as the content up to a readable measure (~50
              // characters), then wrapping onto more lines — a short hint
              // stays on one line, a long explanation never runs across the
              // screen; `text-pretty` avoids a lone word on the last line.
              'w-max max-w-xs text-pretty',
              side === 'top' && '-translate-y-full',
              align === 'center' && '-translate-x-1/2',
              align === 'end' && '-translate-x-full'
            )}
          >
            {content}
            {/* The arrow: a rotated square poking out of the edge that faces
                the trigger, horizontally tracking the alignment. */}
            <span
              aria-hidden
              className={clsx(
                'absolute size-2 rotate-45 bg-ink',
                side === 'top' ? '-bottom-1' : '-top-1',
                align === 'center' && 'left-1/2 -translate-x-1/2',
                align === 'start' && 'left-2.5',
                align === 'end' && 'right-2.5'
              )}
            />
          </span>,
          document.body
        )}
    </span>
  );
};
