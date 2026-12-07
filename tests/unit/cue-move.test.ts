import { describe, expect, it } from 'vitest';

import {
  createCueSnap,
  findLinkedCueEdges,
} from '../../src/renderer/shared/cue-move';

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

  it('snaps only the edge being resized and respects its bounds', () => {
    const snapStart = createCueSnap(lane, [target], 100, 'start');
    const snapEnd = createCueSnap(lane, [target], 100, 'end');

    expect(snapStart(-200, -700, 100)).toBe(-299);
    expect(snapStart(350, -700, 1000)).toBeUndefined();
    expect(snapStart(-200, -250, 100)).toBeUndefined();
    expect(snapEnd(350, -100, 1000)).toBe(399);
    expect(snapEnd(-200, -700, 1000)).toBeUndefined();
    expect(snapEnd(350, -100, 380)).toBeUndefined();
  });

  it('aligns to either edge of the other track, even at the moving cue index', () => {
    const otherLane = [
      { start: 50, end: 350 },
      { start: 850, end: 1250 },
    ];
    const move = createCueSnap(lane, [target], 100, 'move', otherLane);
    const resizeStart = createCueSnap(lane, [target], 100, 'start', otherLane);
    const resizeEnd = createCueSnap(lane, [target], 100, 'end', otherLane);

    expect(move(148, -700, 1000)).toBe(150);
    expect(move(248, -700, 1000)).toBe(250);
    expect(resizeStart(148, -700, 200)).toBe(150);
    expect(resizeEnd(-148, -200, 1000)).toBe(-150);
    expect(resizeEnd(248, -200, 1000)).toBe(250);
  });
});

describe('linked cue edges', () => {
  const lane = [
    { start: 0, end: 500 },
    { start: 550, end: 1000 },
    { start: 590, end: 1100 },
    { start: 480, end: 900 },
  ];

  it('locks the closest facing edges and respects both minimum durations', () => {
    const expected = {
      targets: [
        { index: 0, start: 0, end: 500, edge: 'end' },
        { index: 1, start: 550, end: 1000, edge: 'start' },
      ],
      minShift: -300,
      maxShift: 250,
    };
    expect(findLinkedCueEdges(lane, 0, 'end', 100, 2000, 200)).toEqual(
      expected
    );
    expect(findLinkedCueEdges(lane, 1, 'start', 100, 2000, 200)).toEqual({
      ...expected,
      targets: expected.targets.toReversed(),
    });
    expect(findLinkedCueEdges(lane, 0, 'end', 49, 2000, 200)).toBeUndefined();
    expect(
      findLinkedCueEdges(lane, 0, 'start', 100, 2000, 200)
    ).toBeUndefined();
  });
});
