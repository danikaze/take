import { clsx } from 'clsx';
import type { FC } from 'react';

import type { SubtitleCue } from '@renderer/components/shared/cue-table';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import type { Milliseconds } from '@shared/types';
import { formatTimecode } from '@shared/utils/format';

/** Props for {@link Timeline}. */
export type TimelineProps = {
  /** All cues of the edited subtitle; only those inside the window render. */
  cues: readonly SubtitleCue[];
  /** Left edge of the visible time window. */
  windowStart: Milliseconds;
  /** Width of the visible time window. */
  windowDuration: Milliseconds;
  /** Playback position, marked with a vertical line when inside the window. */
  playhead?: Milliseconds;
  /** Index (into `cues`) of the selected cue block, if any. */
  selectedIndex?: number;
  /** Label of the waveform source shown in the header (e.g. `audio #1 (jpn)`). */
  waveformLabel?: string;
  /** Called with the cue index when a block is clicked. */
  onSelectCue?: (index: number) => void;
  /** Called by the header's zoom-in (narrower window) button. */
  onZoomIn?: () => void;
  /** Called by the header's zoom-out (wider window) button. */
  onZoomOut?: () => void;
};

/** Milliseconds between ruler ticks: aim for a readable ~6 ticks per window. */
function tickStep(windowDuration: Milliseconds): Milliseconds {
  const steps = [1000, 2000, 5000, 10_000, 30_000, 60_000];
  return steps.find((step) => windowDuration / step <= 8) ?? 120_000;
}

/**
 * The Timeline panel: each cue is a block positioned over time, selection
 * stays in sync with the cue table, and a playhead marks the playback
 * position. Presentational only — block drag-editing (start/end/move) arrives
 * with the subtitle-editing actions; the waveform is a placeholder strip.
 *
 * @param props - {@link TimelineProps}.
 * @returns The rendered panel.
 */
export const Timeline: FC<TimelineProps> = ({
  cues,
  windowStart,
  windowDuration,
  playhead,
  selectedIndex,
  waveformLabel,
  onSelectCue,
  onZoomIn,
  onZoomOut,
}) => {
  /** Horizontal position of a timestamp as a fraction of the window (0–1). */
  const fraction = (time: Milliseconds): number =>
    (time - windowStart) / windowDuration;

  const step = tickStep(windowDuration);
  const firstTick = Math.ceil(windowStart / step) * step;
  const ticks: Milliseconds[] = [];
  for (
    let tick = firstTick;
    tick <= windowStart + windowDuration;
    tick += step
  ) {
    ticks.push(tick);
  }

  const playheadFraction =
    playhead !== undefined ? fraction(playhead) : undefined;

  return (
    <Card
      title="Timeline"
      flush
      actions={
        <>
          <span className="text-[11px] text-ink-soft">zoom</span>
          <Button size="sm" title="Zoom out (wider window)" onClick={onZoomOut}>
            −
          </Button>
          <Button
            size="sm"
            title="Zoom in (narrower window)"
            onClick={onZoomIn}
          >
            +
          </Button>
          {waveformLabel && (
            <span className="text-[11px] text-ink-soft">
              waveform: {waveformLabel}
            </span>
          )}
        </>
      }
    >
      <div className="relative h-24 overflow-hidden select-none">
        {/* ruler */}
        <div className="absolute inset-x-0 top-0 h-4 border-b border-line-soft">
          {ticks.map((tick) => (
            <span
              key={tick}
              style={{ left: `${fraction(tick) * 100}%` }}
              className="absolute top-0 border-l border-line pl-1 font-mono text-[9px] whitespace-nowrap text-ink-soft"
            >
              {formatTimecode(tick)}
            </span>
          ))}
        </div>
        {/* waveform placeholder */}
        <div className="absolute inset-x-0 top-4 bottom-9 bg-line-soft/40" />
        {/* cue blocks */}
        <div className="absolute inset-x-0 bottom-1 h-7">
          {cues.map((cue, index) => {
            const left = fraction(cue.start);
            const right = fraction(cue.end);
            if (right < 0 || left > 1) {
              return null;
            }
            return (
              <button
                key={index}
                type="button"
                onClick={() => onSelectCue?.(index)}
                style={{
                  left: `${Math.max(0, left) * 100}%`,
                  width: `${(Math.min(1, right) - Math.max(0, left)) * 100}%`,
                }}
                className={clsx(
                  'absolute inset-y-0 overflow-hidden rounded border px-1 text-left text-[10px] whitespace-nowrap',
                  index === selectedIndex
                    ? 'border-accent bg-accent text-white'
                    : 'border-accent bg-accent-soft text-ink hover:brightness-105'
                )}
              >
                {cue.text}
              </button>
            );
          })}
        </div>
        {/* playhead */}
        {playheadFraction !== undefined &&
          playheadFraction >= 0 &&
          playheadFraction <= 1 && (
            <div
              style={{ left: `${playheadFraction * 100}%` }}
              className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-danger"
            />
          )}
      </div>
    </Card>
  );
};
