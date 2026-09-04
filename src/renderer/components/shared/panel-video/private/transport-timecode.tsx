import type { FC } from 'react';

import { usePlaybackPosition } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { Milliseconds } from '@shared/types';
import { formatTimecode } from '@shared/utils/format';

/** Props for {@link TransportTimecode}. */
type TransportTimecodeProps = {
  /** The playback clock to interpolate. */
  clock: PlaybackClock;
  /** Total media duration (the ` / total` half). */
  duration: Milliseconds;
  /** Classes for the span — the transport grid's slot placement. */
  className?: string;
};

/**
 * The transport's `current / total` timecode, live: interpolates the clock
 * per animation frame while playing. Its own component so each frame
 * re-renders only this span, never the rest of the panel.
 *
 * @param props - {@link TransportTimecodeProps}.
 * @returns The rendered timecode span.
 */
export const TransportTimecode: FC<TransportTimecodeProps> = ({
  clock,
  duration,
  className,
}) => {
  const current = usePlaybackPosition(clock, duration);
  return (
    <span className={className}>
      {formatTimecode(current)} / {formatTimecode(duration)}
    </span>
  );
};
