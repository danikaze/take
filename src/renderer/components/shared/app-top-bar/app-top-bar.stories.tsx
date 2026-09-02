import type { Meta, StoryObj } from '@storybook/react-vite';

import { AppTopBar } from './index';

const meta = {
  title: 'shared/AppTopBar',
  component: AppTopBar,
} satisfies Meta<typeof AppTopBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoFileLoaded: Story = {
  args: { title: 'Media Tool App', onOpenMedia: () => undefined },
};

export const FileLoaded: Story = {
  args: {
    title: 'Media Tool App',
    file: {
      name: 'sample.mkv',
      container: 'mkv',
      duration: 1_452_000,
      size: 373293056,
    },
    onOpenMedia: () => undefined,
    onCloseFile: () => undefined,
  },
};
