import type { FC, ReactNode } from 'react';

import type {
  AudioStreamDescriptor,
  SubtitleStreamDescriptor,
} from '@renderer/components/shared/stream-list-item';
import { Button } from '@renderer/components/ui/button';
import { Card } from '@renderer/components/ui/card';
import {
  JumpBackIcon,
  JumpForwardIcon,
  NextFrameIcon,
  PauseIcon,
  PlayIcon,
  PreviousFrameIcon,
} from '@renderer/components/ui/icons';
import { Select, type SelectOption } from '@renderer/components/ui/select';
import { TimeBar } from '@renderer/components/ui/time-bar';
import { VolumeBar } from '@renderer/components/ui/volume-bar';
import type { Milliseconds } from '@shared/types';
import { formatTimecode } from '@shared/utils/format';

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
  /** Current subtitle cue text rendered over the video. */
  overlayText?: string;
  /** The actual video element/player; a placeholder glyph shows when omitted. */
  children?: ReactNode;
  /** Whether playback is running (flips the play/pause button). */
  playing?: boolean;
  /** Current playback position. */
  current: Milliseconds;
  /** Total media duration. */
  duration: Milliseconds;
  /** Volume percentage, 0–100. */
  volume: number;
  /** Called with the stream index of the chosen audio track. */
  onSelectAudio?: (index: number) => void;
  /** Called with the chosen subtitle stream index, `undefined` for off. */
  onSelectSubtitle?: (index: number | undefined) => void;
  /** Called when the play/pause button is clicked. */
  onTogglePlay?: () => void;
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
};

/** The Audio-track select label for one stream (`#1 aac · jpn 5.1`). */
function audioTrackLabel(stream: AudioStreamDescriptor): string {
  const detail = [stream.language, stream.channelLayout]
    .filter((part) => part !== undefined)
    .join(' ');
  return `#${stream.index} ${stream.codec}${detail ? ` · ${detail}` : ''}`;
}

/** The Subtitle-track select label for one stream (`#4 srt · eng`). */
function subtitleTrackLabel(stream: SubtitleStreamDescriptor): string {
  return `#${stream.index} ${stream.codec}${
    stream.language ? ` · ${stream.language}` : ''
  }`;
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
  overlayText,
  children,
  playing,
  current,
  duration,
  volume,
  onSelectAudio,
  onSelectSubtitle,
  onTogglePlay,
  onSeek,
  onJumpBack,
  onJumpForward,
  onPreviousFrame,
  onNextFrame,
  onVolumeChange,
}) => {
  const audioOptions: SelectOption[] = audioStreams.map((stream) => ({
    value: String(stream.index),
    label: audioTrackLabel(stream),
  }));
  const subtitleOptions: SelectOption[] = [
    { value: SUBTITLES_OFF, label: 'none' },
    ...subtitleStreams.map((stream) => ({
      value: String(stream.index),
      label: subtitleTrackLabel(stream),
    })),
  ];

  return (
    <Card
      title="Preview"
      flush
      actions={
        <>
          <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
            Audio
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
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
            Subtitle
            <Select
              size="sm"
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
        <div className="relative flex aspect-video min-h-0 flex-1 items-center justify-center bg-ink">
          {children ?? <span className="text-3xl text-ink-soft">▶</span>}
          {overlayText && (
            <span className="absolute bottom-4 left-1/2 max-w-[85%] -translate-x-1/2 rounded bg-ink/80 px-2 py-0.5 text-center text-sm text-panel">
              {overlayText}
            </span>
          )}
        </div>
        <div className="flex flex-none flex-col gap-2 p-2.5">
          <TimeBar duration={duration} current={current} onSeek={onSeek} />
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              title="Jump back (configurable)"
              onClick={onJumpBack}
            >
              <JumpBackIcon size={13} />
            </Button>
            <Button size="sm" title="Previous frame" onClick={onPreviousFrame}>
              <PreviousFrameIcon size={13} />
            </Button>
            <Button
              size="sm"
              title="Play / Pause (Space)"
              className="min-w-13"
              onClick={onTogglePlay}
            >
              {playing ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
            </Button>
            <Button size="sm" title="Next frame" onClick={onNextFrame}>
              <NextFrameIcon size={13} />
            </Button>
            <Button
              size="sm"
              title="Jump forward (configurable)"
              onClick={onJumpForward}
            >
              <JumpForwardIcon size={13} />
            </Button>
            <span className="font-mono text-[11px] text-ink-soft">
              {formatTimecode(current)} / {formatTimecode(duration)}
            </span>
            <span className="grow" />
            <span className="text-[11px] text-ink-soft">vol</span>
            <VolumeBar
              value={volume}
              onChange={(value) => onVolumeChange?.(value)}
              className="w-18"
            />
          </div>
        </div>
      </div>
    </Card>
  );
};
