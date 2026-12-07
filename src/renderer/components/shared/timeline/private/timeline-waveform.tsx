import { memo, useMemo } from 'react';
import type { FC } from 'react';

import type { MediaQueryErrorKind } from '@shared/api';
import type { Waveform } from '@shared/media';
import type { Milliseconds } from '@shared/types';

/**
 * Where the strip's waveform stands. Mirrors `state/workspace.ts`'s
 * `WaveformState` (shared components may not import state — AGENTS.md);
 * structural typing joins them at the workspace screen.
 */
export type TimelineWaveformState =
  | {
      /** Discriminant: the track is being decoded. */
      status: 'loading';
      /** Peaks decoded so far. */
      waveform?: Waveform;
    }
  | {
      /** Discriminant. */
      status: 'ready';
      /** The peaks to draw. */
      waveform: Waveform;
    }
  | {
      /** Discriminant. */
      status: 'failed';
      /** Why — shown as the placeholder's tooltip copy. */
      error: {
        /** The classified cause. */
        kind: MediaQueryErrorKind;
      };
    };

/** Props for {@link TimelineWaveform}. */
export type TimelineWaveformProps = {
  /** ID used to reuse the waveform path inside selected cue bars. */
  pathId: string;
  /** Timestamp at the window's left edge. */
  windowStart: Milliseconds;
  /** Width of the visible time window. */
  windowDuration: Milliseconds;
  /** The peaks to draw across the window. */
  waveform: Waveform;
  /** Scale both channels against the 99th percentile of the entire waveform. */
  normalize: boolean;
};

/**
 * Bars drawn across the window: each bar covers `windowDuration / BARS` of
 * media and shows the loudest bucket inside it. Fixed, so the density is
 * width-independent (`preserveAspectRatio="none"` stretches the bars to
 * the strip) and a frame's work stays bounded whatever the zoom.
 */
const BARS = 600;

/** Half the viewBox height — bars grow up to ±this around the middle. */
const HALF_HEIGHT = 32;

export const WAVEFORM_VIEW_BOX = `0 0 ${BARS} ${HALF_HEIGHT * 2}`;

/**
 * The loudest peak of `channel` among the buckets a bar covers — `0` past
 * the end of the peaks (the window can extend past the media).
 */
function barPeak(
  waveform: Waveform,
  channel: number,
  from: Milliseconds,
  to: Milliseconds
): number {
  const { channels, peaksPerSecond, peaks } = waveform;
  const buckets = peaks.length / channels;
  const first = Math.max(0, Math.floor((from / 1000) * peaksPerSecond));
  const last = Math.min(
    buckets - 1,
    Math.max(first, Math.ceil((to / 1000) * peaksPerSecond) - 1)
  );
  let max = 0;
  for (let bucket = first; bucket <= last; bucket++) {
    const peak = peaks[bucket * channels + channel] ?? 0;
    if (peak > max) {
      max = peak;
    }
  }
  return max;
}

/**
 * The timeline's waveform strip over REAL peaks (`media.readWaveform`): one
 * SVG path of {@link BARS} vertical bars, each the loudest bucket of the
 * media it covers. A mono waveform mirrors around the middle; a stereo one
 * draws the left channel upward and the right channel downward from it, so
 * the two halves read as the two channels (and as mono when they match).
 * Pure over its props: every pan, zoom or playhead follow re-derives the
 * bars from the same peaks.
 *
 * @param props - {@link TimelineWaveformProps}.
 * @returns The rendered waveform.
 */
export const TimelineWaveform: FC<TimelineWaveformProps> = memo(
  function TimelineWaveform({
    pathId,
    windowStart,
    windowDuration,
    waveform,
    normalize,
  }) {
    const fullScale = useMemo(() => {
      if (!normalize) return 255;
      // Peaks are bytes, so a histogram finds the percentile without sorting.
      const counts = new Uint32Array(256);
      for (const peak of waveform.peaks) {
        counts[peak] = counts[peak]! + 1;
      }
      const rank = Math.ceil(waveform.peaks.length * 0.99);
      let cumulative = 0;
      for (const [peak, count] of counts.entries()) {
        cumulative += count;
        if (cumulative >= rank) return peak || 255;
      }
      return 255;
    }, [normalize, waveform.peaks]);
    const amplitudePerUnit = (HALF_HEIGHT - 1) / fullScale;
    const bars: string[] = [];
    const barDuration = windowDuration / BARS;
    for (let bar = 0; bar < BARS; bar++) {
      const from = windowStart + bar * barDuration;
      const to = from + barDuration;
      const up =
        Math.min(barPeak(waveform, 0, from, to), fullScale) * amplitudePerUnit;
      const down =
        waveform.channels === 2
          ? Math.min(barPeak(waveform, 1, from, to), fullScale) *
            amplitudePerUnit
          : up;
      const top = HALF_HEIGHT - Math.max(0.5, up);
      const height = Math.max(0.5, up) + Math.max(0.5, down);
      bars.push(`M${bar + 0.2} ${top.toFixed(2)}h.6v${height.toFixed(2)}h-.6z`);
    }

    return (
      <svg
        aria-hidden
        viewBox={WAVEFORM_VIEW_BOX}
        preserveAspectRatio="none"
        className="h-full w-full fill-wave"
      >
        <path id={pathId} d={bars.join('')} />
      </svg>
    );
  }
);
