import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseSrt } from '@main/ffmpeg';

/** `tests/fixtures/srt` — what ffmpeg wrote for each text subtitle stream of the assets. */
const FIXTURES_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'fixtures',
  'srt'
);

describe('parseSrt', () => {
  it('parses the captured fixtures of the multitrack asset', async () => {
    const names = (await readdir(FIXTURES_DIR)).filter((name) =>
      name.startsWith('sample-multitrack.mkv.')
    );
    expect(names.sort()).toEqual([
      'sample-multitrack.mkv.3.srt',
      'sample-multitrack.mkv.4.srt',
      'sample-multitrack.mkv.5.srt',
    ]);
    const english = parseSrt(
      await readFile(
        path.join(FIXTURES_DIR, 'sample-multitrack.mkv.3.srt'),
        'utf8'
      )
    );
    expect(english).toEqual([
      { start: 500, end: 2000, text: 'Where are we?' },
      { start: 2500, end: 4000, text: "Quiet. Someone's coming." },
      { start: 4500, end: 5800, text: '<i>Run!</i>' },
    ]);
    const forced = parseSrt(
      await readFile(
        path.join(FIXTURES_DIR, 'sample-multitrack.mkv.5.srt'),
        'utf8'
      )
    );
    expect(forced).toEqual([{ start: 4500, end: 5800, text: '[sign: EXIT]' }]);
  });

  it('tolerates a BOM, CRLF endings, missing numbers, position hints and dot fractions', () => {
    const text =
      '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500 X1:100 X2:200\r\nfirst line\r\nsecond line\r\n\r\n' +
      '01:02:03.4 --> 01:02:04.45\r\nno number\r\n\r\n\r\n' +
      'junk without timing\r\n';
    expect(parseSrt(text)).toEqual([
      { start: 1000, end: 2500, text: 'first line\nsecond line' },
      { start: 3_723_400, end: 3_724_450, text: 'no number' },
    ]);
  });

  it('keeps inline tags verbatim and returns nothing for empty input', () => {
    expect(
      parseSrt('1\n00:00:00,000 --> 00:00:01,000\n<b>bold</b> {\\an8}top\n')
    ).toEqual([{ start: 0, end: 1000, text: '<b>bold</b> {\\an8}top' }]);
    expect(parseSrt('')).toEqual([]);
    expect(parseSrt('\n\n')).toEqual([]);
  });
});
