import { expect, it } from 'vitest';

import { convertSubtitleToUtf8 } from '@main/jobs';
import { sanitizeSettings } from '@shared/api';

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
  expect(convertSubtitleToUtf8(bytes)).toEqual(Buffer.from(timing + text));
});

it('handles Unicode signatures, BOM-less UTF-16, and empty files', () => {
  const text = timing + '<i>日本語</i>\r\n';
  const expected = Buffer.from(text);
  for (const prefix of ['', '\uFEFF']) {
    expect(convertSubtitleToUtf8(Buffer.from(prefix + text))).toEqual(expected);
    const le = Buffer.from(prefix + text, 'utf16le');
    expect(convertSubtitleToUtf8(le)).toEqual(expected);
    expect(convertSubtitleToUtf8(le.swap16())).toEqual(expected);
  }
  expect(convertSubtitleToUtf8(Buffer.alloc(0))).toHaveLength(0);
});

it('preserves malformed Unicode rather than inserting replacement characters', () => {
  const malformed = Buffer.from([0xff, 0xfe, 0x41]);
  expect(convertSubtitleToUtf8(malformed)).toEqual(malformed);
});
