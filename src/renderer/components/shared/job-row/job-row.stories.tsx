import type { Meta, StoryObj } from '@storybook/react-vite';

import type { Job } from '@shared/jobs';

import { JobRow } from './index';

const meta = {
  title: 'shared/JobRow',
  component: JobRow,
} satisfies Meta<typeof JobRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const SOURCE = {
  path: '/media/sample.mkv',
  name: 'sample.mkv',
  container: 'mkv',
  size: 373293056,
};

const EXTRACT_DONE: Job = {
  id: 'job-1',
  type: 'extract-stream',
  status: 'done',
  runId: 'run-1',
  input: {
    source: SOURCE,
    stream: {
      index: 4,
      type: 'subtitle',
      codec: 'srt',
      language: 'eng',
      cueCount: 498,
    },
    outputPath: '/media/sample.eng.srt',
  },
  result: { outputPath: '/media/sample.eng.srt', size: 43008 },
};

const noop = (): void => undefined;

export const ExtractDone: Story = {
  args: {
    job: EXTRACT_DONE,
    onShowInFolder: noop,
    onOpenInEditor: noop,
  },
};

export const AllTypes: Story = {
  args: { job: EXTRACT_DONE },
  render: () => (
    <div className="flex max-w-2xl flex-col divide-y divide-line-soft">
      <JobRow
        job={{
          id: 'job-2',
          type: 'add-stream',
          status: 'pending',
          runId: 'run-2',
          input: {
            source: SOURCE,
            file: {
              path: '/media/eng-forced.srt',
              name: 'eng-forced.srt',
              size: 46387,
            },
            outputPath: '/media/sample.edited.mkv',
          },
        }}
        onDiscard={noop}
      />
      <JobRow
        job={{
          id: 'job-3',
          type: 'extract-stream',
          status: 'pending',
          runId: 'run-2',
          input: {
            source: SOURCE,
            stream: { index: 1, type: 'audio', codec: 'aac', language: 'jpn' },
            outputPath: '/media/sample.jpn.mka',
          },
        }}
        onRunOnly={noop}
        onDiscard={noop}
      />
      <JobRow
        job={{
          id: 'job-4',
          type: 'remove-stream',
          status: 'failed',
          runId: 'run-3',
          input: {
            source: SOURCE,
            stream: { index: 2, type: 'audio', codec: 'ac3', language: 'eng' },
            outputPath: '/media/sample.edited.mkv',
          },
        }}
      />
      <JobRow job={EXTRACT_DONE} onShowInFolder={noop} onOpenInEditor={noop} />
    </div>
  ),
};
