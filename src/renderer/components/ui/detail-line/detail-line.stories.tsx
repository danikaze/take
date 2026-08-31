import type { Meta, StoryObj } from '@storybook/react-vite';

import { DetailLine } from './index';

const meta = {
  title: 'ui/DetailLine',
  component: DetailLine,
} satisfies Meta<typeof DetailLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const File: Story = {
  args: { details: { container: 'mkv', duration: 1_452_000, size: 373293056 } },
};

export const VideoStream: Story = {
  args: { details: { resolution: [1920, 1080], frameRate: 23.976 } },
};

export const AudioStream: Story = {
  args: {
    details: { channelLayout: '5.1', sampleRate: 48000, bitrate: 320000 },
  },
};

export const CanonicalOrder: Story = {
  args: {
    details: {
      // Deliberately "everything at once": field order here is scrambled,
      // yet the rendered order is the component's canonical one.
      size: 373293056,
      frameRate: 23.976,
      container: 'mkv',
      cueCount: 1,
      resolution: [1920, 1080],
    },
  },
};

export const AllAbsentRendersNothing: Story = {
  args: { details: {} },
  render: (args) => (
    <div className="text-xs">
      [<DetailLine {...args} />] ← empty brackets: no stray separators or gaps
    </div>
  ),
};
