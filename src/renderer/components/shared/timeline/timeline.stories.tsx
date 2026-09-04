import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import type {
  AudioStreamDescriptor,
  SubtitleCue,
} from '@renderer/shared/media';
import type { PlaybackClock } from '@renderer/shared/playback';

import { Timeline } from './index';

const meta = {
  title: 'shared/Timeline',
  component: Timeline,
} satisfies Meta<typeof Timeline>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The wireframe's sample cues (times in milliseconds). */
const SAMPLE_CUES: readonly SubtitleCue[] = [
  { start: 252_300, end: 254_100, text: 'I told you not to open that door.' },
  { start: 255_000, end: 257_650, text: 'Why not? There is nothing here.' },
  { start: 258_200, end: 261_000, text: 'That is exactly the problem.' },
  { start: 262_400, end: 264_900, text: '(distant footsteps)' },
  { start: 266_100, end: 269_000, text: 'We should leave. Now.' },
  { start: 270_500, end: 273_200, text: 'Wait — do you hear that?' },
  { start: 275_000, end: 278_700, text: 'It is coming from the basement.' },
];

/** Two audio streams, so the waveform-source select shows. */
const SAMPLE_AUDIO_STREAMS: readonly AudioStreamDescriptor[] = [
  { index: 1, type: 'audio', codec: 'aac', language: 'jpn' },
  { index: 2, type: 'audio', codec: 'ac3', language: 'eng' },
];

const DURATION = 1_452_400;

/**
 * The full panel wired up: click a block to select, drag its body to move
 * the cue (edges edit start/end), wheel-scroll the strip to pan the window
 * (Center resumes the playhead follow; ⌘/Ctrl-scroll zooms instead), and
 * pick the waveform's source.
 */
const InteractiveTimeline: FC = () => {
  const [cues, setCues] = useState(SAMPLE_CUES);
  const [selected, setSelected] = useState<number | undefined>(2);
  const [audioIndex, setAudioIndex] = useState(1);
  const [windowDuration, setWindowDuration] = useState(30_000);
  return (
    <div className="grid h-42 max-w-3xl">
      <Timeline
        cues={cues}
        clock={{ position: 261_300 }}
        duration={DURATION}
        windowDuration={windowDuration}
        selectedIndex={selected}
        audioStreams={SAMPLE_AUDIO_STREAMS}
        selectedAudioIndex={audioIndex}
        onSelectAudio={setAudioIndex}
        onSelectCue={setSelected}
        onChangeCue={(index, cue) =>
          setCues((current) =>
            current.map((entry, position) => (position === index ? cue : entry))
          )
        }
        onZoomIn={() =>
          setWindowDuration((span) => Math.max(10_000, span - 10_000))
        }
        onZoomOut={() => setWindowDuration((span) => span + 10_000)}
        onZoomBy={(factor) =>
          setWindowDuration((span) =>
            Math.min(120_000, Math.max(10_000, span * factor))
          )
        }
      />
    </div>
  );
};

export const Interactive: Story = {
  args: {
    cues: SAMPLE_CUES,
    clock: { position: 261_300 },
    duration: DURATION,
    windowDuration: 30_000,
  },
  render: () => <InteractiveTimeline />,
};

/**
 * A clock anchored on mount, so the strip animates from the first cue. The
 * single audio stream renders as a plain waveform label, not a select.
 */
const PlayingTimeline: FC = () => {
  const [clock] = useState<PlaybackClock>(() => ({
    position: 250_000,
    startedAt: performance.now(),
  }));
  return (
    <div className="grid h-42 max-w-3xl">
      <Timeline
        cues={SAMPLE_CUES}
        clock={clock}
        duration={DURATION}
        windowDuration={30_000}
        audioStreams={SAMPLE_AUDIO_STREAMS.slice(0, 1)}
        selectedAudioIndex={1}
      />
    </div>
  );
};

export const Playing: Story = {
  args: {
    cues: SAMPLE_CUES,
    clock: { position: 250_000 },
    duration: DURATION,
    windowDuration: 30_000,
  },
  render: () => <PlayingTimeline />,
};

/** All three "Timeline layout" setting modes, stacked for comparison. */
const LayoutsShowcase: FC = () => (
  <div className="flex max-w-3xl flex-col gap-4">
    {(['split', 'cues', 'overlay'] as const).map((layout) => (
      <div key={layout}>
        <p className="mb-1 font-mono text-xs text-ink-soft">{layout}</p>
        <div className="grid h-42">
          <Timeline
            cues={SAMPLE_CUES}
            clock={{ position: 261_300 }}
            duration={DURATION}
            windowDuration={30_000}
            selectedIndex={2}
            layout={layout}
            audioStreams={SAMPLE_AUDIO_STREAMS}
            selectedAudioIndex={1}
          />
        </div>
      </div>
    ))}
  </div>
);

export const Layouts: Story = {
  args: {
    cues: SAMPLE_CUES,
    clock: { position: 261_300 },
    duration: DURATION,
    windowDuration: 30_000,
  },
  render: () => <LayoutsShowcase />,
};
