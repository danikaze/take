import type { Meta, StoryObj } from '@storybook/react-vite';

import { ExecutionLog } from './index';

const meta = {
  title: 'ui/ExecutionLog',
  component: ExecutionLog,
} satisfies Meta<typeof ExecutionLog>;

export default meta;
type Story = StoryObj<typeof meta>;

const SAMPLE_LOG = `Input #0, matroska,webm, from 'sample.mkv':
  Duration: 00:24:12.40, start: 0.000000, bitrate: 2011 kb/s
  Stream #0:0: Video: h264 (High), yuv420p, 1920x1080, 23.98 fps
  Stream #0:1(jpn): Audio: aac (LC), 48000 Hz, 5.1, fltp
Output #0, srt, to 'sample.eng.srt':
size=      42kB time=00:24:10.00 bitrate=   0.2kbits/s speed=1.2e+03x`;

export const Collapsed: Story = {
  args: { children: SAMPLE_LOG },
};

export const Open: Story = {
  args: { children: SAMPLE_LOG, defaultOpen: true },
};
