import { Button } from '../button';
import { JobsIcon, OpenMediaIcon } from '../icons';
import { EmptyState } from './index';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta = {
  title: 'ui/EmptyState',
  component: EmptyState,
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DropZone: Story = {
  args: { title: '' },
  render: () => (
    <EmptyState
      icon={<OpenMediaIcon size={34} />}
      title="Drop a video here to start working"
      description="— or click anywhere to open a file (.mp4, .mkv, …)"
      className="h-64"
    />
  ),
};

export const NoJobs: Story = {
  args: { title: '' },
  render: () => (
    <EmptyState
      icon={<JobsIcon size={28} />}
      title="Nothing here yet"
      description="Open a media file in the Workspace tab and its operations (extract, apply changes, …) will show up here as background jobs."
    >
      <Button size="sm">Go to Workspace</Button>
    </EmptyState>
  ),
};
