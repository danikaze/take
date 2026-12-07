import { useCallback, useEffect, useState } from 'react';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import {
  AddIcon,
  DistributeCuesIcon,
  LanguageFlag,
  LinkIcon,
  MagnetIcon,
  MinusIcon,
  NormalizeWaveformIcon,
} from '@renderer/components/ui/icons';
import { Select, type SelectOption } from '@renderer/components/ui/select';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { useAppConstants } from '@renderer/shared/app-constants';
import type { MoveCueGroup } from '@renderer/shared/cue-move';
import { playbackPositionAt } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { CueLanguages } from '@renderer/shared/subtitle-cue-languages';
import type { AudioStreamDescriptor, SubtitleCue } from '@shared/media';
import type { Milliseconds } from '@shared/types';

import { followingWindowStart, TimelineBody } from './timeline-body';
import type { TimelineBodyProps, TimelineLayout } from './timeline-body';
import { TimelineCueNavigation } from './timeline-cue-navigation';
import type { RegisterCueNavigation } from './timeline-cue-navigation';
import type { TimelineWaveformState } from './timeline-waveform';

/** Props for {@link Timeline}. */
export type TimelineProps = {
  /** All cues of the edited subtitle; only those inside the window render. */
  cues: readonly SubtitleCue[];
  /** Cues in the lower lane when two subtitle tracks are selected. */
  secondaryCues?: readonly SubtitleCue[];
  /** UI-only cue language rows for multilingual subtitle tracks. */
  cueLanguages?: CueLanguages;
  secondaryCueLanguages?: CueLanguages;
  /** Selects a cue in the lower lane. */
  onSelectSecondaryCue?: TimelineBodyProps['onSelectSecondaryCue'];
  /** Edits the times of a cue in the lower lane. */
  onChangeSecondaryCue?: (index: number, cue: SubtitleCue) => void;
  onMoveSecondaryCueGroup?: MoveCueGroup;
  /**
   * The playback clock anchor: the strip interpolates it per animation
   * frame, so the playhead (and the window following it) move smoothly
   * while playing — see `renderer/shared/playback`.
   */
  clock: PlaybackClock;
  /** Total media duration (bounds the window follow). */
  duration: Milliseconds;
  /** Width of the visible time window. */
  windowDuration: Milliseconds;
  /** Index (into `cues`) of the selected cue block, if any. */
  selectedIndex?: number;
  selectedIndices?: ReadonlySet<number>;
  /** Index of the selected cue in the lower lane, if any. */
  secondarySelectedIndex?: number;
  secondarySelectedIndices?: ReadonlySet<number>;
  /**
   * How the strip divides its height below the ruler (the "Timeline layout"
   * setting): waveform/cues 50/50, a taller cue lane, or cue blocks overlaid
   * on a full-height waveform. Defaults to `split`.
   */
  layout?: TimelineLayout;
  /**
   * The audio streams offered as the waveform's source: the header shows a
   * select over them (a single stream renders as a plain label instead; none
   * hides the control and flattens the waveform strip).
   */
  audioStreams?: readonly AudioStreamDescriptor[];
  /** Stream index of the waveform's audio source. */
  selectedAudioIndex?: number;
  /**
   * The selected track's waveform: real peaks when ready, a placeholder
   * while loading or after a failure (see {@link TimelineWaveformState});
   * omitted = a flat strip.
   */
  waveform?: TimelineWaveformState;
  /** Scale completed waveforms to their 99th-percentile peak. */
  normalizeWaveform?: boolean;
  /** Changes the waveform normalization setting. */
  onNormalizeWaveformChange?: (enabled: boolean) => void;
  /** Called with the stream index of the chosen waveform source. */
  onSelectAudio?: (index: number) => void;
  registerCueNavigation?: RegisterCueNavigation;
  registerControls?: (controls: {
    center: () => void;
    zoomIn?: () => void;
    zoomOut?: () => void;
  }) => () => void;
  /** Selects a cue and optionally seeks to its start. */
  onSelectCue?: TimelineBodyProps['onSelectCue'];
  /** Clears the selected cue on a background click. */
  onClearCueSelection?: () => void;
  onDistributeCues?: () => void;
  snapCues?: boolean;
  linkCueEdges?: boolean;
  onLinkCueEdgesChange?: (enabled: boolean) => void;
  onSnapCuesChange?: (enabled: boolean) => void;
  cueSnapThreshold?: Milliseconds;
  cueLinkThreshold?: Milliseconds;
  distributeDisabledReason?: string;
  /**
   * Called with a cue's new times while its block is dragged: the body moves
   * the whole cue (duration preserved), the left/right edge edits start/end
   * (the other bound preserved). Omit to disable drag-editing.
   */
  onChangeCue?: (index: number, cue: SubtitleCue) => void;
  onMoveCueGroup?: MoveCueGroup;
  /** Called with the timestamp under the pointer while clicking or dragging the ruler (seek/scrub). */
  onSeek?: (position: Milliseconds) => void;
  /** Whether the window can be narrowed or widened. */
  canZoomIn?: boolean;
  canZoomOut?: boolean;
  /** Called by the header's zoom-in (narrower window) button. */
  onZoomIn?: () => void;
  /** Called by the header's zoom-out (wider window) button. */
  onZoomOut?: () => void;
  /**
   * Called with a window-duration multiplier while ⌘/Ctrl-scrolling (or
   * pinching) the strip: `< 1` narrows (zooms in), `> 1` widens (zooms
   * out). The caller clamps and applies it — omit to disable the gesture.
   */
  onZoomBy?: (factor: number) => void;
};

/** The waveform-source label for one audio stream (`audio #1 (jpn)`). */
function audioSourceLabel(stream: AudioStreamDescriptor): string {
  const label = stream.title || stream.language;
  return `audio #${stream.index}${label ? ` (${label})` : ''}`;
}

/**
 * The Timeline panel: each cue is a block positioned over time, selection
 * stays in sync with the cue table, and a live playhead marks the playback
 * position. The window follows the playhead (kept at ~35% — the strip in
 * `TimelineBody` derives both per animation frame) until the user
 * wheel/trackpad-scrolls the strip, which pans the window freely (the
 * playhead may leave the view) — the header's Center button brings it back
 * and resumes the follow; with ⌘/Ctrl held (or pinching) the scroll zooms
 * continuously instead. Blocks are drag-editable when `onChangeCue` is
 * provided, and the waveform strip renders from the audio stream picked in
 * the header (a placeholder shape until real peaks exist).
 *
 * @param props - {@link TimelineProps}.
 * @returns The rendered panel.
 */
export const Timeline: FC<TimelineProps> = ({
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
  selectedIndex,
  selectedIndices,
  secondarySelectedIndex,
  secondarySelectedIndices,
  layout = 'split',
  audioStreams = [],
  selectedAudioIndex,
  waveform,
  normalizeWaveform = true,
  onNormalizeWaveformChange,
  onSelectAudio,
  registerCueNavigation,
  registerControls,
  onSelectCue,
  onClearCueSelection,
  onDistributeCues,
  snapCues = false,
  linkCueEdges = false,
  onLinkCueEdgesChange,
  onSnapCuesChange,
  cueSnapThreshold,
  cueLinkThreshold,
  distributeDisabledReason,
  onChangeCue,
  onMoveCueGroup,
  onSeek,
  canZoomIn = true,
  canZoomOut = duration <= 0 || windowDuration < duration,
  onZoomIn,
  onZoomOut,
  onZoomBy,
}) => {
  /**
   * Center of the window while the user wheel-panned away from the playhead;
   * `undefined` = follow the playhead. Component state on purpose: WHERE the
   * user is looking is as ephemeral as a scroll position (zoom, by contrast,
   * lives in the state layer) — see `useTimeline` in
   * `state/subtitle-editing.ts`.
   */
  const [panCenter, setPanCenter] = useState<Milliseconds>();
  const [snapInverted, setSnapInverted] = useState(false);
  const effectiveSnap = snapCues !== snapInverted;
  const centerOnPlayhead = useCallback(() => setPanCenter(undefined), []);
  const following = panCenter === undefined;
  const toggleFollow = (): void => {
    if (!following) {
      centerOnPlayhead();
      return;
    }
    const playhead = Math.min(
      Math.max(0, playbackPositionAt(clock, performance.now())),
      duration
    );
    setPanCenter(
      followingWindowStart(playhead, duration, windowDuration) +
        windowDuration / 2
    );
  };
  useEffect(
    () =>
      registerControls?.({
        center: centerOnPlayhead,
        zoomIn: canZoomIn ? onZoomIn : undefined,
        zoomOut: canZoomOut ? onZoomOut : undefined,
      }),
    [
      canZoomIn,
      canZoomOut,
      centerOnPlayhead,
      onZoomIn,
      onZoomOut,
      registerControls,
    ]
  );
  const jumpToPrimaryCue = useCallback(
    (index: number) => {
      setPanCenter(undefined);
      onSelectCue?.(index);
    },
    [onSelectCue]
  );
  const jumpToSecondaryCue = useCallback(
    (index: number) => {
      setPanCenter(undefined);
      onSelectSecondaryCue?.(index);
    },
    [onSelectSecondaryCue]
  );
  const { cmdOrControlKeySymbol } = useAppConstants();
  const soleAudio = audioStreams.length === 1 ? audioStreams[0] : undefined;
  const audioOptions: SelectOption[] = audioStreams.map((stream) => ({
    value: String(stream.index),
    label: audioSourceLabel(stream),
    icon: stream.language && (
      <LanguageFlag
        code={stream.language}
        streamTitle={stream.title}
        size={15}
      />
    ),
  }));

  return (
    <Card
      title="Timeline"
      titleActions={
        <>
          <TimelineCueNavigation
            registerCueNavigation={registerCueNavigation}
            cues={cues}
            secondaryCues={secondaryCues}
            clock={clock}
            duration={duration}
            onSelectCue={onSelectCue && jumpToPrimaryCue}
            onSelectSecondaryCue={onSelectSecondaryCue && jumpToSecondaryCue}
          />
          {(onSnapCuesChange || onLinkCueEdgesChange || onDistributeCues) && (
            <span aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />
          )}
          {onSnapCuesChange && (
            <Tooltip content="Snap cues">
              <Button
                size="sm"
                square
                className="size-[23px]"
                ariaLabel="Snap cues"
                ariaPressed={effectiveSnap}
                variant={effectiveSnap ? 'primary' : 'secondary'}
                onClick={() => onSnapCuesChange(!snapCues)}
              >
                <MagnetIcon size={14} />
              </Button>
            </Tooltip>
          )}
          {onLinkCueEdgesChange && (
            <>
              <Tooltip content="Link cue edges">
                <Button
                  size="sm"
                  square
                  className="size-[23px]"
                  ariaLabel="Link cue edges"
                  ariaPressed={linkCueEdges}
                  variant={linkCueEdges ? 'primary' : 'secondary'}
                  onClick={() => onLinkCueEdgesChange(!linkCueEdges)}
                >
                  <LinkIcon size={14} />
                </Button>
              </Tooltip>
              <span aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />
            </>
          )}
          {onDistributeCues && (
            <Tooltip
              content={distributeDisabledReason ?? 'Distribute selected cues'}
              className={
                distributeDisabledReason && '[&>button]:pointer-events-none'
              }
              focusable={distributeDisabledReason !== undefined}
            >
              <Button
                size="sm"
                square
                className="size-[23px]"
                ariaLabel="Distribute selected cues"
                disabled={distributeDisabledReason !== undefined}
                onClick={() => onDistributeCues()}
              >
                <DistributeCuesIcon size={14} />
              </Button>
            </Tooltip>
          )}
        </>
      }
      flush
      actions={
        <>
          {onNormalizeWaveformChange && (
            <Tooltip content="Normalize waveform">
              <Button
                size="sm"
                square
                className="size-[23px]"
                ariaLabel="Normalize waveform"
                ariaPressed={normalizeWaveform}
                variant={normalizeWaveform ? 'primary' : 'secondary'}
                onClick={() => onNormalizeWaveformChange(!normalizeWaveform)}
              >
                <NormalizeWaveformIcon size={14} />
              </Button>
            </Tooltip>
          )}
          <Tooltip
            content={
              following
                ? 'Stop following the playhead'
                : 'Center the window on the playhead and follow it'
            }
          >
            <Button
              size="sm"
              ariaPressed={following}
              variant={following ? 'primary' : 'secondary'}
              onClick={toggleFollow}
            >
              Center
            </Button>
          </Tooltip>
          <span className="text-[11px] text-ink-soft">zoom</span>
          <Tooltip
            content={
              !canZoomOut
                ? 'Minimum zoom reached'
                : `Zoom out (wider window) — or scroll the strip holding ${cmdOrControlKeySymbol}`
            }
          >
            <Button
              size="sm"
              square
              className="size-[23px]"
              ariaLabel="−"
              disabled={!canZoomOut}
              onClick={onZoomOut}
            >
              <MinusIcon size={13} className="shrink-0" />
            </Button>
          </Tooltip>
          <Tooltip
            content={
              !canZoomIn
                ? 'Maximum zoom reached'
                : `Zoom in (narrower window) — or scroll the strip holding ${cmdOrControlKeySymbol}`
            }
          >
            <Button
              size="sm"
              square
              className="size-[23px]"
              ariaLabel="+"
              disabled={!canZoomIn}
              onClick={onZoomIn}
            >
              <AddIcon size={13} className="shrink-0" />
            </Button>
          </Tooltip>
          {audioStreams.length > 0 && (
            <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
              waveform:
              {soleAudio ? (
                <span className="inline-flex items-center gap-1">
                  <LanguageFlag
                    code={soleAudio.language}
                    streamTitle={soleAudio.title}
                    size={15}
                  />
                  {audioSourceLabel(soleAudio)}
                </span>
              ) : (
                <Select
                  size="sm"
                  options={audioOptions}
                  value={
                    selectedAudioIndex !== undefined
                      ? String(selectedAudioIndex)
                      : null
                  }
                  onChange={(value) => onSelectAudio?.(Number(value))}
                />
              )}
            </label>
          )}
        </>
      }
    >
      <TimelineBody
        snapCues={snapCues}
        linkCueEdges={linkCueEdges}
        onSnapInvertedChange={setSnapInverted}
        cueSnapThreshold={cueSnapThreshold}
        cueLinkThreshold={cueLinkThreshold}
        cues={cues}
        secondaryCues={secondaryCues}
        cueLanguages={cueLanguages}
        secondaryCueLanguages={secondaryCueLanguages}
        onSelectSecondaryCue={onSelectSecondaryCue}
        onChangeSecondaryCue={onChangeSecondaryCue}
        onMoveSecondaryCueGroup={onMoveSecondaryCueGroup}
        clock={clock}
        duration={duration}
        windowDuration={windowDuration}
        panCenter={panCenter}
        selectedIndex={selectedIndex}
        selectedIndices={selectedIndices}
        secondarySelectedIndex={secondarySelectedIndex}
        secondarySelectedIndices={secondarySelectedIndices}
        waveform={waveform}
        normalizeWaveform={normalizeWaveform}
        layout={layout}
        onPan={setPanCenter}
        onZoomBy={onZoomBy}
        onSelectCue={onSelectCue}
        onClearCueSelection={onClearCueSelection}
        onChangeCue={onChangeCue}
        onMoveCueGroup={onMoveCueGroup}
        onSeek={onSeek}
      />
    </Card>
  );
};
