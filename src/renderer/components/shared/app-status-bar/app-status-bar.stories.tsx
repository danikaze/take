import type { Meta, StoryObj } from '@storybook/react-vite';

import { AppStatusBar } from './index';

const meta = {
  title: 'shared/AppStatusBar',
  component: AppStatusBar,
} satisfies Meta<typeof AppStatusBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {
  args: {
    jobsStatus: 'no background jobs',
    onJobsClick: () => undefined,
  },
};

export const Busy: Story = {
  args: {
    file: {
      path: '~/videos/sample.mkv',
      name: 'sample.mkv',
      container: 'matroska',
      size: 373293056,
    },
    jobsStatus: '2 jobs running · 1 pending',
    onJobsClick: () => undefined,
  },
};

export const NonClickableJobs: Story = {
  args: {
    file: { path: '/media/sample.mkv', name: 'sample.mkv', size: 373293056 },
    jobsStatus: 'no background jobs',
  },
};

export const FfmpegWarning: Story = {
  args: {
    file: { path: '/media/sample.mkv', name: 'sample.mkv', size: 373293056 },
    jobsStatus: 'no background jobs',
    onJobsClick: () => undefined,
    warning: 'ffmpeg and ffprobe not available · set up',
    onWarningClick: () => undefined,
  },
};
