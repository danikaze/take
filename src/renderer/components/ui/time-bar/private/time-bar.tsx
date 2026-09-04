import { clsx } from 'clsx';
import { useState } from 'react';
import type { FC, PointerEvent } from 'react';

import type { Milliseconds } from '@shared/types';
import { formatTimecode } from '@shared/utils/format';

/** Props for {@link TimeBar}. */
export type TimeBarProps = {
  /** Total media duration. */
  duration: Milliseconds;
  /** Current playback position. */
  current: Milliseconds;
  /** Called with the target position while clicking/dragging along the bar. */
  onSeek?: (position: Milliseconds) => void;
  /** Disables seeking and dims the bar. */
  disabled?: boolean;
  /** Extra classes merged after the built-in ones (the outer wrapper). */
  className?: string;
};

/**
 * Seekable playback timeline: the played range is tinted and a playhead
 * marks the current position; click or drag anywhere to seek. Hovering shows
 * the timecode under the cursor in a tooltip bubble (arrow tracking the
 * cursor, the bubble clamped so it never pokes past the bar's ends).
 *
 * @param props - {@link TimeBarProps}.
 * @returns The rendered seek bar.
 * @example
 * ```tsx
 * <TimeBar duration={duration} current={position} onSeek={seekTo} />
 * ```
 */
export const TimeBar: FC<TimeBarProps> = ({
  duration,
  current,
  onSeek,
  disabled,
  className,
}) => {
  const [hoverRatio, setHoverRatio] = useState<number>();

  const fraction =
    duration > 0 ? Math.min(1, Math.max(0, current / duration)) : 0;
  const percent = `${fraction * 100}%`;

  /** The pointer's position along the bar, as a 0–1 ratio. */
  const ratioFromEvent = (event: PointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  };

  /**
   * Translates a pointer event's x position into a media timestamp and
   * forwards it to `onSeek`.
   *
   * @param event - The pointer event on the bar element.
   */
  const seekFromEvent = (event: PointerEvent<HTMLDivElement>): void => {
    if (!onSeek || disabled || duration <= 0) return;
    onSeek(ratioFromEvent(event) * duration);
  };

  const showHover = hoverRatio !== undefined && !disabled && duration > 0;

  return (
    <span className={clsx('relative block', className)}>
      <div
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={fraction * duration}
        aria-disabled={disabled}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          seekFromEvent(event);
        }}
        onPointerMove={(event) => {
          setHoverRatio(ratioFromEvent(event));
          if (event.buttons === 1) {
            seekFromEvent(event);
          }
        }}
        onPointerLeave={() => setHoverRatio(undefined)}
        className={clsx(
          'relative h-3 overflow-hidden rounded border border-line bg-app',
          disabled ? 'opacity-40' : 'cursor-pointer'
        )}
      >
        <div
          className="absolute inset-y-0 left-0 bg-accent-soft"
          style={{ width: percent }}
        />
        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent"
          style={{ left: percent }}
        />
      </div>
      {/* Hover preview: the bubble clamps to the bar's ends while the arrow
          keeps tracking the exact cursor position. */}
      {showHover && (
        <>
          <span
            style={{
              left: `clamp(2.75rem, ${hoverRatio * 100}%, calc(100% - 2.75rem))`,
            }}
            className={clsx(
              'pointer-events-none absolute bottom-full z-10 mb-1.5 -translate-x-1/2',
              'rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-app shadow-md'
            )}
          >
            {formatTimecode(hoverRatio * duration)}
          </span>
          <span
            aria-hidden
            style={{ left: `${hoverRatio * 100}%` }}
            className={clsx(
              'pointer-events-none absolute bottom-full z-10 mb-0.5',
              'size-2 -translate-x-1/2 rotate-45 bg-ink'
            )}
          />
        </>
      )}
    </span>
  );
};
