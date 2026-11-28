import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';

import { Select, type SelectOption } from '@renderer/components/ui/select';
import { playbackPositionAt } from '@renderer/shared/playback';
import type { PlaybackClock } from '@renderer/shared/playback';
import type { SubtitleCue } from '@shared/media';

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
  const [muted, setMuted] = useState(false);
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
        muted={muted}
        onSelectAudio={setAudio}
        onSelectSubtitle={setSubtitle}
        onTogglePlay={togglePlay}
        onSeek={seekTo}
        onJumpBack={() => seekTo(livePosition() - 5000)}
        onJumpForward={() => seekTo(livePosition() + 5000)}
        onPreviousFrame={() => seekTo(livePosition() - FRAME_DURATION)}
        onNextFrame={() => seekTo(livePosition() + FRAME_DURATION)}
        onToggleMute={() => setMuted((current) => !current)}
        onVolumeChange={(value) => {
          setVolume(value);
          setMuted(false);
        }}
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

/** The `ac3` track selected: a codec the Preview can't decode itself. */
const AC3_TRACK_ARGS = {
  audioStreams: AUDIO_STREAMS,
  subtitleStreams: SUBTITLE_STREAMS,
  selectedAudioIndex: 2,
  clock: { position: CURRENT },
  duration: DURATION,
  volume: 60,
};

/** Renders the panel with the args at the stories' usual size. */
const renderSized: Story['render'] = (args) => (
  <div className="h-96 max-w-2xl">
    <PanelVideo {...args} />
  </div>
);

/** The `ac3` track's audio proxy converting, 42% through the file. */
export const AudioConverting: Story = {
  args: {
    ...AC3_TRACK_ARGS,
    audioNote: { status: 'converting', codec: 'ac3', progress: 0.42 },
  },
  render: renderSized,
};

/** The `ac3` track's conversion waiting behind the file's other reads. */
export const AudioQueued: Story = {
  args: {
    ...AC3_TRACK_ARGS,
    audioNote: { status: 'queued', codec: 'ac3' },
  },
  render: renderSized,
};

/** The conversion turned off: the track stays silent, the note links to Settings. */
export const AudioConversionOff: Story = {
  args: {
    ...AC3_TRACK_ARGS,
    audioNote: { status: 'off', codec: 'ac3' },
    onOpenAudioSettings: () => undefined,
  },
  render: renderSized,
};

/** The conversion failed — the reason is the note's tooltip. */
export const AudioConversionFailed: Story = {
  args: {
    ...AC3_TRACK_ARGS,
    audioNote: {
      status: 'failed',
      codec: 'ac3',
      error: { kind: 'binary-unavailable' },
    },
  },
  render: renderSized,
};

/**
 * Real-file fixtures (`tests/assets/`, served at the Storybook root by
 * `staticDirs` — `.storybook/main.ts`) covering the containers/codecs the
 * app should hand to a plain `<video>` element: h264 in both its MP4 home
 * and the app's flagship MKV container, HEVC (inconsistent browser support
 * elsewhere, but decodes here), and the two codecs YouTube actually ships
 * (VP9, AV1) — see AGENTS.md roadmap 3.10 for how/why these were probed.
 */
const VIDEO_FIXTURES: readonly SelectOption[] = [
  { value: '/sample-h264.mp4', label: 'H.264 (MP4)' },
  { value: '/sample-h264.mkv', label: 'H.264 (MKV)' },
  { value: '/sample-h265.mp4', label: 'H.265 / HEVC (MP4)' },
  { value: '/sample-vp9.webm', label: 'VP9 (WebM)' },
  { value: '/sample-av1.webm', label: 'AV1 (WebM)' },
];

/** Seconds of drift tolerated while playing (mirrors `WorkspacePreview`). */
const REAL_SEEK_TOLERANCE_SECONDS = 0.05;

/** Frame-step size with no real stream info to derive one from (24fps). */
const REAL_FRAME_DURATION_MS = 1000 / 24;

/**
 * A REAL `<video>` element, driven the same way `WorkspacePreview` drives
 * the app's — an effect commands play/pause/seek from the clock anchor
 * (exact while paused, tolerant while playing — see AGENTS.md roadmap
 * 3.10), and the element's own `loadedmetadata`/`timeupdate` report the
 * real duration and correct drift back. Local state only (stories don't
 * import app state, like `InteractivePanel` above); a select swaps between
 * the codec/container fixtures.
 */
const RealVideoPanel: FC = () => {
  const [src, setSrc] = useState(VIDEO_FIXTURES[0]?.value ?? '');
  const [clock, setClock] = useState<PlaybackClock>({ position: 0 });
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(60);
  const [muted, setMuted] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const targetSeconds = clock.position / 1000;
    const playing = clock.startedAt !== undefined;
    if (
      !playing ||
      Math.abs(video.currentTime - targetSeconds) > REAL_SEEK_TOLERANCE_SECONDS
    ) {
      video.currentTime = targetSeconds;
    }
    if (playing) {
      if (video.paused) void video.play().catch(() => undefined);
    } else if (!video.paused) {
      video.pause();
    }
  }, [clock]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume / 100;
  }, [volume]);

  /** The clock's live position right now, clamped to the real duration. */
  const livePosition = (): number =>
    Math.min(
      Math.max(0, playbackPositionAt(clock, performance.now())),
      duration
    );

  /** Re-anchors the clock at a position, preserving play/pause. */
  const seekTo = (position: number): void => {
    const clamped = Math.min(Math.max(0, position), duration);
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
    <div className="flex h-96 max-w-2xl flex-col gap-2">
      <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
        Fixture
        <Select
          size="sm"
          options={VIDEO_FIXTURES}
          value={src}
          onChange={(value) => {
            setSrc(value);
            setClock({ position: 0 });
            setDuration(0);
          }}
        />
      </label>
      <div className="min-h-0 flex-1">
        <PanelVideo
          audioStreams={[]}
          subtitleStreams={[]}
          clock={clock}
          duration={duration}
          volume={volume}
          muted={muted}
          onTogglePlay={togglePlay}
          onSeek={seekTo}
          onJumpBack={() => seekTo(livePosition() - 5000)}
          onJumpForward={() => seekTo(livePosition() + 5000)}
          onPreviousFrame={() =>
            seekTo(livePosition() - REAL_FRAME_DURATION_MS)
          }
          onNextFrame={() => seekTo(livePosition() + REAL_FRAME_DURATION_MS)}
          onToggleMute={() => setMuted((current) => !current)}
          onVolumeChange={(value) => {
            setVolume(value);
            setMuted(false);
          }}
        >
          <video
            ref={videoRef}
            src={src}
            muted={muted}
            className="h-full w-full object-contain"
            onLoadedMetadata={(event) =>
              setDuration(event.currentTarget.duration * 1000)
            }
            onTimeUpdate={(event) => {
              // Drift correction, mirroring `syncVideoPosition` in
              // `state/workspace.ts` (duplicated locally — stories don't
              // import app state).
              const position = event.currentTarget.currentTime * 1000;
              const now = performance.now();
              if (Math.abs(playbackPositionAt(clock, now) - position) < 150) {
                return;
              }
              setClock(
                clock.startedAt === undefined
                  ? { position }
                  : { position, startedAt: now }
              );
            }}
          />
        </PanelVideo>
      </div>
    </div>
  );
};

export const WithVideoElement: Story = {
  args: {
    audioStreams: [],
    subtitleStreams: [],
    clock: { position: 0 },
    duration: 0,
    volume: 60,
  },
  render: () => <RealVideoPanel />,
};
