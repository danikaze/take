import type { FC } from 'react';

import type { Milliseconds } from '@shared/types';

/** Props for {@link TimelineWaveform}. */
export type TimelineWaveformProps = {
  /** Timestamp at the window's left edge. */
  windowStart: Milliseconds;
  /** Width of the visible time window. */
  windowDuration: Milliseconds;
  /** Varies the waveform per audio stream (the stream's container index). */
  seed: number;
};

/** Bars drawn across the window (bar width scales with the strip). */
const BARS = 300;

/** Half the viewBox height — bars mirror around it, growing up to ±this. */
const HALF_HEIGHT = 32;

/**
 * Deterministic pseudo-amplitude (0–1) of stream `seed` at `time` — summed
 * sines like the wireframe's canvas, but in the TIME domain, so every bar
 * stays glued to its timestamp while the window pans, zooms, or follows
 * playback. A placeholder until ffmpeg can supply real peaks (steps 4/5).
 *
 * @param time - The sampled timestamp.
 * @param seed - The audio stream's seed (its container index).
 * @returns The amplitude at `time`, 0–1.
 */
function amplitude(time: Milliseconds, seed: number): number {
  const t = time / 1000;
  return (
    Math.abs(
      Math.sin(t * 2.1 + seed * 5) * 0.55 +
        Math.sin(t * 0.53 + seed * 11) * 0.3 +
        Math.sin(t * 11.3 + seed * 17) * 0.25
    ) / 1.1
  );
}

/**
 * The timeline's waveform strip: one SVG path of {@link BARS} vertical bars
 * mirrored around the middle, sampled from {@link amplitude} across the
 * visible window. `preserveAspectRatio="none"` stretches the fixed-count
 * bars to whatever size the strip has, so the density is width-independent.
 *
 * @param props - {@link TimelineWaveformProps}.
 * @returns The rendered waveform.
 */
export const TimelineWaveform: FC<TimelineWaveformProps> = ({
  windowStart,
  windowDuration,
  seed,
}) => {
  const bars: string[] = [];
  for (let bar = 0; bar < BARS; bar++) {
    const time = windowStart + ((bar + 0.5) / BARS) * windowDuration;
    const half = Math.max(1, amplitude(time, seed) * (HALF_HEIGHT - 1));
    bars.push(
      `M${bar + 0.2} ${(HALF_HEIGHT - half).toFixed(2)}h.6v${(half * 2).toFixed(2)}h-.6z`
    );
  }

  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${BARS} ${HALF_HEIGHT * 2}`}
      preserveAspectRatio="none"
      className="h-full w-full"
    >
      <path className="fill-wave" d={bars.join('')} />
    </svg>
  );
};
