import type { Meta, StoryObj } from '@storybook/react-vite';

import { Path } from './index';

const meta = {
  title: 'ui/Path',
  component: Path,
} satisfies Meta<typeof Path>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Truncated: Story = {
  args: {
    path: '/home/editor/projects/take/tools/ffmpeg/bin/ffmpeg',
    className: 'w-52',
    onOpenFolder: () => undefined,
  },
};

export const Relative: Story = {
  args: {
    path: 'projects/take/media/season-01/episode.mkv',
    className: 'w-52',
    onOpenFolder: () => undefined,
  },
};

export const Filename: Story = {
  args: {
    path: '/home/editor/projects/take/media/sample.mkv',
    label: 'sample.mkv',
    onOpenFolder: () => undefined,
  },
};
