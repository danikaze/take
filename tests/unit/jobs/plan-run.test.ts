import { describe, expect, it } from 'vitest';

import { planRun } from '@main/jobs';
import type { Job } from '@shared/jobs';
import type { FileDescriptor } from '@shared/media';

const SOURCE: FileDescriptor = {
  path: '/media/sample.mkv',
  name: 'sample.mkv',
  duration: 6023,
  streamCount: 7,
};

/** An extract job of `SOURCE`'s stream. */
function extract(
  index: number,
  type: 'subtitle' | 'audio',
  codec: string,
  outputPath: string,
  source: FileDescriptor = SOURCE
): Job {
  return {
    id: `extract-${index}`,
    type: 'extract-stream',
    status: 'running',
    runId: 'run',
    input: { source, stream: { index, type, codec }, outputPath },
  };
}

describe('planRun', () => {
  it('plans an extract job: a text subtitle converts to SRT, audio copies', () => {
    expect(
      planRun([extract(3, 'subtitle', 'subrip', '/media/sample.eng.srt')])
    ).toEqual({
      source: { path: '/media/sample.mkv', duration: 6023, streamCount: 7 },
      inputs: [],
      outputs: [
        {
          kind: 'extract',
          path: '/media/sample.eng.srt',
          streamIndex: 3,
          codec: 'srt',
        },
      ],
      overwrite: false,
    });
    expect(
      planRun([extract(1, 'audio', 'aac', '/media/sample.eng.mka')]).outputs
    ).toEqual([
      {
        kind: 'extract',
        path: '/media/sample.eng.mka',
        streamIndex: 1,
        codec: 'copy',
      },
    ]);
  });

  it('refuses a bitmap subtitle extract (nothing to write as SRT)', () => {
    expect(() =>
      planRun([
        extract(5, 'subtitle', 'hdmv_pgs_subtitle', '/media/sample.eng.srt'),
      ])
    ).toThrow("can't be extracted yet");
  });

  it('folds the structural jobs of a source into one edited output, with the added files as inputs', () => {
    const jobs: Job[] = [
      {
        id: 'remove',
        type: 'remove-stream',
        status: 'running',
        runId: 'run',
        input: {
          source: SOURCE,
          stream: { index: 2, type: 'audio', codec: 'aac' },
          outputPath: '/media/sample.edited.mkv',
        },
      },
      {
        id: 'add',
        type: 'add-stream',
        status: 'running',
        runId: 'run',
        input: {
          source: SOURCE,
          file: { path: '/media/spa.srt', name: 'spa.srt' },
          outputPath: '/media/sample.edited.mkv',
        },
      },
      extract(3, 'subtitle', 'subrip', '/media/sample.eng.srt'),
    ];
    expect(planRun(jobs)).toEqual({
      source: { path: '/media/sample.mkv', duration: 6023, streamCount: 7 },
      inputs: [{ path: '/media/spa.srt' }],
      outputs: [
        {
          kind: 'edited',
          path: '/media/sample.edited.mkv',
          removedStreams: [2],
          addedStreams: [{ input: 0, streamIndex: 0, language: 'spa' }],
          subtitleCodec: 'copy',
        },
        {
          kind: 'extract',
          path: '/media/sample.eng.srt',
          streamIndex: 3,
          codec: 'srt',
        },
      ],
      overwrite: false,
    });
  });

  it('converts subtitles for an MP4 edited copy and carries only the facts the source has', () => {
    const plan = planRun([
      {
        id: 'remove',
        type: 'remove-stream',
        status: 'running',
        runId: 'run',
        input: {
          source: { path: '/media/clip.MP4', name: 'clip.MP4' },
          stream: { index: 1, type: 'audio', codec: 'aac' },
          outputPath: '/media/clip.edited.MP4',
        },
      },
    ]);
    expect(plan.source).toEqual({ path: '/media/clip.MP4' });
    expect(plan.outputs[0]).toMatchObject({ subtitleCodec: 'mov_text' });
  });

  it('refuses an empty run and jobs on different sources', () => {
    expect(() => planRun([])).toThrow('at least one job');
    expect(() =>
      planRun([
        extract(3, 'subtitle', 'subrip', '/media/sample.eng.srt'),
        extract(1, 'audio', 'aac', '/media/other.eng.mka', {
          path: '/media/other.mkv',
          name: 'other.mkv',
        }),
      ])
    ).toThrow('one source');
  });
});
