import { describe, expect, it } from 'vitest';

import {
  parseSubtitleMarkup,
  stripSubtitleMarkup,
} from '@shared/utils/subtitle-markup';

describe('parseSubtitleMarkup', () => {
  it('returns one plain run for text without tags', () => {
    expect(parseSubtitleMarkup('Where are we?')).toEqual([
      { text: 'Where are we?' },
    ]);
  });

  it('styles the text inside i, b and u, nesting included', () => {
    expect(parseSubtitleMarkup('Run <i>now</i>!')).toEqual([
      { text: 'Run ' },
      { text: 'now', italic: true },
      { text: '!' },
    ]);
    expect(
      parseSubtitleMarkup('<b>Bold <i>and italic</i></b> <u>under</u>')
    ).toEqual([
      { text: 'Bold ', bold: true },
      { text: 'and italic', bold: true, italic: true },
      { text: ' ' },
      { text: 'under', underline: true },
    ]);
  });

  it('reads font colors, quoted or bare, and tolerates upper-case tags', () => {
    expect(
      parseSubtitleMarkup('<font color="#ffcc00">gold</font> plain')
    ).toEqual([{ text: 'gold', color: '#ffcc00' }, { text: ' plain' }]);
    expect(parseSubtitleMarkup("<FONT COLOR='yellow'>a</FONT>")).toEqual([
      { text: 'a', color: 'yellow' },
    ]);
    expect(parseSubtitleMarkup('<font color=red>a</font>')).toEqual([
      { text: 'a', color: 'red' },
    ]);
  });

  it('drops unknown tags and ASS override blocks without styling anything', () => {
    expect(
      parseSubtitleMarkup('{\\an8}{\\i1}Sign{\\i0} <c.yellow>class</c> a < b')
    ).toEqual([
      { text: 'Sign' },
      { text: ' ' },
      { text: 'class' },
      { text: ' a < b' },
    ]);
  });

  it('keeps line breaks inside runs and survives unbalanced closes', () => {
    expect(parseSubtitleMarkup('<i>one\ntwo</i></i>three')).toEqual([
      { text: 'one\ntwo', italic: true },
      { text: 'three' },
    ]);
    expect(parseSubtitleMarkup('')).toEqual([]);
  });
});

describe('stripSubtitleMarkup', () => {
  it('removes every tag and block, keeping the text', () => {
    expect(stripSubtitleMarkup('<i>Run</i> {\\an8}<b>now</b>!')).toBe(
      'Run now!'
    );
    expect(stripSubtitleMarkup('plain')).toBe('plain');
  });
});
