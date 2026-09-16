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
      path: '/media/sample.mkv',
      name: 'sample.mkv',
      container: 'mkv',
      duration: 1_452_000,
      size: 373293056,
    },
  },
};

export const NameOnly: Story = {
  args: { file: { path: '/media/sample.mkv', name: 'sample.mkv' } },
};

export const Formats: Story = {
  args: { file: { path: '/media/sample.mkv', name: 'sample.mkv' } },
  render: () => (
    <div className="flex flex-col gap-2 text-sm">
      <FileInfo
        file={{
          path: '/media/movie.mkv',
          name: 'movie.mkv',
          container: 'matroska',
          duration: 7_345_000,
          size: 1503238554,
        }}
      />
      <FileInfo
        file={{
          path: '/media/clip.mp4',
          name: 'clip.mp4',
          duration: 59_000,
          size: 46387,
        }}
      />
      <FileInfo
        file={{ path: '/media/subs.srt', name: 'subs.srt', size: 720 }}
      />
      <FileInfo
        file={{
          path: '/media/in-a-status-bar.mkv',
          name: 'in-a-status-bar.mkv',
          size: 373293056,
        }}
        className="font-mono text-[11px]"
      />
    </div>
  ),
};
