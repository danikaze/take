import { describe, expect, it } from 'vitest';

import { createCueSnap } from '../../src/renderer/shared/cue-move';

describe('cue snapping', () => {
  const lane = [
    { start: 0, end: 400 },
    { start: 700, end: 1000 },
    { start: 1400, end: 1800 },
  ] as const;
  const target = { index: 1, ...lane[1] };

  it('leaves a 1 ms gap after an end or before a start', () => {
    const snap = createCueSnap(lane, [target], 100);

    expect(snap(-199, -700, 1000)).toBe(-299);
    expect(snap(350, -700, 1000)).toBe(399);
    expect(snap(-198, -700, 1000)).toBeUndefined();
    expect(snap(350, -700, 380)).toBeUndefined();
    expect(createCueSnap(lane, [target], 25)(350, -700, 1000)).toBeUndefined();
  });

  it('uses the closest stationary edge for a group', () => {
    const group = [target, { index: 2, ...lane[2] }];
    const snap = createCueSnap(lane, group, 100);

    expect(snap(-310, -700, 1000)).toBe(-299);
    expect(snap(399, -700, 1000)).toBeUndefined();
  });
});
