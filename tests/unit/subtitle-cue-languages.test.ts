import { expect, it } from 'vitest';

import { matchCueLanguages } from '../../src/renderer/shared/subtitle-cue-languages';

it('prefers previously matched tracks but orders lanes by source stream index', () => {
  const cues = [
    'Japanese only',
    'shared phrase',
    'English only',
    'Other',
    'Target only',
  ].map((text) => ({ start: 0, end: 1000, text }));
  const sources = [
    {
      key: 1,
      language: 'eng',
      texts: new Set(['English only', 'shared phrase']),
    },
    {
      key: 2,
      language: 'jpn',
      texts: new Set(['Japanese only', 'shared phrase']),
    },
    { key: 3, language: 'fra', texts: new Set(['Other']) },
    { key: 4, language: 'deu', texts: new Set(['Target only']) },
  ];

  expect(matchCueLanguages(cues, 4, sources)).toEqual({
    byCue: ['jpn', 'jpn', 'eng', 'fra', undefined],
    order: ['eng', 'jpn', 'fra'],
  });
});
