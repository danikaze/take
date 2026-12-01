import { memo, useMemo } from 'react';

import { Button } from '@renderer/components/ui/button';
import { GoToBeginningIcon, GoToEndIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { cueTimingSource } from '@renderer/shared/cue-identity';
import { usePlaybackPosition } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

type CueNavigationProps = {
  cues: readonly SubtitleCue[];
  secondaryCues?: readonly SubtitleCue[];
  clock: PlaybackClock;
  duration: Milliseconds;
  onSelectCue?: (index: number) => void;
  onSelectSecondaryCue?: (index: number) => void;
};

type CueTarget = {
  start: Milliseconds;
  index: number;
  select: (index: number) => void;
};

/** The first target whose start is at or after the playhead. */
function lowerBound(
  targets: readonly CueTarget[],
  position: Milliseconds
): number {
  let low = 0;
  let high = targets.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (targets[middle]!.start < position) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Cue navigation follows playback without updating the rest of the header. */
export const TimelineCueNavigation = memo(function TimelineCueNavigation({
  cues,
  secondaryCues,
  clock,
  duration,
  onSelectCue,
  onSelectSecondaryCue,
}: CueNavigationProps) {
  const position = usePlaybackPosition(clock, duration);
  const primaryTiming = cueTimingSource(cues);
  const secondaryTiming = secondaryCues && cueTimingSource(secondaryCues);
  const targets = useMemo(() => {
    const byStart = new Map<Milliseconds, CueTarget>();
    const collect = (
      lane?: readonly SubtitleCue[],
      select?: CueTarget['select']
    ): void => {
      if (!select) return;
      lane?.forEach(({ start }, index) => {
        if ((duration <= 0 || start <= duration) && !byStart.has(start)) {
          byStart.set(start, { start, index, select });
        }
      });
    };
    collect(primaryTiming, onSelectCue);
    collect(secondaryTiming, onSelectSecondaryCue);
    return [...byStart.values()].sort((a, b) => a.start - b.start);
  }, [
    primaryTiming,
    secondaryTiming,
    duration,
    onSelectCue,
    onSelectSecondaryCue,
  ]);
  const boundary = lowerBound(targets, position);
  const previous = targets[boundary - 1];
  const next =
    targets[boundary]?.start === position
      ? targets[boundary + 1]
      : targets[boundary];

  return (
    <div className="flex flex-none items-center gap-1">
      <Tooltip content="Previous subtitle cue">
        <Button
          size="sm"
          square
          ariaLabel="Previous subtitle cue"
          disabled={!previous}
          onClick={() => previous?.select(previous.index)}
        >
          <GoToBeginningIcon size={13} />
        </Button>
      </Tooltip>
      <Tooltip content="Next subtitle cue">
        <Button
          size="sm"
          square
          ariaLabel="Next subtitle cue"
          disabled={!next}
          onClick={() => next?.select(next.index)}
        >
          <GoToEndIcon size={13} />
        </Button>
      </Tooltip>
    </div>
  );
});
