import type { Meta, StoryObj } from '@storybook/react-vite';

import type { Job } from '@renderer/shared/jobs';

import { JobCard } from './index';

const meta = {
  title: 'shared/JobCard',
  component: JobCard,
} satisfies Meta<typeof JobCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const SOURCE = { name: 'sample.mkv', container: 'mkv', size: 373293056 };

const EXTRACT_DONE: Job = {
  id: 'job-1',
  type: 'extract-stream',
  status: 'done',
  source: SOURCE,
  stream: {
    index: 4,
    type: 'subtitle',
    codec: 'srt',
    language: 'eng',
    cueCount: 498,
  },
  outputName: 'sample.eng.srt',
  command: 'ffmpeg -i sample.mkv -map 0:s:1 -c:s srt sample.eng.srt',
  elapsed: 2.1,
  log: '[srt @ 0x55d3] ...\nsize=      42kB time=00:24:10.00 bitrate=   0.2kbits/s speed=1.2e+03x',
};

const noop = (): void => undefined;

export const ExtractDone: Story = {
  args: {
    job: EXTRACT_DONE,
    onShowInFolder: noop,
    onOpenInEditor: noop,
    onDismiss: noop,
  },
};

export const AllStatuses: Story = {
  args: { job: EXTRACT_DONE },
  render: () => (
    <div className="flex max-w-2xl flex-col gap-3">
      <JobCard
        job={{
          id: 'job-2',
          type: 'add-stream',
          status: 'pending',
          source: SOURCE,
          file: { name: 'eng-forced.srt', size: 46387 },
          outputName: 'sample.edited.mkv',
          command:
            'ffmpeg -i sample.mkv -i eng-forced.srt -map 0 -map 1:0 -c copy sample.edited.mkv',
        }}
        onRun={noop}
        onDiscard={noop}
      />
      <JobCard
        job={{
          id: 'job-3',
          type: 'extract-stream',
          status: 'running',
          source: SOURCE,
          stream: { index: 1, type: 'audio', codec: 'aac', language: 'jpn' },
          outputName: 'sample.jpn.m4a',
          command: 'ffmpeg -i sample.mkv -map 0:a:0 -c copy sample.jpn.m4a',
          progress: 62,
          log: 'size=   12032kB time=00:14:58.12 bitrate= 320.1kbits/s speed= 411x',
        }}
        onCancel={noop}
      />
      <JobCard
        job={EXTRACT_DONE}
        onShowInFolder={noop}
        onOpenInEditor={noop}
        onDismiss={noop}
      />
      <JobCard
        job={{
          id: 'job-4',
          type: 'remove-stream',
          status: 'failed',
          source: SOURCE,
          stream: { index: 2, type: 'audio', codec: 'ac3', language: 'eng' },
          outputName: 'sample.edited.mkv',
          command:
            'ffmpeg -i sample.mkv -map 0 -map -0:a:1 -c copy sample.edited.mkv',
          error: 'sample.edited.mkv: Permission denied',
          log: '[matroska @ 0x7f8] Failed to open output\nsample.edited.mkv: Permission denied',
        }}
        onRetry={noop}
        onDismiss={noop}
      />
    </div>
  ),
};
