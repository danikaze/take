import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import type { SubtitleCue } from '@renderer/shared/media';
import { playbackPositionAt } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';

import { PanelVideo } from './index';

const meta = {
  title: 'shared/PanelVideo',
  component: PanelVideo,
} satisfies Meta<typeof PanelVideo>;

export default meta;
type Story = StoryObj<typeof meta>;

const AUDIO_STREAMS = [
  {
    index: 1,
    type: 'audio',
    codec: 'aac',
    language: 'jpn',
    channelLayout: '5.1',
  },
  {
    index: 2,
    type: 'audio',
    codec: 'ac3',
    language: 'eng',
    channelLayout: '2.0',
  },
] as const;

const SUBTITLE_STREAMS = [
  { index: 3, type: 'subtitle', codec: 'ass', language: 'jpn' },
  { index: 4, type: 'subtitle', codec: 'srt', language: 'eng' },
] as const;

/** A cue covering {@link CURRENT}, so the overlay has something to show. */
const OVERLAY_CUES: readonly SubtitleCue[] = [
  { start: 258_200, end: 264_000, text: 'That is exactly the problem.' },
];

const DURATION = 1_452_400;
const CURRENT = 261_300;
const FRAME_DURATION = 1000 / 23.976;

/**
 * Drives the panel the way the real workspace state does: a clock ANCHOR in
 * local state, re-anchored on play/pause/seek — the panel's leaves
 * interpolate it per animation frame on their own.
 */
const InteractivePanel: FC = () => {
  const [clock, setClock] = useState<PlaybackClock>({ position: CURRENT });
  const [volume, setVolume] = useState(60);
  const [audio, setAudio] = useState<number | undefined>(1);
  const [subtitle, setSubtitle] = useState<number | undefined>(4);

  /** The clock's live position right now, clamped to the demo duration. */
  const livePosition = (): number =>
    Math.min(
      Math.max(0, playbackPositionAt(clock, performance.now())),
      DURATION
    );

  /** Re-anchors the clock at a position, preserving play/pause. */
  const seekTo = (position: number): void => {
    const clamped = Math.min(Math.max(0, position), DURATION);
    setClock(
      clock.startedAt !== undefined
        ? { position: clamped, startedAt: performance.now() }
        : { position: clamped }
    );
  };

  const togglePlay = (): void => {
    const position = livePosition();
    setClock(
      clock.startedAt === undefined
        ? { position, startedAt: performance.now() }
        : { position }
    );
  };

  return (
    <div className="h-96 max-w-2xl">
      <PanelVideo
        audioStreams={AUDIO_STREAMS}
        subtitleStreams={SUBTITLE_STREAMS}
        selectedAudioIndex={audio}
        selectedSubtitleIndex={subtitle}
        overlayCues={subtitle !== undefined ? OVERLAY_CUES : undefined}
        clock={clock}
        duration={DURATION}
        volume={volume}
        onSelectAudio={setAudio}
        onSelectSubtitle={setSubtitle}
        onTogglePlay={togglePlay}
        onSeek={seekTo}
        onJumpBack={() => seekTo(livePosition() - 5000)}
        onJumpForward={() => seekTo(livePosition() + 5000)}
        onPreviousFrame={() => seekTo(livePosition() - FRAME_DURATION)}
        onNextFrame={() => seekTo(livePosition() + FRAME_DURATION)}
        onVolumeChange={setVolume}
      />
    </div>
  );
};

export const Interactive: Story = {
  args: {
    audioStreams: AUDIO_STREAMS,
    subtitleStreams: SUBTITLE_STREAMS,
    clock: { position: CURRENT },
    duration: DURATION,
    volume: 60,
  },
  render: () => <InteractivePanel />,
};

export const NarrowTransport: Story = {
  args: {
    audioStreams: AUDIO_STREAMS,
    subtitleStreams: SUBTITLE_STREAMS,
    selectedAudioIndex: 1,
    clock: { position: CURRENT },
    duration: DURATION,
    volume: 60,
  },
  // Below the transport's container-query threshold the timecode wraps onto
  // its own second line under the buttons + volume.
  render: (args) => (
    <div className="h-96 w-96">
      <PanelVideo {...args} />
    </div>
  ),
};

export const SubtitlesOff: Story = {
  args: {
    audioStreams: AUDIO_STREAMS,
    subtitleStreams: SUBTITLE_STREAMS,
    selectedAudioIndex: 1,
    clock: { position: CURRENT },
    duration: DURATION,
    volume: 60,
  },
  render: (args) => (
    <div className="h-96 max-w-2xl">
      <PanelVideo {...args} />
    </div>
  ),
};

export const WithVideoElement: Story = {
  args: {
    audioStreams: AUDIO_STREAMS,
    subtitleStreams: SUBTITLE_STREAMS,
    selectedAudioIndex: 1,
    selectedSubtitleIndex: 4,
    overlayCues: OVERLAY_CUES,
    clock: { position: CURRENT },
    duration: DURATION,
    volume: 60,
  },
  render: (args) => (
    <div className="h-96 max-w-2xl">
      <PanelVideo {...args}>
        <span className="text-sm text-panel">real &lt;video&gt; goes here</span>
      </PanelVideo>
    </div>
  ),
};
