import { memo, useEffect, useMemo } from 'react';

import { Button } from '@renderer/components/ui/button';
import { GoToBeginningIcon, GoToEndIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { cueTimingSource } from '@renderer/shared/cue-identity';
import {
  playbackPositionAt,
  usePlaybackPosition,
} from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

export type RegisterCueNavigation = (
  navigate: (direction: -1 | 1) => void
) => () => void;

type CueNavigationProps = {
  cues: readonly SubtitleCue[];
  secondaryCues?: readonly SubtitleCue[];
  clock: PlaybackClock;
  duration: Milliseconds;
  registerCueNavigation?: RegisterCueNavigation;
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

function targetAt(
  targets: readonly CueTarget[],
  position: Milliseconds,
  direction: -1 | 1
): CueTarget | undefined {
  const boundary = lowerBound(targets, position);
  if (direction < 0) return targets[boundary - 1];
  return targets[
    targets[boundary]?.start === position ? boundary + 1 : boundary
  ];
}

/** Cue navigation follows playback without updating the rest of the header. */
export const TimelineCueNavigation = memo(function TimelineCueNavigation({
  cues,
  secondaryCues,
  clock,
  duration,
  registerCueNavigation,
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
  useEffect(() => {
    if (!registerCueNavigation) return;
    return registerCueNavigation((direction) => {
      const livePosition = Math.min(
        Math.max(0, playbackPositionAt(clock, performance.now())),
        duration
      );
      const target = targetAt(targets, livePosition, direction);
      target?.select(target.index);
    });
  }, [clock, duration, registerCueNavigation, targets]);

  const previous = targetAt(targets, position, -1);
  const next = targetAt(targets, position, 1);

  return (
    <div className="flex flex-none items-center gap-1">
      <Tooltip content="Previous subtitle cue">
        <Button
          size="sm"
          square
          className="size-[23px]"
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
          className="size-[23px]"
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
