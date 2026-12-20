import { expect, it } from 'vitest';

import { convertSubtitleToUtf8 } from '@main/jobs';
import { sanitizeSettings } from '@shared/api';
import { SUBTITLE_ENCODINGS } from '@shared/media/subtitle-encodings';

const timing = '1\r\n00:00:01,000 --> 00:00:03,000\r\n';

it('defaults to conversion and respects an explicit opt-out', () => {
  expect(sanitizeSettings({}).convertAddedSubtitlesToUtf8).toBe(true);
  expect(
    sanitizeSettings({ convertAddedSubtitlesToUtf8: false })
      .convertAddedSubtitlesToUtf8
  ).toBe(false);
});

it.each([
  ['Shift_JIS', '82b182f182c982bf82cd', 'こんにちは'],
  ['EUC-JP', 'a4b3a4f3a4cba4c1a4cf', 'こんにちは'],
  ['ISO-2022-JP', '1b244224332473244b2441244f1b2842', 'こんにちは'],
  ['Windows-1252', '80203530', '€ 50'],
  ['Western', '93436166e994', '“Café”'],
])('decodes %s with unchanged cue timing', (_name, hex, text) => {
  const bytes = Buffer.concat([Buffer.from(timing), Buffer.from(hex, 'hex')]);
  expect(convertSubtitleToUtf8(bytes).bytes).toEqual(
    Buffer.from(timing + text)
  );
});

it('supports every manual encoding and keeps readable text across malformed bytes', () => {
  for (const { value } of SUBTITLE_ENCODINGS) {
    if (value === 'auto' || value === 'original') continue;
    const ascii = Buffer.from('Test');
    const bytes =
      value === 'utf-16le'
        ? Buffer.from('Test', 'utf16le')
        : value === 'utf-16be'
          ? Buffer.from('Test', 'utf16le').swap16()
          : ascii;
    expect(convertSubtitleToUtf8(bytes, value).bytes, value).toEqual(ascii);
  }
  const damaged = Buffer.from('Espa\xf1ol', 'latin1');
  expect(convertSubtitleToUtf8(damaged, 'utf-8').bytes.toString()).toBe(
    'Espa�ol'
  );
  expect(convertSubtitleToUtf8(damaged, 'windows-1252').bytes.toString()).toBe(
    'Español'
  );
});

it('handles Unicode signatures, BOM-less UTF-16, and empty files', () => {
  const text = timing + '<i>日本語</i>\r\n';
  const expected = Buffer.from(text);
  for (const prefix of ['', '\uFEFF']) {
    expect(convertSubtitleToUtf8(Buffer.from(prefix + text)).bytes).toEqual(
      expected
    );
    const le = Buffer.from(prefix + text, 'utf16le');
    expect(convertSubtitleToUtf8(le).bytes).toEqual(expected);
    expect(convertSubtitleToUtf8(le.swap16()).bytes).toEqual(expected);
  }
  expect(convertSubtitleToUtf8(Buffer.alloc(0)).bytes).toHaveLength(0);
});

it('preserves malformed Unicode rather than inserting replacement characters', () => {
  const malformed = Buffer.from([0xff, 0xfe, 0x41]);
  expect(convertSubtitleToUtf8(malformed).bytes).toEqual(malformed);
});

it('reports the most important encoding outcome once per file', () => {
  expect(convertSubtitleToUtf8(Buffer.from('Hello'))).toMatchObject({
    level: 'debug',
  });
  expect(convertSubtitleToUtf8(Buffer.from('\uFEFFHello'))).toMatchObject({
    level: 'info',
  });
  expect(convertSubtitleToUtf8(Buffer.from([0xff, 0xfe, 0x41]))).toMatchObject({
    level: 'warn',
    summary: expect.stringContaining('Kept original'),
  });
  expect(convertSubtitleToUtf8(Buffer.from([0xf1]), 'utf-8')).toMatchObject({
    level: 'warn',
    summary: expect.stringContaining('replacing invalid'),
  });
  expect(convertSubtitleToUtf8(Buffer.from('�'))).toMatchObject({
    level: 'warn',
    summary: expect.stringContaining('already contains'),
  });
  const western = convertSubtitleToUtf8(
    Buffer.from(timing + 'Caf\xe9', 'latin1')
  );
  expect(western.level).toBe('info');
  expect(western.summary).toMatch(/Auto-detected .*\d+% confidence/);
});
