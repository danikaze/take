import { clsx } from 'clsx';
import type { FC } from 'react';

/** Props for {@link VolumeBar}. */
export type VolumeBarProps = {
  /** Volume percentage, 0–100 (clamped). */
  value: number;
  /** Draws a hollow track and thumb at the current level. */
  muted?: boolean;
  /** Called with the new volume while sliding. */
  onChange: (value: number) => void;
  /** Disables interaction and dims the control. */
  disabled?: boolean;
  /** Extra classes merged after the built-in ones. */
  className?: string;
};

/**
 * Compact volume slider for the transport bar — a custom-styled range input
 * whose track fill follows the current value.
 *
 * @param props - {@link VolumeBarProps}.
 * @returns The rendered slider element.
 */
export const VolumeBar: FC<VolumeBarProps> = ({
  value,
  muted,
  onChange,
  disabled,
  className,
}) => {
  const clamped = Math.min(100, Math.max(0, value));

  return (
    <input
      type="range"
      min={0}
      max={100}
      value={clamped}
      disabled={disabled}
      aria-label="Volume"
      onChange={(event) => onChange(Number(event.target.value))}
      onClick={(event) => {
        if (muted) onChange(Number(event.currentTarget.value));
      }}
      style={
        muted
          ? undefined
          : {
              background: `linear-gradient(to right, var(--color-ink-soft) ${clamped}%, var(--color-line-soft) ${clamped}%)`,
            }
      }
      className={clsx(
        'h-1.5 w-24 cursor-pointer appearance-none rounded-full outline-none',
        'disabled:cursor-not-allowed disabled:opacity-40',
        '[&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none',
        '[&::-webkit-slider-thumb]:rounded-full',
        muted
          ? 'bg-transparent ring-1 ring-ink-soft ring-inset [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-ink-soft [&::-webkit-slider-thumb]:bg-panel'
          : '[&::-webkit-slider-thumb]:bg-ink-soft hover:[&::-webkit-slider-thumb]:bg-ink',
        className
      )}
    />
  );
};
