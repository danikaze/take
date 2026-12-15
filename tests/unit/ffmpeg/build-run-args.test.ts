import { describe, expect, it } from 'vitest';

import { buildRunArgs } from '@main/ffmpeg';
import type { RunPlan } from '@main/ffmpeg';

const SOURCE = { path: '/m/sample.mkv', duration: 6023, streamCount: 7 };

describe('buildRunArgs', () => {
  it('extracts a text subtitle as SRT and any other stream as a copy', () => {
    const plan: RunPlan = {
      source: SOURCE,
      inputs: [],
      outputs: [
        {
          kind: 'extract',
          path: '/m/sample.eng.srt',
          streamIndex: 3,
          codec: 'srt',
        },
        {
          kind: 'extract',
          path: '/m/sample.jpn.mka',
          streamIndex: 2,
          codec: 'copy',
        },
      ],
      overwrite: false,
    };
    expect(buildRunArgs(plan)).toEqual([
      '-n',
      '-i',
      '/m/sample.mkv',
      '-map',
      '0:3',
      '-c:s',
      'srt',
      '/m/sample.eng.srt',
      '-map',
      '0:2',
      '-c',
      'copy',
      '/m/sample.jpn.mka',
    ]);
  });

  it('copies an edited output with removals, additions and their tags by output index', () => {
    const plan: RunPlan = {
      source: SOURCE,
      inputs: [{ path: '/m/spa.srt' }, { path: '/m/commentary.mka' }],
      outputs: [
        {
          kind: 'edited',
          path: '/m/sample.edited.mkv',
          removedStreams: [2],
          addedStreams: [
            {
              input: 0,
              streamIndex: 0,
              language: 'spa',
              title: 'Spanish',
            },
            { input: 1, streamIndex: 0, language: 'eng' },
          ],
        },
      ],
      overwrite: true,
    };
    // 7 streams − 1 removed = 6 kept: the added streams are #6 and #7.
    expect(buildRunArgs(plan)).toEqual([
      '-y',
      '-i',
      '/m/sample.mkv',
      '-i',
      '/m/spa.srt',
      '-i',
      '/m/commentary.mka',
      '-map',
      '0',
      '-map',
      '-0:d',
      '-map',
      '-0:2',
      '-map',
      '1:0',
      '-map',
      '2:0',
      '-c',
      'copy',
      '-metadata:s:6',
      'language=spa',
      '-metadata:s:6',
      'title=Spanish',
      '-metadata:s:7',
      'language=eng',
      '-max_interleave_delta',
      '0',
      '/m/sample.edited.mkv',
    ]);
  });

  it('maps disposition changes across reordered, added and replaced tracks', () => {
    const added = { input: 0, streamIndex: 0, flagChanges: { forced: true } };
    const args = buildRunArgs({
      source: { path: '/m/sample.mkv' },
      inputs: [{ path: '/m/extra.srt' }, { path: '/m/cues.srt' }],
      outputs: [
        {
          kind: 'edited',
          path: '/m/edited.mkv',
          removedStreams: [],
          addedStreams: [added],
          streamOrderWithAdditions: [2, added, 0],
          defaultStreams: [2],
          streamFlagChanges: new Map<
            number,
            { default?: boolean; comment?: boolean }
          >([
            [2, { default: false }],
            [0, { comment: true }],
          ]),
          subtitleReplacements: new Map([
            [
              0,
              {
                input: 1,
                streamIndex: 0,
                flags: ['forced', 'hearing_impaired'],
              },
            ],
          ]),
        },
      ],
      overwrite: false,
    });
    expect(args.filter((arg) => arg.startsWith('-disposition'))).toEqual([
      '-disposition:0',
      '-disposition:1',
      '-disposition:2',
    ]);
    expect(args[args.indexOf('-disposition:0') + 1]).toBe('-default');
    expect(args[args.indexOf('-disposition:1') + 1]).toBe('+forced');
    expect(args[args.indexOf('-disposition:2') + 1]).toBe(
      'forced+hearing_impaired+comment'
    );
  });

  it('encodes only the newly mapped MP4 subtitle after reordering', () => {
    const added = { input: 0, streamIndex: 0, codec: 'mov_text' } as const;
    const plan: RunPlan = {
      source: { path: '/m/sample.mp4' },
      inputs: [{ path: '/m/eng.srt' }],
      outputs: [
        {
          kind: 'edited',
          path: '/m/sample.edited.mp4',
          removedStreams: [],
          addedStreams: [added],
          streamOrderWithAdditions: [2, added, 0],
          defaultStreams: [],
        },
      ],
      overwrite: false,
    };
    expect(buildRunArgs(plan).slice(5)).toEqual([
      '-map',
      '0:2',
      '-map',
      '1:0',
      '-map',
      '0:0',
      '-c',
      'copy',
      '-disposition:0',
      '-default',
      '-c:1',
      'mov_text',
      '/m/sample.edited.mp4',
    ]);
  });

  it('lets the edited output and the extracts share one invocation, in plan order', () => {
    const plan: RunPlan = {
      source: SOURCE,
      inputs: [],
      outputs: [
        {
          kind: 'edited',
          path: '/m/sample.edited.mkv',
          removedStreams: [1],
          addedStreams: [],
        },
        {
          kind: 'extract',
          path: '/m/sample.eng.mka',
          streamIndex: 1,
          codec: 'copy',
        },
      ],
      overwrite: false,
    };
    const args = buildRunArgs(plan);
    expect(args.slice(args.indexOf('-max_interleave_delta'))).toEqual([
      '-max_interleave_delta',
      '0',
      '/m/sample.edited.mkv',
      '-map',
      '0:1',
      '-c',
      'copy',
      '/m/sample.eng.mka',
    ]);
    expect(args.indexOf('/m/sample.edited.mkv')).toBeLessThan(
      args.indexOf('/m/sample.eng.mka')
    );
    expect(args.filter((arg) => arg === '-i')).toHaveLength(1);
  });

  it('refuses to add streams to a source of unknown stream count', () => {
    const plan: RunPlan = {
      source: { path: '/m/sample.mkv' },
      inputs: [{ path: '/m/spa.srt' }],
      outputs: [
        {
          kind: 'edited',
          path: '/m/sample.edited.mkv',
          removedStreams: [],
          addedStreams: [{ input: 0, streamIndex: 0 }],
        },
      ],
      overwrite: false,
    };
    expect(() => buildRunArgs(plan)).toThrow('stream count');
  });
});
