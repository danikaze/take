import { useEffect, useState } from 'react';

import type { Milliseconds } from '@shared/types';

/**
 * Renderer-wide playback-clock utilities. Playback position is deliberately
 * NOT streamed through props/atoms at all — nothing ticks or polls: state
 * exposes this stable anchor, changed only by play/pause/seek, and every
 * component that shows time (timecode, seek bar, timeline strip, the
 * subtitle overlay's current cue) interpolates it per animation frame via
 * {@link usePlaybackPosition} — cue boundaries are therefore frame-exact.
 * The only timer is state's one-shot end-of-playback stop at the known
 * remaining time (see `state/workspace.ts`).
 */

/**
 * A playback clock anchor: where playback was, and — while playing — when it
 * started moving from there. The live position derives as
 * `position + (performance.now() - startedAt)`.
 */
export type PlaybackClock = {
  /** Position when the anchor was taken (play/pause/seek/frame-step). */
  position: Milliseconds;
  /**
   * `performance.now()` timestamp of the anchor; present only while playback
   * runs. Absent = paused, and `position` IS the current position.
   */
  startedAt?: number;
};

/**
 * The clock's position at a point in time, unclamped: callers clamp against
 * their media duration ({@link usePlaybackPosition} does).
 *
 * @param clock - The anchor to interpolate.
 * @param now - The current `performance.now()` timestamp.
 * @returns The interpolated position (`clock.position` while paused).
 */
export function playbackPositionAt(
  clock: PlaybackClock,
  now: number
): Milliseconds {
  return clock.startedAt === undefined
    ? clock.position
    : clock.position + (now - clock.startedAt);
}

/** {@link playbackPositionAt}, clamped to the media's range. */
function clampedPositionAt(
  clock: PlaybackClock,
  now: number,
  duration: Milliseconds
): Milliseconds {
  return Math.min(Math.max(0, playbackPositionAt(clock, now)), duration);
}

/**
 * The live playback position for visibly animating UI: interpolates `clock`
 * on every animation frame while it is running (a `requestAnimationFrame`
 * loop, cancelled while paused and on unmount), clamped to `duration`. Call
 * it in the SMALLEST component that renders the moving value — each frame
 * re-renders that component's subtree.
 *
 * @param clock - The playback anchor (from `usePlayback().clock`).
 * @param duration - Total media duration, the clamp bound.
 * @returns The position as of the latest animation frame.
 */
export function usePlaybackPosition(
  clock: PlaybackClock,
  duration: Milliseconds
): Milliseconds {
  const [position, setPosition] = useState(() =>
    clampedPositionAt(clock, performance.now(), duration)
  );

  useEffect(() => {
    setPosition(clampedPositionAt(clock, performance.now(), duration));
    if (clock.startedAt === undefined) return;
    let frame: number;
    const tick = (): void => {
      setPosition(clampedPositionAt(clock, performance.now(), duration));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clock, duration]);

  return position;
}
