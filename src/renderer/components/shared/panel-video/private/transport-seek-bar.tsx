import type { FC } from 'react';

import { TimeBar } from '@renderer/components/ui/time-bar';
import { usePlaybackPosition } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { Milliseconds } from '@shared/types';

/** Props for {@link TransportSeekBar}. */
type TransportSeekBarProps = {
  /** The playback clock to interpolate. */
  clock: PlaybackClock;
  /** Total media duration. */
  duration: Milliseconds;
  /** Called with the target position when seeking on the bar. */
  onSeek?: (position: Milliseconds) => void;
};

/**
 * The transport's seek bar, live: interpolates the clock per animation frame
 * while playing. Its own component so each frame re-renders only the bar,
 * never the rest of the panel.
 *
 * @param props - {@link TransportSeekBarProps}.
 * @returns The rendered time bar.
 */
export const TransportSeekBar: FC<TransportSeekBarProps> = ({
  clock,
  duration,
  onSeek,
}) => {
  const current = usePlaybackPosition(clock, duration);
  return <TimeBar duration={duration} current={current} onSeek={onSeek} />;
};
