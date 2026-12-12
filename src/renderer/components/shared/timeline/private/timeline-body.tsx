import { clsx } from 'clsx';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FC, PointerEvent, RefObject } from 'react';

import { SubtitleText } from '@renderer/components/ui/subtitle-text';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { cueKey, cueTimingSource } from '@renderer/shared/cue-identity';
import { createCueSnap, findLinkedCueEdges } from '@renderer/shared/cue-move';
import type {
  ChangeTimelineCue,
  CueDragMode,
  CueSelectionModifiers,
  CueMoveTarget,
  MoveCueGroup,
} from '@renderer/shared/cue-move';
import { usePlaybackPosition } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { CueLanguages } from '@renderer/shared/subtitle-cue-languages';
import type { MediaQueryErrorKind } from '@shared/api';
import type { SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { formatTimecode } from '@shared/utils/format';

import { TimelineWaveform, WAVEFORM_VIEW_BOX } from './timeline-waveform';
import type { TimelineWaveformState } from './timeline-waveform';

/**
 * How the strip divides its height below the ruler (a user setting):
 * - `split` — waveform and cue lane share it 50/50;
 * - `cues` — compact waveform, the cue lane takes the rest;
 * - `overlay` — the waveform fills everything and the cue blocks float on
 *   top of it (unselected blocks go slightly translucent so it shows
 *   through).
 */
export type TimelineLayout = 'split' | 'cues' | 'overlay';

/** The waveform's / cue lane's placement classes per {@link TimelineLayout}. */
const LAYOUT_CLASSES: Record<
  TimelineLayout,
  { waveform: string; lane: string }
> = {
  split: {
    waveform: 'min-h-0 flex-1 basis-0',
    lane: 'relative min-h-0 flex-1 basis-0',
  },
  cues: {
    waveform: 'h-11 flex-none',
    lane: 'relative min-h-0 flex-1',
  },
  overlay: {
    waveform: 'min-h-0 flex-1',
    lane: 'absolute inset-x-0 top-4 bottom-0',
  },
};

/** Props for {@link TimelineBody} — the clock/window slice of `Timeline`. */
export type TimelineBodyProps = {
  /** All cues; only those inside the window render. */
  cues: readonly SubtitleCue[];
  /** Cues in the lower lane when a second track is selected. */
  secondaryCues?: readonly SubtitleCue[];
  /** UI-only cue language rows for multilingual subtitle tracks. */
  cueLanguages?: CueLanguages;
  secondaryCueLanguages?: CueLanguages;
  /** Selects a cue in the lower lane. */
  onSelectSecondaryCue?: (
    index: number,
    modifiers?: CueSelectionModifiers,
    seekToStart?: boolean
  ) => void;
  /** Edits the times of a cue in the lower lane. */
  onChangeSecondaryCue?: ChangeTimelineCue;
  onMoveSecondaryCueGroup?: MoveCueGroup;
  /** The playback clock, interpolated per animation frame while playing. */
  clock: PlaybackClock;
  /** Total media duration (bounds the window). */
  duration: Milliseconds;
  /** Width of the visible time window. */
  windowDuration: Milliseconds;
  /**
   * Center of the window while the user wheel-panned away from the playhead;
   * `undefined` = follow the playhead. Owned by `Timeline` — its Center
   * button clears it, {@link TimelineBodyProps.onPan} moves it.
   */
  panCenter?: Milliseconds;
  /** Index (into `cues`) of the selected cue block, if any. */
  selectedIndex?: number;
  selectedIndices?: ReadonlySet<number>;
  /** Index of the selected cue in the lower lane, if any. */
  secondarySelectedIndex?: number;
  secondarySelectedIndices?: ReadonlySet<number>;
  /**
   * The selected audio track's waveform — drawn when ready, a pulsing
   * placeholder while loading, a flat lane with a note when failed; omitted
   * = no audio track (a flat lane).
   */
  waveform?: TimelineWaveformState;
  /** Scale completed waveforms to their 99th-percentile peak. */
  normalizeWaveform: boolean;
  /** How the strip divides its height (see {@link TimelineLayout}). */
  layout: TimelineLayout;
  /** Saved mode, inverted while Shift is held during a move. */
  snapCues: boolean;
  linkCueEdges: boolean;
  onSnapInvertedChange: (inverted: boolean) => void;
  /** Maximum distance for snapping moved cues to adjacent cue edges. */
  cueSnapThreshold?: Milliseconds;
  /** Maximum distance between edges when starting a linked resize. */
  cueLinkThreshold?: Milliseconds;
  /** Called with the new window center while wheel/trackpad-panning. */
  onPan?: (center: Milliseconds) => void;
  /**
   * Called with a window-duration multiplier while ⌘/Ctrl-scrolling (or
   * pinching) the strip: `< 1` narrows (zooms in), `> 1` widens (zooms out).
   * The caller clamps and applies it.
   */
  onZoomBy?: (factor: number) => void;
  /** Selects a cue. Drag and keyboard selection pass false to preserve playback position. */
  onSelectCue?: TimelineBodyProps['onSelectSecondaryCue'];
  /** Clears the selected cue on a background click. */
  onClearCueSelection?: () => void;
  /**
   * Called with a cue's new times while its block is dragged: the body moves
   * the whole cue (duration preserved), the left/right edge edits start/end
   * (the other bound preserved). Omit to disable drag-editing.
   */
  onChangeCue?: ChangeTimelineCue;
  onMoveCueGroup?: MoveCueGroup;
  /** Called with the timestamp under the pointer while clicking or dragging the ruler (seek/scrub). */
  onSeek?: (position: Milliseconds) => void;
};

/** Fraction of the window kept behind the playhead while following it. */
const PLAYHEAD_WINDOW_FRACTION = 0.35;

function clampWindowStart(
  start: Milliseconds,
  duration: Milliseconds,
  windowDuration: Milliseconds
): Milliseconds {
  return Math.min(Math.max(0, start), Math.max(0, duration - windowDuration));
}

/** Start of the window when it follows the playhead. */
export function followingWindowStart(
  playhead: Milliseconds,
  duration: Milliseconds,
  windowDuration: Milliseconds
): Milliseconds {
  return clampWindowStart(
    playhead - windowDuration * PLAYHEAD_WINDOW_FRACTION,
    duration,
    windowDuration
  );
}

/** Shortest a cue can get while an edge is dragged. */
const MIN_CUE_DURATION: Milliseconds = 200;

/** Dragged times snap to this grid, so drag edits stay tidy. */
const DRAG_SNAP: Milliseconds = 10;

/** Pointer travel (px) below which a block gesture stays a click. */
const DRAG_THRESHOLD = 3;

/** The failed waveform placeholder's tooltip per query error kind. */
const WAVEFORM_FAILURE_COPY: Record<MediaQueryErrorKind, string> = {
  'binary-unavailable':
    'ffmpeg is not available, so the audio could not be decoded',
  'not-found': 'The file could not be found anymore',
  'unreadable': 'The audio track could not be decoded',
  'timeout': 'Decoding the audio track took too long',
  'cancelled': 'Decoding the audio track was cancelled',
};

/** Wheel travel (px) over which a ⌘/Ctrl-scroll doubles/halves the window. */
const WHEEL_ZOOM_DOUBLING = 200;

/** Milliseconds between ruler ticks: aim for a readable ~6 ticks per window. */
function tickStep(windowDuration: Milliseconds): Milliseconds {
  const steps = [1000, 2000, 5000, 10_000, 30_000, 60_000];
  return steps.find((step) => windowDuration / step <= 8) ?? 120_000;
}

/** Gap between subtitle tracks and between overlapping cue rows. */
const CUE_LANE_GAP = 4;

/** One cue's row within its language lane, or within the whole track. */
type CueRow = {
  row: number;
  group: { count: number };
  lane: number;
  laneCount: number;
};

type IndexedCue = Pick<SubtitleCue, 'start' | 'end'> & { index: number };

/** Packs overlaps without crossing a language lane boundary. */
function packOverlapRows(
  cues: readonly IndexedCue[],
  lane: number,
  laneCount: number,
  placement: CueRow[]
): void {
  const ordered = cues.toSorted((a, b) => a.start - b.start);
  let rowEnds: Milliseconds[] = [];
  let group = { count: 0 };
  let groupEnd = -Infinity;

  for (const { start, end, index } of ordered) {
    if (start >= groupEnd) {
      rowEnds = [];
      group = { count: 0 };
      groupEnd = end;
    }
    const available = rowEnds.findIndex((rowEnd) => rowEnd <= start);
    const row = available === -1 ? rowEnds.length : available;
    rowEnds[row] = end;
    group.count = rowEnds.length;
    groupEnd = Math.max(groupEnd, end);
    // All cues in the group share its final row count.
    placement[index] = { row, group, lane, laneCount };
  }
}

/** Assigns fixed language lanes and puts unmatched cues in a bottom lane. */
function packCueRows(
  cues: readonly SubtitleCue[],
  languages?: CueLanguages
): CueRow[] {
  const placement: CueRow[] = [];
  const indexed = cues.map(({ start, end }, index) => ({ start, end, index }));
  if (!languages) {
    packOverlapRows(indexed, 0, 1, placement);
    return placement;
  }

  const byLanguage = new Map<string | undefined, IndexedCue[]>();
  for (const cue of indexed) {
    const language = languages.byCue[cue.index];
    const group = byLanguage.get(language);
    if (group) {
      group.push(cue);
    } else {
      byLanguage.set(language, [cue]);
    }
  }
  const order: (string | undefined)[] = [...languages.order];
  if (byLanguage.has(undefined)) {
    order.push(undefined);
  }
  order.forEach((language, lane) => {
    packOverlapRows(
      byLanguage.get(language) ?? [],
      lane,
      order.length,
      placement
    );
  });
  return placement;
}

/** One cue-block drag in flight (a ref — the dragged cue renders via props). */
type CueDrag = {
  /** The originating lane's handlers. */
  selectCue: TimelineBodyProps['onSelectCue'];
  changeCue: ChangeTimelineCue;
  /** Identity shared by all live updates from this pointer gesture. */
  gesture: object;
  /** What was grabbed: the body moves the cue, an edge resizes it. */
  mode: CueDragMode;
  group?: {
    targets: readonly CueMoveTarget[];
    move: MoveCueGroup;
    minShift: number;
    maxShift: number;
  };
  snap?: ReturnType<typeof createCueSnap>;
  /** Index of the dragged cue. */
  index: number;
  /** Pointer X when grabbed. */
  originX: number;
  deltaX: number;
  /** The cue as it was when grabbed — deltas apply to it, cumulatively. */
  cue: SubtitleCue;
  /** Pixels per millisecond when grabbed (constant: the window is pinned). */
  pxPerMs: number;
  /** Whether the pointer crossed {@link DRAG_THRESHOLD} (else it's a click). */
  moved: boolean;
  /** A cancelled gesture still owns the pointer until release. */
  cancelled: boolean;
};

/**
 * The Timeline's strip: ruler, waveform, cue blocks, playhead. Its own
 * component because the playhead is LIVE — the clock interpolates per
 * animation frame while playing (see `renderer/shared/playback`), and the
 * window follow derives from the same live position so the whole strip
 * scrolls smoothly with the playhead pinned — so each frame re-renders only
 * this strip, never the panel's card/header. Wheel/trackpad scrolling pans
 * the window away from the follow (`onPan`) — with ⌘/Ctrl held (or
 * pinching) it zooms instead (`onZoomBy`) — and dragging a block edits its
 * cue (`onChangeCue`).
 *
 * @param props - {@link TimelineBodyProps}.
 * @returns The rendered timeline strip.
 */
export const TimelineBody: FC<TimelineBodyProps> = ({
  cues,
  secondaryCues,
  cueLanguages,
  secondaryCueLanguages,
  onSelectSecondaryCue,
  onChangeSecondaryCue,
  onMoveSecondaryCueGroup,
  clock,
  duration,
  windowDuration,
  panCenter,
  selectedIndex,
  selectedIndices,
  secondarySelectedIndex,
  secondarySelectedIndices,
  waveform,
  normalizeWaveform,
  layout,
  snapCues,
  linkCueEdges,
  onSnapInvertedChange,
  cueSnapThreshold,
  cueLinkThreshold,
  onPan,
  onZoomBy,
  onSelectCue,
  onClearCueSelection,
  onChangeCue,
  onMoveCueGroup,
  onSeek,
}) => {
  const playhead = usePlaybackPosition(clock, duration);
  const primaryTiming = cueTimingSource(cues);
  const secondaryTiming = secondaryCues && cueTimingSource(secondaryCues);
  const primaryRows = useMemo(
    () => packCueRows(primaryTiming, cueLanguages),
    [primaryTiming, cueLanguages]
  );
  const secondaryRows = useMemo(
    () =>
      secondaryTiming
        ? packCueRows(secondaryTiming, secondaryCueLanguages)
        : [],
    [secondaryTiming, secondaryCueLanguages]
  );
  const stripRef = useRef<HTMLDivElement>(null);
  const waveformRef = useRef<HTMLDivElement>(null);
  const waveformPathId = useId();
  const dragRef = useRef<CueDrag | undefined>(undefined);
  const suppressClickRef = useRef(false);
  const cueGroupRef = useRef({
    cues,
    secondaryCues,
    selectedIndices,
    secondarySelectedIndices,
    onMoveCueGroup,
    onMoveSecondaryCueGroup,
  });
  useLayoutEffect(() => {
    cueGroupRef.current = {
      cues,
      secondaryCues,
      selectedIndices,
      secondarySelectedIndices,
      onMoveCueGroup,
      onMoveSecondaryCueGroup,
    };
  }, [
    cues,
    secondaryCues,
    selectedIndices,
    secondarySelectedIndices,
    onMoveCueGroup,
    onMoveSecondaryCueGroup,
  ]);

  /**
   * While a pointer gesture is active (ruler scrub or block drag), the
   * window is PINNED at its gesture-start origin: the cursor↔time mapping
   * must not move under the pointer (the playhead follow would re-center
   * the window after every seek — and mid-drag the dragged block would
   * ratchet away on its own). Cleared on release — the follow (or the
   * panned position) then resumes from wherever the gesture ended.
   */
  const [pinnedWindowStart, setPinnedWindowStart] = useState<Milliseconds>();

  const windowStart =
    pinnedWindowStart ??
    (panCenter !== undefined
      ? clampWindowStart(
          panCenter - windowDuration / 2,
          duration,
          windowDuration
        )
      : followingWindowStart(playhead, duration, windowDuration));

  /** Horizontal position relative to the window, with 0 and 1 at its edges. */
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

  const playheadFraction = fraction(playhead);

  /**
   * The strip's wheel/trackpad gestures, ignored mid-pointer-gesture
   * (pinned window):
   * - Plain scroll PANS the window — the dominant axis, mapped 1:1 (a wheel
   *   pixel moves the window one strip pixel). Panning detaches the window
   *   from the playhead follow; the parent keeps the panned center until
   *   its Center action clears it.
   * - ⌘/Ctrl-scroll ZOOMS, continuously: {@link WHEEL_ZOOM_DOUBLING} px of
   *   travel doubles (down) or halves (up) the window, anchored like the
   *   zoom buttons — the playhead while following, the window center while
   *   panned. macOS pinch arrives as a ctrl+wheel, so pinching zooms too.
   */
  const handleWheel = (event: WheelEvent): void => {
    if (pinnedWindowStart !== undefined) return;
    if (event.ctrlKey || event.metaKey) {
      if (!onZoomBy) return;
      event.preventDefault();
      onZoomBy(2 ** (event.deltaY / WHEEL_ZOOM_DOUBLING));
      return;
    }
    const width = stripRef.current?.clientWidth;
    if (!onPan || !width) return;
    event.preventDefault();
    const delta =
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.deltaY;
    const nextStart = clampWindowStart(
      windowStart + (delta / width) * windowDuration,
      duration,
      windowDuration
    );
    if (nextStart !== windowStart) onPan(nextStart + windowDuration / 2);
  };

  /**
   * React registers wheel listeners passively (their `preventDefault` can't
   * stop the scroll from also reaching a scrollable ancestor), so the wheel
   * handler attaches natively with `passive: false`; the ref re-points at
   * the latest render's closure so the mount-once listener never goes stale.
   */
  const handleWheelRef = useRef(handleWheel);
  useEffect(() => {
    handleWheelRef.current = handleWheel;
  });
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const listener = (event: WheelEvent): void => handleWheelRef.current(event);
    strip.addEventListener('wheel', listener, { passive: false });
    return () => strip.removeEventListener('wheel', listener);
  }, []);

  /** Seeks to the timestamp under a pointer event on the ruler. */
  const seekFromRuler = (event: PointerEvent<HTMLDivElement>): void => {
    if (!onSeek) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width)
    );
    onSeek(windowStart + ratio * windowDuration);
  };

  /**
   * Grabs a block: records the drag (mode from the grabbed part — an edge
   * handle or the body) and pins the window for the whole gesture. The
   * decision click-vs-drag is deferred until {@link DRAG_THRESHOLD}.
   */
  const beginBlockDrag = useCallback(
    (
      event: PointerEvent<HTMLButtonElement>,
      index: number,
      cue: SubtitleCue,
      selectCue: CueDrag['selectCue'],
      changeCue: CueDrag['changeCue'] | undefined,
      secondary: boolean
    ): void => {
      suppressClickRef.current = false;
      const width = stripRef.current?.clientWidth;
      if (!changeCue || event.button !== 0 || !width) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const handle = (event.target as HTMLElement).dataset.dragMode;
      const mode = handle === 'start' || handle === 'end' ? handle : 'move';
      const model = cueGroupRef.current;
      const move = secondary
        ? model.onMoveSecondaryCueGroup
        : model.onMoveCueGroup;
      const lane = secondary ? model.secondaryCues : model.cues;
      const otherLane = secondary ? model.cues : model.secondaryCues;
      let group: CueDrag['group'];
      const selection = secondary
        ? model.secondarySelectedIndices
        : model.selectedIndices;
      const keepSelection = selection?.has(index) ?? false;
      if (mode === 'move' && move && lane && selection?.has(index)) {
        const targets = [...selection].flatMap((index) => {
          const target = lane[index];
          return target
            ? [{ index, start: target.start, end: target.end }]
            : [];
        });
        group = {
          targets,
          move,
          minShift: targets.reduce(
            (limit, target) => Math.max(limit, -target.start),
            -Infinity
          ),
          maxShift:
            duration > 0
              ? targets.reduce(
                  (limit, target) =>
                    Math.min(limit, Math.max(0, duration - target.end)),
                  Infinity
                )
              : Infinity,
        };
      }
      const linked =
        mode !== 'move' &&
        linkCueEdges &&
        move &&
        lane &&
        cueLinkThreshold !== undefined
          ? findLinkedCueEdges(
              lane,
              index,
              mode,
              cueLinkThreshold,
              duration,
              MIN_CUE_DURATION
            )
          : undefined;
      if (linked && move) group = { ...linked, move };
      const draggedCue = { index, start: cue.start, end: cue.end };
      dragRef.current = {
        selectCue: keepSelection ? undefined : selectCue,
        changeCue,
        gesture: {},
        mode,
        group,
        snap:
          lane &&
          cueSnapThreshold !== undefined &&
          (!linked || otherLane?.length)
            ? createCueSnap(
                linked ? [] : lane,
                linked ? [draggedCue] : (group?.targets ?? [draggedCue]),
                cueSnapThreshold,
                mode,
                otherLane
              )
            : undefined,
        index,
        originX: event.clientX,
        deltaX: 0,
        cue,
        pxPerMs: width / windowDuration,
        moved: false,
        cancelled: false,
      };
      setPinnedWindowStart(windowStart);
    },
    [
      cueLinkThreshold,
      cueSnapThreshold,
      duration,
      linkCueEdges,
      windowDuration,
      windowStart,
    ]
  );

  /**
   * Applies the pointer's travel to the grabbed cue — snapped to
   * {@link DRAG_SNAP}, edges kept {@link MIN_CUE_DURATION} apart, everything
   * inside the media. The first real movement also selects the cue, so the
   * table and details strip track the drag live.
   */
  const applyBlockDrag = useCallback(
    (drag: CueDrag, shiftHeld: boolean): void => {
      const rawDelta = drag.deltaX / drag.pxPerMs;
      const delta = Math.round(rawDelta / DRAG_SNAP) * DRAG_SNAP;
      const snapInverted = shiftHeld && drag.snap !== undefined;
      onSnapInvertedChange(snapInverted);
      const snap = snapCues !== snapInverted ? drag.snap : undefined;
      if (drag.group) {
        const { targets, move, minShift, maxShift } = drag.group;
        const shift =
          snap?.(rawDelta, minShift, maxShift) ??
          Math.min(Math.max(delta, minShift), maxShift);
        move(targets, shift, drag.gesture);
        return;
      }
      let { start, end } = drag.cue;
      if (drag.mode === 'move') {
        const minShift = -start;
        const maxShift = duration - end;
        const shift =
          snap?.(rawDelta, minShift, maxShift) ??
          Math.min(Math.max(delta, minShift), maxShift);
        start += shift;
        end += shift;
      } else if (drag.mode === 'start') {
        const maxStart = end - MIN_CUE_DURATION;
        const shift = snap?.(rawDelta, -start, maxStart - start);
        start =
          shift === undefined
            ? Math.min(maxStart, Math.max(0, start + delta))
            : start + shift;
      } else {
        const minEnd = start + MIN_CUE_DURATION;
        const shift = snap?.(rawDelta, minEnd - end, duration - end);
        end =
          shift === undefined
            ? Math.max(minEnd, Math.min(duration, end + delta))
            : end + shift;
      }
      drag.changeCue(drag.index, { ...drag.cue, start, end }, drag.gesture);
    },
    [duration, onSnapInvertedChange, snapCues]
  );

  const moveBlockDrag = useCallback(
    (event: PointerEvent<HTMLButtonElement>): void => {
      const drag = dragRef.current;
      if (!drag || drag.cancelled || event.buttons !== 1) return;
      drag.deltaX = event.clientX - drag.originX;
      if (!drag.moved && Math.abs(drag.deltaX) < DRAG_THRESHOLD) return;
      if (!drag.moved) {
        drag.moved = true;
        drag.selectCue?.(drag.index, undefined, false);
      }
      applyBlockDrag(drag, event.shiftKey);
    },
    [applyBlockDrag]
  );

  useEffect(() => {
    const updateSnap = (event: KeyboardEvent): void => {
      const drag = dragRef.current;
      if (
        event.key !== 'Shift' ||
        event.repeat ||
        !drag?.moved ||
        drag.cancelled ||
        !drag.snap
      )
        return;
      applyBlockDrag(drag, event.shiftKey);
    };
    window.addEventListener('keydown', updateSnap);
    window.addEventListener('keyup', updateSnap);
    return () => {
      window.removeEventListener('keydown', updateSnap);
      window.removeEventListener('keyup', updateSnap);
    };
  }, [applyBlockDrag]);

  useEffect(() => {
    const cancelDrag = (event: KeyboardEvent | MouseEvent): void => {
      const drag = dragRef.current;
      if (!drag) return;
      event.preventDefault();
      event.stopPropagation();
      if (drag.cancelled) return;
      drag.cancelled = true;
      onSnapInvertedChange(false);
      if (!drag.moved) return;
      if (drag.group) drag.group.move(drag.group.targets, 0, drag.gesture);
      else drag.changeCue(drag.index, drag.cue, drag.gesture);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') cancelDrag(event);
    };
    const onMouseDown = (event: MouseEvent): void => {
      // Mouse events report the secondary press even while the primary is held.
      if (event.button === 2) cancelDrag(event);
    };
    const onContextMenu = (event: MouseEvent): void => {
      if (dragRef.current?.cancelled) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, [onSnapInvertedChange]);

  /**
   * Releases a block: un-pins the window; a real drag swallows the trailing
   * click so releasing a dragged cue does not seek.
   */
  const endBlockDrag = useCallback((): void => {
    if (!dragRef.current) return;
    suppressClickRef.current =
      dragRef.current.moved || dragRef.current.cancelled;
    dragRef.current = undefined;
    onSnapInvertedChange(false);
    setPinnedWindowStart(undefined);
  }, [onSnapInvertedChange]);

  const peaks = waveform?.status === 'failed' ? undefined : waveform?.waveform;
  const overlayWaveformId =
    layout === 'overlay' && peaks ? waveformPathId : undefined;

  return (
    // The strip fills the panel body (min-h keeps it usable where the parent
    // doesn't constrain it, e.g. Storybook docs); below the ruler, the
    // waveform and the cue lane arrange per `layout` (a user setting — see
    // TimelineLayout and LAYOUT_CLASSES).
    <div
      ref={stripRef}
      className="relative flex min-h-24 flex-1 flex-col overflow-hidden select-none"
    >
      {/* ruler — a seek surface like the preview's bar: click to jump,
          drag (pointer captured) to scrub. The window is pinned for the
          whole gesture, so the mapping stays as precise as the preview
          bar's; scrubbing past the visible window means releasing and
          dragging again (or zooming out). */}
      <div
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setPinnedWindowStart(windowStart);
          seekFromRuler(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) {
            seekFromRuler(event);
          }
        }}
        onPointerUp={() => setPinnedWindowStart(undefined)}
        onPointerCancel={() => setPinnedWindowStart(undefined)}
        className={clsx(
          'relative h-4 flex-none border-b border-line-soft',
          onSeek && 'cursor-pointer'
        )}
      >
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
      <div
        ref={waveformRef}
        className={clsx(
          'relative bg-line-soft/40',
          LAYOUT_CLASSES[layout].waveform,
          waveform?.status === 'loading' &&
            !waveform.waveform &&
            'animate-pulse'
        )}
      >
        {peaks ? (
          <TimelineWaveform
            pathId={waveformPathId}
            windowStart={windowStart}
            windowDuration={windowDuration}
            waveform={peaks}
            normalize={normalizeWaveform && waveform?.status === 'ready'}
          />
        ) : (
          <span className="absolute inset-x-0 top-1/2 border-t border-line-soft" />
        )}
        {waveform?.status === 'loading' && (
          <span className="absolute top-1 left-2 text-[10px] text-ink-soft">
            reading waveform…
          </span>
        )}
        {waveform?.status === 'failed' && (
          <Tooltip content={WAVEFORM_FAILURE_COPY[waveform.error.kind]}>
            <span className="absolute top-1 left-2 text-[10px] text-ink-soft">
              no waveform
            </span>
          </Tooltip>
        )}
      </div>
      {/* cue blocks — click selects; with `onChangeCue`, dragging the body
          moves the cue along time (duration preserved) and dragging an
          edge handle moves just that bound */}
      <div
        className={clsx(LAYOUT_CLASSES[layout].lane, 'flex flex-col py-1')}
        style={{ gap: CUE_LANE_GAP }}
        onClick={onClearCueSelection}
      >
        <TimelineCueLane
          cues={cues}
          rows={primaryRows}
          languages={cueLanguages}
          windowStart={windowStart}
          windowDuration={windowDuration}
          selectedIndex={selectedIndex}
          selectedIndices={selectedIndices}
          selectCue={onSelectCue}
          changeCue={onChangeCue}
          beginDrag={beginBlockDrag}
          moveDrag={moveBlockDrag}
          endDrag={endBlockDrag}
          suppressClickRef={suppressClickRef}
          overlay={layout === 'overlay'}
          waveformPathId={overlayWaveformId}
          waveformRef={waveformRef}
        />
        {secondaryCues && (
          <TimelineCueLane
            cues={secondaryCues}
            rows={secondaryRows}
            languages={secondaryCueLanguages}
            windowStart={windowStart}
            windowDuration={windowDuration}
            selectedIndex={secondarySelectedIndex}
            selectedIndices={secondarySelectedIndices}
            selectCue={onSelectSecondaryCue}
            changeCue={onChangeSecondaryCue}
            beginDrag={beginBlockDrag}
            moveDrag={moveBlockDrag}
            endDrag={endBlockDrag}
            suppressClickRef={suppressClickRef}
            overlay={layout === 'overlay'}
            waveformPathId={overlayWaveformId}
            waveformRef={waveformRef}
            secondary
          />
        )}
      </div>
      {/* playhead — pointer-transparent: it crosses the (now full-height)
          cue blocks, and a 2px line must not eat their clicks */}
      {playheadFraction >= 0 && playheadFraction <= 1 && (
        <div
          style={{ left: `${playheadFraction * 100}%` }}
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-danger"
        />
      )}
    </div>
  );
};

type TimelineCueBlockProps = {
  cue: SubtitleCue;
  index: number;
  language?: string;
  top: number;
  bottom: number;
  left: number;
  right: number;
  compact: boolean;
  secondary: boolean;
  overlay: boolean;
  selected: boolean;
  waveformPathId?: string;
  waveformGeometry?: {
    width: number;
    height: number;
    offsetY: number;
    laneHeight: number;
  };
  selectCue: CueDrag['selectCue'];
  changeCue?: CueDrag['changeCue'];
  beginDrag: (
    event: PointerEvent<HTMLButtonElement>,
    index: number,
    cue: SubtitleCue,
    selectCue: CueDrag['selectCue'],
    changeCue: CueDrag['changeCue'] | undefined,
    secondary: boolean
  ) => void;
  moveDrag: (event: PointerEvent<HTMLButtonElement>) => void;
  endDrag: () => void;
  suppressClickRef: { current: boolean };
};

type TimelineCueLaneProps = Pick<
  TimelineCueBlockProps,
  | 'selectCue'
  | 'changeCue'
  | 'beginDrag'
  | 'moveDrag'
  | 'endDrag'
  | 'suppressClickRef'
  | 'overlay'
> & {
  cues: readonly SubtitleCue[];
  rows: readonly CueRow[];
  languages?: CueLanguages;
  windowStart: Milliseconds;
  windowDuration: Milliseconds;
  selectedIndex?: number;
  selectedIndices?: ReadonlySet<number>;
  secondary?: boolean;
  waveformPathId?: string;
  waveformRef: RefObject<HTMLDivElement | null>;
};

const TimelineCueLane = memo(function TimelineCueLane({
  cues,
  rows,
  languages,
  windowStart,
  windowDuration,
  selectedIndex,
  selectedIndices,
  secondary = false,
  waveformPathId,
  waveformRef,
  ...interactions
}: TimelineCueLaneProps) {
  const laneRef = useRef<HTMLDivElement>(null);
  const [waveformGeometry, setWaveformGeometry] =
    useState<TimelineCueBlockProps['waveformGeometry']>();

  useLayoutEffect(() => {
    const lane = laneRef.current;
    const waveform = waveformRef.current;
    if (!waveformPathId || !lane || !waveform) return;
    const measure = (): void => {
      const waveBounds = waveform.getBoundingClientRect();
      const laneBounds = lane.getBoundingClientRect();
      setWaveformGeometry({
        width: waveBounds.width,
        height: waveBounds.height,
        offsetY: waveBounds.top - laneBounds.top,
        laneHeight: laneBounds.height,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(waveform);
    observer.observe(lane);
    return () => observer.disconnect();
  }, [waveformPathId, waveformRef]);

  return (
    <div
      ref={laneRef}
      className="relative min-h-0 flex-1 basis-0 overflow-hidden"
    >
      {cues.map((cue, index) => {
        const left = (cue.start - windowStart) / windowDuration;
        const right = (cue.end - windowStart) / windowDuration;
        const placement = rows[index];
        if (!placement || right < 0 || left > 1) return null;
        const { row, group, lane, laneCount } = placement;
        const selected = selectedIndices?.has(index) ?? index === selectedIndex;
        return (
          <TimelineCueBlock
            key={cueKey(cue)}
            cue={cue}
            index={index}
            language={languages?.byCue[index]}
            top={(lane + row / group.count) / laneCount}
            bottom={
              (laneCount - lane - 1 + (group.count - row - 1) / group.count) /
              laneCount
            }
            left={left}
            right={right}
            compact={group.count > 1 || laneCount > 1}
            secondary={secondary}
            selected={selected}
            waveformPathId={selected ? waveformPathId : undefined}
            waveformGeometry={selected ? waveformGeometry : undefined}
            {...interactions}
          />
        );
      })}
    </div>
  );
});

const TimelineCueBlock = memo(function TimelineCueBlock({
  cue,
  index,
  language,
  top,
  bottom,
  left,
  right,
  compact,
  secondary,
  overlay,
  selected,
  waveformPathId,
  waveformGeometry,
  selectCue,
  changeCue,
  beginDrag,
  moveDrag,
  endDrag,
  suppressClickRef,
}: TimelineCueBlockProps) {
  const densityClass = compact ? 'leading-tight' : 'pt-1';
  const dragClass = changeCue && 'cursor-grab';
  const trackClasses = secondary
    ? {
        border: 'border-secondary-track',
        selectedFill: 'bg-secondary-track',
        unselectedFill: 'bg-secondary-track-soft',
        unselectedOverlay: 'bg-secondary-track-soft/80',
      }
    : {
        border: 'border-accent',
        selectedFill: 'bg-accent',
        unselectedFill: 'bg-accent-soft',
        unselectedOverlay: 'bg-accent-soft/80',
      };
  const selectedClasses = clsx('z-10 text-white', trackClasses.selectedFill);
  const unselectedClasses = clsx(
    'text-ink hover:brightness-105',
    overlay ? trackClasses.unselectedOverlay : trackClasses.unselectedFill
  );
  const buttonClasses = clsx(
    'absolute flex items-start overflow-hidden rounded border px-2 text-left text-xs whitespace-pre-line outline-none',
    densityClass,
    trackClasses.border,
    dragClass,
    selected ? selectedClasses : unselectedClasses
  );

  return (
    <button
      type="button"
      tabIndex={-1}
      lang={language}
      aria-pressed={selected}
      data-timeline-cue
      onPointerDown={(event) =>
        beginDrag(event, index, cue, selectCue, changeCue, secondary)
      }
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyUp={(event) => {
        if (event.key === ' ') event.preventDefault();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.detail > 0 && suppressClickRef.current) {
          suppressClickRef.current = false;
          return;
        }
        selectCue?.(index, event, event.detail > 0);
      }}
      style={{
        top: `calc(${top * 100}% + ${top * CUE_LANE_GAP}px)`,
        bottom: `calc(${bottom * 100}% + ${bottom * CUE_LANE_GAP}px)`,
        left: `${left * 100}%`,
        width: `${(right - left) * 100}%`,
      }}
      className={buttonClasses}
    >
      {waveformPathId && waveformGeometry && (
        <svg
          aria-hidden="true"
          viewBox={WAVEFORM_VIEW_BOX}
          preserveAspectRatio="none"
          className="pointer-events-none absolute fill-white/20"
          style={{
            width: waveformGeometry.width,
            height: waveformGeometry.height,
            // Absolute children are positioned one pixel inside the cue border.
            left: -left * waveformGeometry.width - 1,
            top:
              waveformGeometry.offsetY -
              top * (waveformGeometry.laneHeight + CUE_LANE_GAP) -
              1,
          }}
        >
          <use href={`#${waveformPathId}`} />
        </svg>
      )}
      <SubtitleText
        text={cue.text}
        className="relative max-h-full min-w-0 overflow-hidden"
      />
      {changeCue && (
        <>
          <span
            data-drag-mode="start"
            className={clsx(
              'absolute inset-y-0 left-0 w-1.5 cursor-ew-resize border-r hover:bg-ink/15',
              secondary ? 'border-secondary-track/60' : 'border-accent/60'
            )}
          />
          <span
            data-drag-mode="end"
            className={clsx(
              'absolute inset-y-0 right-0 w-1.5 cursor-ew-resize border-l hover:bg-ink/15',
              secondary ? 'border-secondary-track/60' : 'border-accent/60'
            )}
          />
        </>
      )}
    </button>
  );
});
