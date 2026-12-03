import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import {
  GoToBeginningIcon,
  GoToEndIcon,
  JumpBackIcon,
  JumpForwardIcon,
  LanguageFlag,
  NextFrameIcon,
  PauseIcon,
  PlayIcon,
  PreviousFrameIcon,
  VolumeIcon,
} from '@renderer/components/ui/icons';
import { Select, type SelectOption } from '@renderer/components/ui/select';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { VolumeBar } from '@renderer/components/ui/volume-bar';
import type { PlaybackClock } from '@renderer/shared/playback';
import type {
  AudioStreamDescriptor,
  SubtitleCue,
  SubtitleStreamDescriptor,
} from '@shared/media';
import type { Milliseconds } from '@shared/types';
import { formatCodec } from '@shared/utils/format';

import { AudioNote } from './audio-note';
import type { PanelVideoAudioNote } from './audio-note';
import { TransportSeekBar } from './transport-seek-bar';
import { TransportTimecode } from './transport-timecode';
import { VideoOverlay } from './video-overlay';

/** Value of the subtitle track select meaning "no subtitles". */
const SUBTITLES_OFF = 'off';

/** Props for {@link PanelVideo}. */
export type PanelVideoProps = {
  /** The file's audio streams, offered in the Audio track select. */
  audioStreams: readonly AudioStreamDescriptor[];
  /** The file's subtitle streams, offered in the Subtitle track select. */
  subtitleStreams: readonly SubtitleStreamDescriptor[];
  /** Stream index of the audio track playing, if any. */
  selectedAudioIndex?: number;
  /** Stream index of the subtitle track overlaid; omitted = subtitles off. */
  selectedSubtitleIndex?: number;
  /**
   * The overlay track's cues (as edited): the panel renders the cue covering
   * the LIVE playback position over the video, boundary-exact (interpolated
   * per animation frame). Omitted or empty = no overlay.
   */
  overlayCues?: readonly SubtitleCue[];
  /** Independently subscribed subtitle overlay for the Workspace. */
  subtitleOverlay?: ReactNode;
  /**
   * Why the selected audio track can't be heard as is — a codec the
   * Preview can't decode — shown as a note over the video (see
   * {@link PanelVideoAudioNote}). Omitted while it plays.
   */
  audioNote?: PanelVideoAudioNote;
  /** Opens the setting behind the `off` audio note (its "Settings" button). */
  onOpenAudioSettings?: () => void;
  /** The actual video element/player; a placeholder glyph shows when omitted. */
  children?: ReactNode;
  /**
   * The playback clock anchor: also carries the playing flag (`startedAt`
   * present). The timecode and seek bar interpolate it per animation frame,
   * so the panel stays smooth without per-tick prop changes — see
   * `renderer/shared/playback`.
   */
  clock: PlaybackClock;
  /** Total media duration. */
  duration: Milliseconds;
  /** Volume percentage, 0–100. */
  volume: number;
  /** Silences playback while preserving the volume level. */
  muted?: boolean;
  /** Called with the stream index of the chosen audio track. */
  onSelectAudio?: (index: number) => void;
  /** Called with the chosen subtitle stream index, `undefined` for off. */
  onSelectSubtitle?: (index: number | undefined) => void;
  /** Called when the play/pause button is clicked. */
  onTogglePlay?: () => void;
  /** Formatted key combination, when Play/Pause has a configured shortcut. */
  playShortcutLabel?: string;
  /** Called with the target position when seeking on the time bar. */
  onSeek?: (position: Milliseconds) => void;
  /** Called by the "jump back" transport button (span is a setting). */
  onJumpBack?: () => void;
  /** Called by the "jump forward" transport button (span is a setting). */
  onJumpForward?: () => void;
  /** Called by the "previous frame" transport button. */
  onPreviousFrame?: () => void;
  /** Called by the "next frame" transport button. */
  onNextFrame?: () => void;
  /** Called with the new volume percentage while sliding. */
  onVolumeChange?: (volume: number) => void;
  /** Toggles mute without moving the volume slider. */
  onToggleMute?: () => void;
};

/** The Audio-track select label for one stream (`#1 aac · jpn 5.1`). */
function audioTrackLabel(stream: AudioStreamDescriptor): string {
  const languageAndLayout = [stream.language, stream.channelLayout]
    .filter(Boolean)
    .join(' ');
  const detail = [stream.title, languageAndLayout].filter(Boolean).join(' · ');
  return `#${stream.index} ${formatCodec(stream.codec)}${detail ? ` · ${detail}` : ''}`;
}

/** The Subtitle-track select label for one stream (`#4 srt · eng`). */
function subtitleTrackLabel(stream: SubtitleStreamDescriptor): string {
  const detail = [stream.title, stream.language].filter(Boolean).join(' · ');
  return `#${stream.index} ${formatCodec(stream.codec)}${detail ? ` · ${detail}` : ''}`;
}

/**
 * The Preview panel of the Workspace screen: video area with the staged
 * subtitle overlay, audio/subtitle track selects, and the transport (seek
 * bar, jump/frame/play controls, timecode, volume). Purely presentational —
 * playback state lives with the caller, which also renders the actual video
 * element/player via `children`; a placeholder glyph shows until it does.
 *
 * @param props - {@link PanelVideoProps}.
 * @returns The rendered panel.
 */
export const PanelVideo: FC<PanelVideoProps> = ({
  audioStreams,
  subtitleStreams,
  selectedAudioIndex,
  selectedSubtitleIndex,
  overlayCues,
  subtitleOverlay,
  audioNote,
  onOpenAudioSettings,
  children,
  clock,
  duration,
  volume,
  muted,
  onSelectAudio,
  onSelectSubtitle,
  onTogglePlay,
  playShortcutLabel,
  onSeek,
  onJumpBack,
  onJumpForward,
  onPreviousFrame,
  onNextFrame,
  onVolumeChange,
  onToggleMute,
}) => {
  const audioOptions: SelectOption[] = audioStreams.map((stream) => ({
    value: String(stream.index),
    label: audioTrackLabel(stream),
    icon: stream.language && (
      <LanguageFlag
        code={stream.language}
        streamTitle={stream.title}
        size={15}
      />
    ),
  }));
  const subtitleOptions: SelectOption[] = [
    { value: SUBTITLES_OFF, label: 'none' },
    ...subtitleStreams.map((stream) => ({
      value: String(stream.index),
      label: subtitleTrackLabel(stream),
      icon: stream.language && (
        <LanguageFlag
          code={stream.language}
          streamTitle={stream.title}
          size={15}
        />
      ),
    })),
  ];
  const playing = clock.startedAt !== undefined;
  const atStart = !playing && clock.position <= 0;
  const atEnd = duration > 0 && clock.position >= duration;

  return (
    <Card
      title="Preview"
      className="@container"
      wrapHeader
      actionsClassName="min-w-0 flex-[1_1_12rem] justify-end"
      flush
      actions={
        <>
          <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-soft">
            Audio
            <Select
              size="sm"
              className="min-w-0"
              options={audioOptions}
              value={
                selectedAudioIndex !== undefined
                  ? String(selectedAudioIndex)
                  : null
              }
              onChange={(value) => onSelectAudio?.(Number(value))}
            />
          </label>
          <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-soft">
            Subtitle
            <Select
              size="sm"
              className="min-w-0"
              options={subtitleOptions}
              value={
                selectedSubtitleIndex !== undefined
                  ? String(selectedSubtitleIndex)
                  : SUBTITLES_OFF
              }
              onChange={(value) =>
                onSelectSubtitle?.(
                  value === SUBTITLES_OFF ? undefined : Number(value)
                )
              }
            />
          </label>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="relative flex aspect-video min-h-0 flex-1 items-center justify-center bg-preview">
          {children ?? (
            <span className="text-3xl text-preview-placeholder">▶</span>
          )}
          {subtitleOverlay ??
            (overlayCues && overlayCues.length > 0 && (
              <VideoOverlay
                cues={overlayCues}
                clock={clock}
                duration={duration}
              />
            ))}
          {audioNote && (
            <AudioNote note={audioNote} onOpenSettings={onOpenAudioSettings} />
          )}
        </div>
        <div className="flex flex-none flex-col gap-2 p-2.5">
          <TransportSeekBar clock={clock} duration={duration} onSeek={onSeek} />
          {/* The Card's 608px content box is 610px including its borders.
              Both transport layouts share one grid. Narrow: row 1 is
              buttons · 1fr gutter · volume controls, with the timecode
              centered under the buttons. Wide: buttons · timecode ·
              gutter · volume controls on one line. */}
          <div
            className={clsx(
              'grid items-center gap-x-1.5 gap-y-1',
              'grid-cols-[auto_1fr_auto] @min-[608px]:grid-cols-[auto_auto_1fr_auto]'
            )}
          >
            <span className="flex flex-wrap items-center gap-1.5">
              <Tooltip content="Go to beginning" align="start">
                <Button
                  size="sm"
                  disabled={atStart || !onSeek}
                  ariaLabel="Go to beginning"
                  onClick={() => onSeek?.(0)}
                >
                  <GoToBeginningIcon size={13} />
                </Button>
              </Tooltip>
              <Tooltip content="Jump back (configurable)">
                <Button size="sm" disabled={atStart} onClick={onJumpBack}>
                  <JumpBackIcon size={13} title="Jump back" />
                </Button>
              </Tooltip>
              <Tooltip content="Previous frame">
                <Button size="sm" disabled={atStart} onClick={onPreviousFrame}>
                  <PreviousFrameIcon size={13} title="Previous frame" />
                </Button>
              </Tooltip>
              <Tooltip
                content={
                  playShortcutLabel
                    ? `Play / Pause (${playShortcutLabel})`
                    : 'Play / Pause'
                }
              >
                <Button size="sm" className="min-w-13" onClick={onTogglePlay}>
                  {playing ? (
                    <PauseIcon size={13} title="Pause" />
                  ) : (
                    <PlayIcon size={13} title="Play" />
                  )}
                </Button>
              </Tooltip>
              <Tooltip content="Next frame">
                <Button
                  size="sm"
                  disabled={!playing && atEnd}
                  onClick={onNextFrame}
                >
                  <NextFrameIcon size={13} title="Next frame" />
                </Button>
              </Tooltip>
              <Tooltip content="Jump forward (configurable)">
                <Button size="sm" disabled={atEnd} onClick={onJumpForward}>
                  <JumpForwardIcon size={13} title="Jump forward" />
                </Button>
              </Tooltip>
              <Tooltip content="Go to end" align="end">
                <Button
                  size="sm"
                  disabled={atEnd || duration <= 0 || !onSeek}
                  ariaLabel="Go to end"
                  onClick={() => onSeek?.(duration)}
                >
                  <GoToEndIcon size={13} />
                </Button>
              </Tooltip>
            </span>
            <TransportTimecode
              clock={clock}
              duration={duration}
              className={clsx(
                'col-start-1 row-start-2 text-center',
                'font-mono text-[11px] text-ink-soft',
                '@min-[608px]:col-start-2 @min-[608px]:row-start-1 @min-[608px]:text-left'
              )}
            />
            <span className="col-start-3 row-start-1 flex items-center gap-1.5 @min-[608px]:col-start-4">
              <Tooltip content={muted ? 'Unmute' : 'Mute'} align="end">
                <Button
                  variant="ghost"
                  size="sm"
                  square
                  ariaLabel={muted ? 'Unmute' : 'Mute'}
                  disabled={!onToggleMute}
                  onClick={onToggleMute}
                >
                  <VolumeIcon size={16} muted={muted} />
                </Button>
              </Tooltip>
              <VolumeBar
                value={volume}
                muted={muted}
                onChange={(value) => onVolumeChange?.(value)}
                className="w-18"
              />
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
};
