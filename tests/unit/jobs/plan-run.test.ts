import { describe, expect, it } from 'vitest';

import { buildRunArgs } from '@main/ffmpeg';
import { createJobManager, planRun } from '@main/jobs';
import type { Job, JobSpecs } from '@shared/jobs';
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
  it('updates one subtitle job and keeps its cues attached through removal and reordering', () => {
    const tracks = [
      { index: 0, type: 'video', codec: 'h264' },
      { index: 1, type: 'subtitle', codec: 'subrip' },
      { index: 2, type: 'subtitle', codec: 'subrip', flags: ['forced'] },
      { index: 3, type: 'subtitle', codec: 'subrip' },
    ] as const;
    const source: FileDescriptor = {
      ...SOURCE,
      streamCount: tracks.length,
      remuxStreams: [...tracks],
    };
    const manager = createJobManager({ binaries: async () => undefined });
    const spec: JobSpecs['add-stream'] = {
      source,
      file: { path: '/media/edit.srt', name: 'edit.srt', container: 'srt' },
      replacesStream: 2,
      editedCues: [{ start: 100, end: 1000, text: 'First revision' }],
    };
    const edit = manager.create('add-stream', spec);
    const latest = manager.create('add-stream', {
      ...spec,
      editedCues: [{ start: 100, end: 1000, text: 'Latest revision' }],
    });
    expect(latest.id).toBe(edit.id);
    manager.create('remove-stream', { source, stream: tracks[1] });
    manager.create('reorder-streams', {
      source,
      streamOrder: [0, 1, 3, 2],
      defaultStreams: [2],
      streamMetadata: [{ target: 2, language: 'jpn', title: 'Edited title' }],
    });
    const plan = planRun(manager.list());
    expect(plan.inputs).toHaveLength(1);
    expect(plan.inputs[0]?.srt).toContain('Latest revision');
    const args = buildRunArgs(plan);
    expect(
      args.flatMap((arg, index) => (arg === '-map' ? [args[index + 1]] : []))
    ).toEqual(['0:0', '0:3', '1:0']);
    expect(args).toContain('0:s:2');
    expect(args).toContain('default+forced');
    expect(args).toContain('language=jpn');
    expect(args).toContain('title=Edited title');

    const removal = manager.create('remove-stream', {
      source,
      stream: tracks[2],
    });
    expect(planRun(manager.list()).inputs).toEqual([]);
    manager.discard(removal.id);
    expect(planRun(manager.list()).inputs[0]?.srt).toContain('Latest revision');
    manager.discard(edit.id);
    expect(planRun(manager.list()).inputs).toEqual([]);
  });

  it('requires explicit removal of PGS tracks before remuxing to MP4', () => {
    const pgs = {
      index: 1,
      type: 'subtitle',
      codec: 'hdmv_pgs_subtitle',
    } as const;
    const source: FileDescriptor = {
      ...SOURCE,
      streamCount: 2,
      remuxStreams: [{ index: 0, type: 'video', codec: 'h264' }, pgs],
    };
    const manager = createJobManager({
      binaries: async () => undefined,
      editedOutputFormat: 'mp4',
    });
    manager.create('add-stream', {
      source,
      file: { path: '/m/eng.srt', name: 'eng.srt' },
    });
    expect(() => planRun(manager.list())).toThrow(
      'MP4 cannot store subtitle track #1'
    );
    manager.create('remove-stream', { source, stream: pgs });
    expect(buildRunArgs(planRun(manager.list()))).not.toContain('0:1');
  });

  it.each([
    ['mkv', 'subrip', 'mp4', 'mov_text'],
    ['mp4', 'mov_text', 'mkv', 'srt'],
  ] as const)(
    'replans a %s file with %s subtitles for %s output using %s',
    (input, codec, output, newCodec) => {
      const source: FileDescriptor = {
        path: `/m/clip.${input}`,
        name: `clip.${input}`,
        streamCount: 3,
        remuxStreams: [
          { index: 0, type: 'video', codec: 'h264' },
          { index: 2, type: 'audio', codec: 'aac' },
          { index: 4, type: 'subtitle', codec, title: 'English' },
        ],
      };
      const manager = createJobManager({ binaries: async () => undefined });
      const remove = manager.create('remove-stream', {
        source,
        stream: { index: 2, type: 'audio', codec: 'aac' },
      });
      manager.setEditedOutputFormat(output);
      expect(manager.runs()[0]?.id).toBe(remove.runId);
      const outputPath = `/m/clip.edited.${output}`;
      expect(manager.list()[0]?.input.outputPath).toBe(outputPath);
      expect(manager.runs()[0]?.command).toContain(`-c:1 ${newCodec}`);
      expect(buildRunArgs(planRun(manager.list()))).toEqual(
        expect.arrayContaining([
          '0:4',
          '-c:1',
          newCodec,
          'title=English',
          outputPath,
        ])
      );
      manager.setEditedOutputFormat('source');
      expect(manager.list()[0]?.input.outputPath).toBe(
        `/m/clip.edited.${input}`
      );
    }
  );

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

  it('leaves embedded tracks alone in an MP4 removal', () => {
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
    expect(buildRunArgs(plan)).toContain('copy');
    expect(buildRunArgs(plan)).not.toContain('mov_text');
  });

  it.each([
    ['mp4', 'mov_text'],
    ['mkv', 'copy'],
    ['webm', 'webvtt'],
  ])(
    'keeps a %s source container for a generated subtitle using %s',
    (extension, codec) => {
      const spec: JobSpecs['add-stream'] = {
        source: {
          path: `/m/clip.${extension}`,
          name: `clip.${extension}`,
          streamCount: 3,
        },
        file: { path: '/m/merged.srt', name: 'merged.srt' },
        cues: [{ start: 100, end: 200, text: 'One' }],
      };
      const manager = createJobManager({ binaries: async () => undefined });
      const job = manager.create('add-stream', spec);
      const { outputPath } = job.input;
      const plan = planRun([job]);
      expect(outputPath).toBe(`/m/clip.edited.${extension}`);
      const args = buildRunArgs(plan);
      expect(args).toEqual(
        expect.arrayContaining(['language=mul', outputPath])
      );
      expect(args).not.toContain('-c:s');
      if (codec === 'copy') expect(args).not.toContain('-c:3');
      else expect(args).toEqual(expect.arrayContaining(['-c:3', codec]));
    }
  );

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

  it.each(['mp4', 'mkv'] as const)(
    'handles overlapping cues automatically in a %s run alongside a removal',
    (extension) => {
      const source = {
        path: `/m/clip.${extension}`,
        name: `clip.${extension}`,
        streamCount: 3,
      };
      const audio = { index: 1, type: 'audio', codec: 'aac' } as const;
      const spec: JobSpecs['add-stream'] = {
        source,
        file: { path: '/m/merged.srt', name: 'merged.srt' },
        subtitleTitle: 'English + Japanese',
        cues: [
          { start: 100, end: 300, text: 'One' },
          { start: 200, end: 400, text: 'Two' },
        ],
      };
      const manager = createJobManager({ binaries: async () => undefined });
      manager.create('remove-stream', { source, stream: audio });
      manager.create('add-stream', spec);
      const outputPath = `/m/clip.edited.${extension}`;
      const jobs = manager.list();
      expect(jobs.map((job) => job.input.outputPath)).toEqual([
        outputPath,
        outputPath,
      ]);
      expect(manager.runs()).toEqual([
        expect.objectContaining({
          command: expect.stringContaining(outputPath),
        }),
      ]);
      const plan = planRun(jobs);
      const args = buildRunArgs(plan);
      expect(args.at(-1)).toBe(outputPath);
      expect(args).toContain('title=English + Japanese');
      expect(args).not.toContain('-c:1');
      if (extension === 'mkv') {
        expect(args).not.toContain('-c:2');
        expect(args.slice(-3)).toEqual([
          '-max_interleave_delta',
          '0',
          outputPath,
        ]);
        expect(plan.inputs[0]?.srt).toBe(
          '1\n00:00:00,100 --> 00:00:00,300\nOne\n\n2\n00:00:00,200 --> 00:00:00,400\nTwo\n\n'
        );
      } else {
        expect(args).toEqual(expect.arrayContaining(['-c:2', 'mov_text']));
        expect(plan.inputs[0]?.srt).toBe(
          '1\n00:00:00,100 --> 00:00:00,200\nOne\n\n2\n00:00:00,200 --> 00:00:00,300\nOne\nTwo\n\n3\n00:00:00,300 --> 00:00:00,400\nTwo\n\n'
        );
      }
    }
  );
});
