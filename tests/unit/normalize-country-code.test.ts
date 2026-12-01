import { expect, it } from 'vitest';

import { normalizeCountryCode } from '../../src/renderer/shared/normalize-country-code';

it.each([
  ['JP', 'JP'],
  ['jp', 'JP'],
  ['SV', 'SV'],
  ['sv', 'SE'],
  ['swe', 'SE'],
  ['ja', 'JP'],
  ['hrv', 'HR'],
  ['hr', 'HR'],
  ['hr-BA', 'BA'],
  [' JPN ', 'JP'],
  ['jpn-JP', 'JP'],
  [' en_GB ', 'GB'],
  ['en-US', 'US'],
  ['ar-SA', 'SA'],
  ['ar-EG', 'EG'],
  ['pt-BR', 'BR'],
  ['zh-Hant-TW', 'TW'],
  ['fre-CA', 'CA'],
  ['GB-ENG', 'GB-ENG'],
  ['UK', 'GB'],
  ['uk', 'UA'],
  ['ru', 'RU'],
  ['rus', 'RU'],
  ['eng', undefined],
  ['por', undefined],
  ['mul', undefined],
  ['und', undefined],
  ['zxx', undefined],
  ['es-419', undefined],
  ['xx-ZZ', undefined],
  ['eng+jpn', undefined],
  ['', undefined],
  [undefined, undefined],
])('normalizes %s to %s', (code, expected) => {
  expect(normalizeCountryCode(code)).toBe(expected);
});
