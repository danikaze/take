import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import type { FC } from 'react';

import {
  PanelStreams,
  type PanelStreamsItem,
  type StreamFilter,
} from './index';

const meta = {
  title: 'shared/PanelStreams',
  component: PanelStreams,
} satisfies Meta<typeof PanelStreams>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The wireframe's sample.mkv streams. */
const SAMPLE_ITEMS: readonly PanelStreamsItem[] = [
  {
    stream: {
      index: 0,
      type: 'video',
      codec: 'h264',
      title: 'Main video',
      width: 1920,
      height: 1080,
      frameRate: 23.976,
      flags: ['default'],
    },
  },
  {
    stream: {
      index: 1,
      type: 'audio',
      codec: 'aac',
      language: 'jpn',
      title: 'Japanese 5.1',
      channelLayout: '5.1',
      sampleRate: 48000,
      bitrate: 320000,
      flags: ['default'],
    },
  },
  {
    stream: {
      index: 2,
      type: 'audio',
      codec: 'ac3',
      language: 'eng',
      title: 'English stereo',
      channelLayout: '2.0',
      sampleRate: 48000,
      bitrate: 192000,
    },
  },
  {
    stream: {
      index: 3,
      type: 'subtitle',
      codec: 'ass',
      language: 'jpn',
      title: 'Japanese (full)',
      cueCount: 512,
    },
  },
  {
    stream: {
      index: 4,
      type: 'subtitle',
      codec: 'srt',
      language: 'eng',
      title: 'English (full)',
      cueCount: 498,
    },
  },
  {
    stream: {
      index: 5,
      type: 'attachment',
      codec: 'ttf',
      fileName: 'OpenSans-Bold.ttf',
      mimeType: 'application/x-truetype-font',
      readonly: true,
    },
  },
];

const InteractivePanel: FC = () => {
  const [filter, setFilter] = useState<StreamFilter>('all');
  const [selectedIndices, setSelectedIndices] = useState<readonly number[]>([]);
  const [removed, setRemoved] = useState<readonly number[]>([]);

  const items = SAMPLE_ITEMS.map((item) =>
    removed.includes(item.stream.index)
      ? { ...item, staged: 'removed' as const }
      : item
  );

  return (
    <div className="h-96 max-w-2xl">
      <PanelStreams
        items={items}
        filter={filter}
        selectedIndices={selectedIndices}
        onFilterChange={setFilter}
        onSelectStream={(index, additive) =>
          setSelectedIndices((current) =>
            additive
              ? current.includes(index)
                ? current.filter((entry) => entry !== index)
                : [...current, index]
              : [index]
          )
        }
        onRemoveStream={(index) =>
          setRemoved((current) =>
            current.includes(index)
              ? current.filter((i) => i !== index)
              : [...current, index]
          )
        }
        onAddStream={() => undefined}
        onEditStream={() => undefined}
        onExtractStream={() => undefined}
      />
    </div>
  );
};

export const Interactive: Story = {
  args: { items: SAMPLE_ITEMS },
  render: () => <InteractivePanel />,
};

export const WithStagedChanges: Story = {
  args: {
    items: [
      ...SAMPLE_ITEMS.slice(0, 5),
      {
        stream: {
          index: 6,
          type: 'subtitle',
          codec: 'srt',
          language: 'eng',
          title: 'English (forced)',
          cueCount: 87,
        },
        staged: 'added',
      },
    ],
    selectedIndices: [4],
    onAddStream: () => undefined,
  },
  render: (args) => (
    <div className="h-96 max-w-2xl">
      <PanelStreams {...args} />
    </div>
  ),
};

export const Empty: Story = {
  args: { items: [], filter: 'subtitle' },
  render: (args) => (
    <div className="max-w-2xl">
      <PanelStreams {...args} />
    </div>
  ),
};

/** A bitmap subtitle stream: its extract action is disabled, with the reason as tooltip. */
export const WithBitmapSubtitle: Story = {
  args: {
    items: [
      ...SAMPLE_ITEMS.slice(0, 5),
      {
        stream: {
          index: 6,
          type: 'subtitle',
          codec: 'hdmv_pgs_subtitle',
          language: 'eng',
          title: 'English (signs)',
          flags: ['forced'],
        },
        extractBlocked: 'not-text-subtitle',
      },
    ],
    selectedIndices: [6],
    onExtractStream: () => undefined,
    onRemoveStream: () => undefined,
  },
  render: (args) => (
    <div className="h-96 max-w-2xl">
      <PanelStreams {...args} />
    </div>
  ),
};

/** While ffprobe runs (right after a file opens). */
export const Loading: Story = {
  args: { items: [], loading: true },
  render: (args) => (
    <div className="max-w-2xl">
      <PanelStreams {...args} />
    </div>
  ),
};

/** No ffprobe resolves: the panel skeleton offers the way to Settings. */
export const FfprobeUnavailable: Story = {
  args: {
    items: [],
    probeError: 'binary-unavailable',
    onSetUpFfmpeg: () => undefined,
  },
  render: (args) => (
    <div className="max-w-2xl">
      <PanelStreams {...args} />
    </div>
  ),
};

/** ffprobe rejected the file. */
export const Unreadable: Story = {
  args: { items: [], probeError: 'unreadable' },
  render: (args) => (
    <div className="max-w-2xl">
      <PanelStreams {...args} />
    </div>
  ),
};
