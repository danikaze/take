import type { Meta, StoryObj } from '@storybook/react-vite';

import { JobRow } from '@renderer/components/shared/job-row';
import type { Job, Run } from '@shared/jobs';

import { RunCard } from './index';

const meta = {
  title: 'shared/RunCard',
  component: RunCard,
} satisfies Meta<typeof RunCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const SOURCE = {
  path: '/media/sample.mkv',
  name: 'sample.mkv',
  container: 'mkv',
  size: 373293056,
};

const noop = (): void => undefined;

const REMOVE: Job = {
  id: 'job-remove',
  type: 'remove-stream',
  status: 'pending',
  runId: 'run-planned',
  input: {
    source: SOURCE,
    stream: { index: 2, type: 'audio', codec: 'ac3', language: 'eng' },
    outputPath: '/media/sample.edited.mkv',
  },
};

const ADD: Job = {
  id: 'job-add',
  type: 'add-stream',
  status: 'pending',
  runId: 'run-planned',
  input: {
    source: SOURCE,
    file: {
      path: '/media/eng-forced.srt',
      name: 'eng-forced.srt',
      size: 46387,
    },
    outputPath: '/media/sample.edited.mkv',
  },
};

const EXTRACT: Job = {
  id: 'job-extract',
  type: 'extract-stream',
  status: 'pending',
  runId: 'run-planned',
  input: {
    source: SOURCE,
    stream: { index: 4, type: 'subtitle', codec: 'srt', language: 'eng' },
    outputPath: '/media/sample.eng.srt',
  },
};

/** A planned run merging the source's structural changes with an extraction. */
const PLANNED: Run = {
  id: 'run-planned',
  status: 'planned',
  source: SOURCE,
  jobIds: [REMOVE.id, ADD.id, EXTRACT.id],
  command:
    'ffmpeg -n -i /media/sample.mkv -i /media/eng-forced.srt -map 0 -map -0:d -map -0:2 -map 1:0 -c copy /media/sample.edited.mkv -map 0:4 -c:s srt /media/sample.eng.srt',
};

export const Planned: Story = {
  args: { run: PLANNED, children: null, onRun: noop },
  render: (args) => (
    <div className="max-w-2xl">
      <RunCard {...args}>
        <li>
          <JobRow job={REMOVE} onDiscard={noop} />
        </li>
        <li>
          <JobRow job={ADD} onDiscard={noop} />
        </li>
        <li>
          <JobRow job={EXTRACT} onRunOnly={noop} onDiscard={noop} />
        </li>
      </RunCard>
    </div>
  ),
};

export const AllStatuses: Story = {
  args: { run: PLANNED, children: null },
  render: () => (
    <div className="flex max-w-2xl flex-col gap-3">
      <RunCard run={PLANNED} onRun={noop}>
        <li>
          <JobRow job={REMOVE} onDiscard={noop} />
        </li>
        <li>
          <JobRow job={EXTRACT} onRunOnly={noop} onDiscard={noop} />
        </li>
      </RunCard>
      <RunCard
        run={{
          id: 'run-running',
          status: 'running',
          source: SOURCE,
          jobIds: ['job-audio'],
          command:
            'ffmpeg -n -i /media/sample.mkv -map 0:1 -c copy /media/sample.jpn.mka',
          progress: { percent: 62, outTime: 898_120, speed: 411 },
          log: 'Input #0, matroska,webm, from /media/sample.mkv:\nStream mapping:\n  Stream #0:1 -> #0:0 (copy)',
        }}
        onCancel={noop}
      >
        <li>
          <JobRow
            job={{
              id: 'job-audio',
              type: 'extract-stream',
              status: 'running',
              runId: 'run-running',
              input: {
                source: SOURCE,
                stream: {
                  index: 1,
                  type: 'audio',
                  codec: 'aac',
                  language: 'jpn',
                },
                outputPath: '/media/sample.jpn.mka',
              },
            }}
          />
        </li>
      </RunCard>
      <RunCard
        run={{
          id: 'run-done',
          status: 'done',
          source: SOURCE,
          jobIds: ['job-done'],
          command:
            'ffmpeg -n -i /media/sample.mkv -map 0:4 -c:s srt /media/sample.eng.srt',
          elapsed: 2.1,
          log: 'Input #0, matroska,webm, from /media/sample.mkv:\n[out#0/srt @ 0x1] muxing overhead: unknown',
        }}
        onDismiss={noop}
      >
        <li>
          <JobRow
            job={{
              ...EXTRACT,
              id: 'job-done',
              status: 'done',
              runId: 'run-done',
              result: { outputPath: '/media/sample.eng.srt', size: 43008 },
            }}
            onShowInFolder={noop}
            onOpenInEditor={noop}
          />
        </li>
      </RunCard>
      <RunCard
        run={{
          id: 'run-failed',
          status: 'failed',
          source: SOURCE,
          jobIds: ['job-failed'],
          command:
            'ffmpeg -n -i /media/sample.mkv -map 0 -map -0:d -map -0:2 -c copy /media/sample.edited.mkv',
          error: {
            kind: 'exit',
            exitCode: 1,
            excerpt: 'sample.edited.mkv: Permission denied',
          },
          log: '[matroska @ 0x7f8] Failed to open output\nsample.edited.mkv: Permission denied',
          elapsed: 0.4,
        }}
        onRetry={noop}
        onDismiss={noop}
      >
        <li>
          <JobRow
            job={{
              ...REMOVE,
              id: 'job-failed',
              status: 'failed',
              runId: 'run-failed',
            }}
          />
        </li>
      </RunCard>
    </div>
  ),
};
