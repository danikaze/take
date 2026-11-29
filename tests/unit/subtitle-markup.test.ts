import { describe, expect, it } from 'vitest';

import {
  parseSubtitleMarkup,
  stripSubtitleMarkup,
  subtitleAlignment,
} from '@shared/utils/subtitle-markup';

describe('subtitleAlignment', () => {
  it('reads every keypad position, including in a combined override block', () => {
    for (let alignment = 1; alignment <= 9; alignment++) {
      expect(subtitleAlignment(`{\\i1\\an${alignment}\\b1}Cue`)).toBe(
        alignment
      );
    }
  });

  it('uses the first valid override and defaults to bottom center', () => {
    expect(subtitleAlignment('{\\an8}Cue{\\an3}')).toBe(8);
    expect(subtitleAlignment('{\\an10}{\\t(\\an8)}Cue')).toBe(2);
    expect(subtitleAlignment('Cue \\an8')).toBe(2);
  });
});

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
      parseSubtitleMarkup('{\\an8}{\\bord2}Sign <c.yellow>class</c> a < b')
    ).toEqual([{ text: 'Sign ' }, { text: 'class' }, { text: ' a < b' }]);
  });

  it('applies and resets inline ASS styles and BGR primary colors', () => {
    expect(
      parseSubtitleMarkup(
        '{\\b1\\i1\\u1\\s1\\fnArial\\fs24\\1c&H0000FF&}Styled' +
          '{\\i0\\c&HFF0000&}Blue{\\r}Plain'
      )
    ).toEqual([
      {
        text: 'Styled',
        bold: true,
        italic: true,
        underline: true,
        strikeout: true,
        color: '#FF0000',
        fontFamily: 'Arial',
        fontSize: 24,
      },
      {
        text: 'Blue',
        bold: true,
        underline: true,
        strikeout: true,
        color: '#0000FF',
        fontFamily: 'Arial',
        fontSize: 24,
      },
      { text: 'Plain' },
    ]);
  });

  it('renders strikeout and inherits nested font attributes from converted ASS', () => {
    expect(
      parseSubtitleMarkup(
        '<s><font face="Arial" size="24"><font color="#ff0000">A</font>B</font></s>C'
      )
    ).toEqual([
      {
        text: 'A',
        strikeout: true,
        fontFamily: 'Arial',
        fontSize: 24,
        color: '#ff0000',
      },
      { text: 'B', strikeout: true, fontFamily: 'Arial', fontSize: 24 },
      { text: 'C' },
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
