import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createProgressParser } from '@main/ffmpeg';
import type { ProgressBlock } from '@main/ffmpeg';

/** A captured `-progress pipe:1` stream: an extraction of the multitrack asset under `-re`. */
const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'fixtures',
  'progress',
  'sample-multitrack.mkv.progress'
);

/** Feeds every line and collects the completed blocks. */
function parseAll(lines: readonly string[]): ProgressBlock[] {
  const parser = createProgressParser();
  const blocks: ProgressBlock[] = [];
  for (const line of lines) {
    const block = parser.push(line);
    if (block) blocks.push(block);
  }
  return blocks;
}

describe('createProgressParser', () => {
  it('parses the captured stream into one block per progress= line', async () => {
    const text = await readFile(FIXTURE, 'utf8');
    const blocks = parseAll(text.split('\n'));
    expect(blocks).toHaveLength(7);
    expect(blocks[0]).toEqual({
      outTime: 2508,
      totalSize: 0,
      speed: 5.02,
      end: false,
    });
    // `speed= 2.5x` — ffmpeg pads the value.
    expect(blocks[1]?.speed).toBe(2.5);
    expect(blocks.at(-1)).toEqual({
      outTime: 6000,
      totalSize: 150,
      speed: 1.71,
      end: true,
    });
  });

  it('completes nothing until a progress= line arrives', () => {
    const parser = createProgressParser();
    expect(parser.push('out_time_us=1000000')).toBeUndefined();
    expect(parser.push('speed=1.5x')).toBeUndefined();
    expect(parser.push('progress=continue')).toEqual({
      outTime: 1000,
      speed: 1.5,
      end: false,
    });
    // The next block starts empty.
    expect(parser.push('progress=end')).toEqual({ end: true });
  });

  it('reads out_time_ms as microseconds (ffmpeg misnames it) and the clock as a last resort', () => {
    expect(parseAll(['out_time_ms=2508000', 'progress=continue'])[0]).toEqual({
      outTime: 2508,
      end: false,
    });
    expect(
      parseAll(['out_time=01:02:03.500000', 'progress=continue'])[0]
    ).toEqual({ outTime: 3_723_500, end: false });
    expect(
      parseAll([
        'out_time_us=4000',
        'out_time_ms=9000',
        'out_time=00:00:09.000000',
        'progress=continue',
      ])[0]?.outTime
    ).toBe(4);
  });

  it('drops N/A and negative values (what ffmpeg prints before the first packet)', () => {
    expect(
      parseAll([
        'out_time_us=N/A',
        'out_time_ms=-9223372036854775808',
        'out_time=-577014:32:22.577000',
        'total_size=N/A',
        'speed=N/A',
        'progress=continue',
      ])[0]
    ).toEqual({ end: false });
  });

  it('accepts the exponent form of speed and ignores lines without a key', () => {
    expect(
      parseAll(['speed=1.2e+03x', 'not a field', '', 'progress=end'])[0]
    ).toEqual({ speed: 1200, end: true });
  });
});
