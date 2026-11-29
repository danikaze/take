import { describe, expect, it } from 'vitest';

import { buildRunArgs } from '@main/ffmpeg';
import { planRun } from '@main/jobs';
import { isJobSpec, orderStreamReferences, type Job } from '@shared/jobs';
import type { StreamDescriptor } from '@shared/media';
import { organizeStreamRows } from '@shared/media/organize-streams';

const streams: StreamDescriptor[] = [
  { index: 0, type: 'video', codec: 'h264' },
  { index: 1, type: 'audio', codec: 'aac', language: 'fre' },
  { index: 2, type: 'subtitle', codec: 'subrip', language: 'ger' },
  {
    index: 3,
    type: 'audio',
    codec: 'aac',
    language: 'eng',
    title: 'Commentary',
  },
  { index: 4, type: 'subtitle', codec: 'subrip', language: 'eng' },
  { index: 5, type: 'audio', codec: 'aac', language: 'jpn' },
  {
    index: 6,
    type: 'subtitle',
    codec: 'subrip',
    language: 'mul',
    title: 'English + Japanese',
  },
  { index: 7, type: 'subtitle', codec: 'subrip', language: 'und' },
  { index: 8, type: 'subtitle', codec: 'subrip', language: 'jpn' },
  { index: 9, type: 'subtitle', codec: 'subrip', language: 'en-GB' },
];

describe('Organize streams', () => {
  it('removes title matches regardless of language preferences or purge options', () => {
    const tracks: StreamDescriptor[] = [
      { index: 0, type: 'video', codec: 'h264', title: 'Main video' },
      {
        index: 1,
        type: 'subtitle',
        codec: 'subrip',
        language: 'spa',
        title: 'Latinoamerica',
      },
      {
        index: 2,
        type: 'subtitle',
        codec: 'subrip',
        language: 'spa',
        title: 'Spanish',
      },
      { index: 3, type: 'audio', codec: 'aac', title: 'Commentary' },
      { index: 4, type: 'subtitle', codec: 'subrip', language: 'spa' },
    ];
    const plan = organizeStreamRows(
      tracks,
      ['es'],
      {
        nameStreams: 'add-missing',
        removeTitleMatches: ['LATINO', 'commentary'],
        purge: { audio: false, subtitle: false },
      },
      new Map()
    );

    expect(plan.removals.map(({ index }) => index)).toEqual([1, 3]);
    expect(plan.titles).toEqual([[4, 'Spanish']]);
  });

  it('ignores stale stream indices during probing and keeps live tracks when the probe changes', () => {
    const savedOrder = [2, 0, 1];
    const additions = ['staged'];
    const placements = [{ jobId: 'staged', beforeIndex: 1 }];

    expect(
      orderStreamReferences([], additions, placements, savedOrder)
    ).toEqual(['staged']);
    expect(
      orderStreamReferences([0, 2, 3], additions, placements, savedOrder)
    ).toEqual([2, 0, 3, 'staged']);
  });

  it('sorts canonical, unnamed and custom titles within a tag with naming on or off', () => {
    const spanish: StreamDescriptor[] = [
      {
        index: 1,
        type: 'subtitle',
        codec: 'subrip',
        language: 'spa',
        title: 'Latin American',
      },
      { index: 2, type: 'subtitle', codec: 'subrip', language: 'eng' },
      { index: 4, type: 'subtitle', codec: 'subrip', language: 'spa' },
      {
        index: 3,
        type: 'subtitle',
        codec: 'subrip',
        language: 'spa',
        title: 'spanish',
      },
    ];
    const plan = organizeStreamRows(
      spanish,
      ['en', 'ja', 'es'],
      { nameStreams: 'add-missing', purge: { audio: false, subtitle: false } },
      new Map()
    );

    const withoutNaming = organizeStreamRows(
      spanish,
      ['en', 'ja', 'es'],
      { nameStreams: 'unchanged', purge: { audio: false, subtitle: false } },
      new Map()
    );

    expect(withoutNaming.ordered.map(({ index }) => index)).toEqual([
      2, 3, 4, 1,
    ]);
    expect(withoutNaming.titles).toEqual([]);
    expect(plan.ordered.map(({ index }) => index)).toEqual([2, 3, 4, 1]);
    expect(plan.titles).toEqual([
      [2, 'English'],
      [4, 'Spanish'],
      [3, 'Spanish'],
    ]);

    const removeNames = organizeStreamRows(
      spanish,
      ['en', 'ja', 'es'],
      {
        nameStreams: 'remove-canonical',
        purge: { audio: false, subtitle: false },
      },
      new Map()
    );
    expect(removeNames.ordered.map(({ index }) => index)).toEqual([2, 3, 4, 1]);
    expect(removeNames.titles).toEqual([[3, '']]);
  });

  it('orders audio and subtitles independently, keeps ties stable and names unlisted languages', () => {
    const plan = organizeStreamRows(
      streams,
      ['ja', 'en'],
      { nameStreams: 'add-missing', purge: { audio: false, subtitle: false } },
      new Map()
    );

    expect(plan.ordered.map(({ index }) => index)).toEqual([
      0, 5, 8, 3, 4, 1, 9, 6, 2, 7,
    ]);
    expect(plan.titles).toEqual([
      [1, 'French'],
      [2, 'German'],
      [4, 'English'],
      [5, 'Japanese'],
      [8, 'Japanese'],
      [9, 'English'],
    ]);
    expect(plan.removals).toEqual([]);
  });

  it('keeps merged and unknown subtitles when purging and maps titles to reordered output indexes', () => {
    const plan = organizeStreamRows(
      streams,
      ['ja', 'en'],
      { nameStreams: 'add-missing', purge: { audio: true, subtitle: true } },
      new Map()
    );
    expect(plan.removals.map(({ index }) => index)).toEqual([1, 2]);

    const source = {
      path: '/m/source.mkv',
      name: 'source.mkv',
      streamCount: streams.length,
    };
    const outputPath = '/m/source.edited.mkv';
    const jobs: Job[] = [
      {
        id: 'organize',
        runId: 'run',
        status: 'pending',
        type: 'reorder-streams',
        input: {
          source,
          outputPath,
          defaultStreams: [],
          streamOrder: plan.ordered.map(({ index }) => index),
          streamTitles: plan.titles,
        },
      },
      ...plan.removals.map((stream): Job => ({
        id: `remove-${stream.index}`,
        runId: 'run',
        status: 'pending',
        type: 'remove-stream',
        input: { source, outputPath, stream },
      })),
    ];
    expect(isJobSpec('reorder-streams', jobs[0]?.input)).toBe(true);
    const args = buildRunArgs(planRun(jobs));
    const maps = args.flatMap((arg, index) =>
      arg === '-map' ? [args[index + 1]] : []
    );
    expect(maps).toEqual([
      '0:0',
      '0:5',
      '0:8',
      '0:3',
      '0:4',
      '0:9',
      '0:6',
      '0:7',
    ]);
    const titles = args.flatMap((arg, index) =>
      arg.startsWith('-metadata:s:') ? [[arg, args[index + 1]]] : []
    );
    expect(titles).toEqual([
      ['-metadata:s:1', 'title=Japanese'],
      ['-metadata:s:2', 'title=Japanese'],
      ['-metadata:s:4', 'title=English'],
      ['-metadata:s:5', 'title=English'],
    ]);
  });

  it('interleaves a staged merge in the output even when its next embedded track is removed', () => {
    const source = {
      path: '/m/source.mkv',
      name: 'source.mkv',
      streamCount: 4,
    };
    const outputPath = '/m/source.edited.mkv';
    const jobs: Job[] = [
      {
        id: 'merge',
        runId: 'run',
        status: 'pending',
        type: 'add-stream',
        input: {
          source,
          outputPath,
          file: { path: '/m/merged.srt', name: 'merged.srt' },
          subtitleTitle: 'English + Japanese',
          cues: [{ start: 0, end: 1000, text: 'Hello' }],
        },
      },
      {
        id: 'organize',
        runId: 'run',
        status: 'pending',
        type: 'reorder-streams',
        input: {
          source,
          outputPath,
          streamOrder: [0, 1, 2, 3],
          defaultStreams: [],
          streamTitles: [[3, '']],
          addedStreamPlacements: [
            { jobId: 'discarded', beforeIndex: 1 },
            { jobId: 'merge', beforeIndex: 2 },
          ],
        },
      },
      {
        id: 'remove',
        runId: 'run',
        status: 'pending',
        type: 'remove-stream',
        input: {
          source,
          outputPath,
          stream: { index: 2, type: 'subtitle', codec: 'subrip' },
        },
      },
    ];
    expect(isJobSpec('reorder-streams', jobs[1]?.input)).toBe(true);
    const args = buildRunArgs(planRun(jobs));
    expect(
      args.flatMap((arg, index) => (arg === '-map' ? [args[index + 1]] : []))
    ).toEqual(['0:0', '0:1', '1:0', '0:3']);
    expect(
      args.flatMap((arg, index) =>
        arg.startsWith('-metadata:s:') ? [[arg, args[index + 1]]] : []
      )
    ).toEqual([
      ['-metadata:s:2', 'language=mul'],
      ['-metadata:s:2', 'title=English + Japanese'],
      ['-metadata:s:3', 'title='],
    ]);
  });
});
