import type { Meta, StoryObj } from '@storybook/react-vite';

import { FileInfo } from './index';

const meta = {
  title: 'ui/FileInfo',
  component: FileInfo,
} satisfies Meta<typeof FileInfo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllDetails: Story = {
  args: {
    file: {
      name: 'sample.mkv',
      container: 'mkv',
      duration: 1_452_000,
      size: 373293056,
    },
  },
};

export const NameOnly: Story = {
  args: { file: { name: 'sample.mkv' } },
};

export const Formats: Story = {
  args: { file: { name: 'sample.mkv' } },
  render: () => (
    <div className="flex flex-col gap-2 text-sm">
      <FileInfo
        file={{
          name: 'movie.mkv',
          container: 'matroska',
          duration: 7_345_000,
          size: 1503238554,
        }}
      />
      <FileInfo file={{ name: 'clip.mp4', duration: 59_000, size: 46387 }} />
      <FileInfo file={{ name: 'subs.srt', size: 720 }} />
      <FileInfo
        file={{ name: 'in-a-status-bar.mkv', size: 373293056 }}
        className="font-mono text-[11px]"
      />
    </div>
  ),
};
