import clsx from 'clsx';
import type { FC } from 'react';

import { SubtitleText } from '@renderer/components/ui/subtitle-text';
import { usePlaybackPosition } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { subtitleAlignment } from '@shared/utils/subtitle-markup';
import type { SubtitleAlignment } from '@shared/utils/subtitle-markup';

const ALIGNMENT_CLASSES: Record<SubtitleAlignment, string> = {
  1: 'bottom-4 left-4 items-start text-left',
  2: 'bottom-4 left-1/2 -translate-x-1/2 items-center text-center',
  3: 'right-4 bottom-4 items-end text-right',
  4: 'top-1/2 left-4 -translate-y-1/2 items-start text-left',
  5: 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 items-center text-center',
  6: 'top-1/2 right-4 -translate-y-1/2 items-end text-right',
  7: 'top-4 left-4 items-start text-left',
  8: 'top-4 left-1/2 -translate-x-1/2 items-center text-center',
  9: 'top-4 right-4 items-end text-right',
};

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
 * The subtitle overlay over the video: stacks all cues covering the LIVE
 * playback position, interpolated per animation frame — cues appear and
 * disappear boundary-exact, with no polling granularity. Its own component
 * so each frame re-renders only this overlay, never the rest of the panel.
 *
 * @param props - {@link VideoOverlayProps}.
 * @returns The aligned cue stacks, or `null` while no cue covers the position.
 */
export const VideoOverlay: FC<VideoOverlayProps> = ({
  cues,
  clock,
  duration,
}) => {
  const position = usePlaybackPosition(clock, duration);
  const stacks = new Map<
    SubtitleAlignment,
    { cue: SubtitleCue; index: number }[]
  >();
  cues.forEach((cue, index) => {
    if (position < cue.start || position >= cue.end) return;
    const alignment = subtitleAlignment(cue.text);
    const stack = stacks.get(alignment);
    if (stack) stack.push({ cue, index });
    else stacks.set(alignment, [{ cue, index }]);
  });

  if (stacks.size === 0) return null;

  return Array.from(stacks, ([alignment, stack]) => (
    <span
      key={alignment}
      className={clsx(
        'absolute flex w-max max-w-[85%] flex-col gap-0.5',
        ALIGNMENT_CLASSES[alignment]
      )}
    >
      {stack
        .toSorted((a, b) => a.cue.start - b.cue.start)
        .map(({ cue, index }) => (
          <SubtitleText
            key={index}
            text={cue.text}
            useCueFont
            className="rounded bg-ink/80 px-2 py-0.5 text-sm whitespace-pre-line text-panel"
          />
        ))}
    </span>
  ));
};
