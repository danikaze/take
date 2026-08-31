import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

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

const DURATION = 1_452_400;
const CURRENT = 261_300;
const FRAME_DURATION = 1000 / 23.976;

const InteractivePanel: FC = () => {
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(CURRENT);
  const [volume, setVolume] = useState(60);
  const [audio, setAudio] = useState<number | undefined>(1);
  const [subtitle, setSubtitle] = useState<number | undefined>(4);

  return (
    <div className="h-96 max-w-2xl">
      <PanelVideo
        audioStreams={AUDIO_STREAMS}
        subtitleStreams={SUBTITLE_STREAMS}
        selectedAudioIndex={audio}
        selectedSubtitleIndex={subtitle}
        overlayText={
          subtitle !== undefined ? 'That is exactly the problem.' : undefined
        }
        playing={playing}
        current={current}
        duration={DURATION}
        volume={volume}
        onSelectAudio={setAudio}
        onSelectSubtitle={setSubtitle}
        onTogglePlay={() => setPlaying((state) => !state)}
        onSeek={setCurrent}
        onJumpBack={() => setCurrent((time) => Math.max(0, time - 5000))}
        onJumpForward={() =>
          setCurrent((time) => Math.min(DURATION, time + 5000))
        }
        onPreviousFrame={() => setCurrent((time) => time - FRAME_DURATION)}
        onNextFrame={() => setCurrent((time) => time + FRAME_DURATION)}
        onVolumeChange={setVolume}
      />
    </div>
  );
};

export const Interactive: Story = {
  args: {
    audioStreams: AUDIO_STREAMS,
    subtitleStreams: SUBTITLE_STREAMS,
    current: CURRENT,
    duration: DURATION,
    volume: 60,
  },
  render: () => <InteractivePanel />,
};

export const SubtitlesOff: Story = {
  args: {
    audioStreams: AUDIO_STREAMS,
    subtitleStreams: SUBTITLE_STREAMS,
    selectedAudioIndex: 1,
    playing: true,
    current: CURRENT,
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
    overlayText: 'That is exactly the problem.',
    current: CURRENT,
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
