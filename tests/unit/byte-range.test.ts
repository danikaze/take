import { describe, expect, it } from 'vitest';

import { parseByteRange } from '@shared/utils/byte-range';

describe('parseByteRange', () => {
  it('asks for the whole resource without a header', () => {
    expect(parseByteRange(null, 1000)).toBe('full');
    expect(parseByteRange(undefined, 1000)).toBe('full');
  });

  it('parses an open-ended range — what a media element sends first', () => {
    expect(parseByteRange('bytes=0-', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseByteRange('bytes=500-', 1000)).toEqual({
      start: 500,
      end: 999,
    });
  });

  it('parses a closed range, clamping the end to the resource', () => {
    expect(parseByteRange('bytes=10-19', 1000)).toEqual({ start: 10, end: 19 });
    expect(parseByteRange('bytes=990-5000', 1000)).toEqual({
      start: 990,
      end: 999,
    });
    expect(parseByteRange(' bytes=0-0 ', 1000)).toEqual({ start: 0, end: 0 });
  });

  it('parses a suffix range as the last N bytes, clamped to the start', () => {
    expect(parseByteRange('bytes=-100', 1000)).toEqual({
      start: 900,
      end: 999,
    });
    expect(parseByteRange('bytes=-5000', 1000)).toEqual({
      start: 0,
      end: 999,
    });
  });

  it('is unsatisfiable past the end, for zero trailing bytes, or on an empty resource', () => {
    expect(parseByteRange('bytes=1000-', 1000)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=1000-2000', 1000)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=-0', 1000)).toBe('unsatisfiable');
    expect(parseByteRange('bytes=0-', 0)).toBe('unsatisfiable');
  });

  it('ignores what it cannot honor as a single byte range', () => {
    expect(parseByteRange('bytes=-', 1000)).toBe('full');
    expect(parseByteRange('bytes=0-100,200-300', 1000)).toBe('full');
    expect(parseByteRange('bytes=300-200', 1000)).toBe('full');
    expect(parseByteRange('items=0-10', 1000)).toBe('full');
    expect(parseByteRange('bytes=a-b', 1000)).toBe('full');
  });
});
