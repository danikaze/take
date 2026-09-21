import type { Meta, StoryObj } from '@storybook/react-vite';

import { OpenMediaErrorDialog } from './index';

const meta = {
  title: 'shared/OpenMediaErrorDialog',
  component: OpenMediaErrorDialog,
} satisfies Meta<typeof OpenMediaErrorDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shared no-op for the action props. */
const noop = (): void => undefined;

export const NotFound: Story = {
  args: {
    open: true,
    fileName: 'episode-02.mkv',
    kind: 'not-found',
    onClose: noop,
  },
};

export const NotAFile: Story = {
  args: {
    open: true,
    fileName: 'season-01.mkv',
    kind: 'not-a-file',
    onClose: noop,
  },
};

export const Unreadable: Story = {
  args: {
    open: true,
    fileName: 'episode-02.mkv',
    kind: 'unreadable',
    onClose: noop,
  },
};

export const NoPath: Story = {
  args: {
    open: true,
    fileName: 'clipboard.mp4',
    kind: 'no-path',
    onClose: noop,
  },
};
