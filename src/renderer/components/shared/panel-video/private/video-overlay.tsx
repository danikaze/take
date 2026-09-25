import clsx from 'clsx';
import type { FC } from 'react';

import { SubtitleText } from '@renderer/components/ui/subtitle-text';
import { usePlaybackPosition } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

/** Props for {@link VideoOverlay}. */
type VideoOverlayProps = {
  /** The overlay track's cues (as edited). */
  cues: readonly SubtitleCue[];
  /** The playback clock to interpolate. */
  clock: PlaybackClock;
  /** Total media duration. */
  duration: Milliseconds;
};

/**
 * The subtitle overlay over the video: shows the cue covering the LIVE
 * playback position, interpolated per animation frame — cues appear and
 * disappear boundary-exact, with no polling granularity. Its own component
 * so each frame re-renders only this overlay, never the rest of the panel.
 *
 * @param props - {@link VideoOverlayProps}.
 * @returns The overlay span, or `null` while no cue covers the position.
 */
export const VideoOverlay: FC<VideoOverlayProps> = ({
  cues,
  clock,
  duration,
}) => {
  const position = usePlaybackPosition(clock, duration);
  const text = cues.find(
    (cue) => cue.start <= position && position < cue.end
  )?.text;

  if (text === undefined) return null;

  return (
    <span
      className={clsx(
        'absolute bottom-4 left-1/2 max-w-[85%] -translate-x-1/2 rounded',
        'bg-ink/80 px-2 py-0.5 text-center text-sm whitespace-pre-line text-panel'
      )}
    >
      <SubtitleText text={text} />
    </span>
  );
};
