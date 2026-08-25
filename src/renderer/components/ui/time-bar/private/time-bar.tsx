import { clsx } from 'clsx';
import type { FC, PointerEvent } from 'react';

/** Props for {@link TimeBar}. */
export type TimeBarProps = {
  /** Total media duration, in milliseconds. */
  durationMs: number;
  /** Current playback position, in milliseconds. */
  currentMs: number;
  /** Called with the target position while clicking/dragging along the bar. */
  onSeek?: (ms: number) => void;
  /** Disables seeking and dims the bar. */
  disabled?: boolean;
  /** Extra classes merged after the built-in ones. */
  className?: string;
};

/**
 * Seekable playback timeline: the played range is tinted and a playhead
 * marks the current position; click or drag anywhere to seek.
 *
 * @param props - {@link TimeBarProps}.
 * @returns The rendered seek bar.
 * @example
 * ```tsx
 * <TimeBar
 *   durationMs={duration}
 *   currentMs={position}
 *   onSeek={(ms) => player.seekTo(ms)}
 * />
 * ```
 */
export const TimeBar: FC<TimeBarProps> = ({
  durationMs,
  currentMs,
  onSeek,
  disabled,
  className,
}) => {
  const fraction =
    durationMs > 0 ? Math.min(1, Math.max(0, currentMs / durationMs)) : 0;
  const percent = `${fraction * 100}%`;

  /**
   * Translates a pointer event's x position into a media timestamp and
   * forwards it to `onSeek`.
   *
   * @param event - The pointer event on the bar element.
   */
  const seekFromEvent = (event: PointerEvent<HTMLDivElement>): void => {
    if (!onSeek || disabled || durationMs <= 0) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width)
    );
    onSeek(Math.round(ratio * durationMs));
  };

  return (
    <div
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={durationMs}
      aria-valuenow={Math.round(fraction * durationMs)}
      aria-disabled={disabled}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        seekFromEvent(event);
      }}
      onPointerMove={(event) => {
        if (event.buttons === 1) {
          seekFromEvent(event);
        }
      }}
      className={clsx(
        'relative h-3 overflow-hidden rounded border border-line bg-app',
        disabled ? 'opacity-40' : 'cursor-pointer',
        className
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
  );
};
