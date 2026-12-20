import { expect, it } from 'vitest';

import {
  sameSubtitleTrack,
  type SubtitleTrack,
} from '../../src/renderer/shared/subtitle-duplicates';

const unicode: SubtitleTrack = {
  index: 7,
  cues: [
    { start: 0, end: 1000, text: '♪ Canción ♪' },
    { start: 1000, end: 2000, text: '¿Ōta?' },
  ],
};
const western: SubtitleTrack = {
  index: 8,
  sourceEncoding: 'windows-1252',
  cues: [
    { start: 0, end: 1000, text: '? Canción ?' },
    { start: 1000, end: 2000, text: '¿?ta?' },
  ],
};

it('matches Western substitutions in either order and canonical Unicode equivalents', () => {
  expect(sameSubtitleTrack(western, unicode)).toBe(true);
  expect(sameSubtitleTrack(unicode, western)).toBe(true);
  expect(
    sameSubtitleTrack(unicode, {
      ...unicode,
      cues: unicode.cues.map((cue) => ({
        ...cue,
        text: cue.text.normalize('NFD'),
      })),
    })
  ).toBe(true);
});

it('requires ordered cues with the same timings and representable text', () => {
  const [first, second] = unicode.cues;
  for (const cues of [
    [],
    [first!],
    [second!, first!],
    [{ ...first!, start: 1 }, second!],
    [{ ...first!, end: 999 }, second!],
    [{ ...first!, text: '♪ Cancion ♪' }, second!],
    [{ ...first!, text: '! Canción !' }, second!],
    [{ ...first!, text: '€ Canción €' }, second!],
    [{ ...first!, text: '� Canción �' }, second!],
  ])
    expect(sameSubtitleTrack(western, { ...unicode, cues })).toBe(false);
  expect(
    sameSubtitleTrack({ ...western, sourceEncoding: 'utf-8' }, unicode)
  ).toBe(false);
  expect(
    sameSubtitleTrack({ ...western, cues: [] }, { ...unicode, cues: [] })
  ).toBe(false);
});
