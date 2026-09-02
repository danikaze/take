import { describe, expect, it } from 'vitest';

import { plural } from '@shared/utils/plural';

describe('plural', () => {
  it('returns the singular form only for exactly 1', () => {
    expect(plural(1, 'job', 'jobs')).toBe('job');
  });

  it('returns the plural form for any other count', () => {
    expect(plural(2, 'job', 'jobs')).toBe('jobs');
    expect(plural(42, 'cue', 'cues')).toBe('cues');
    expect(plural(1.5, 'job', 'jobs')).toBe('jobs');
  });

  it('returns the plural form for zero by default', () => {
    expect(plural(0, 'job', 'jobs')).toBe('jobs');
  });

  it('returns the zero form for zero when one is given', () => {
    expect(plural(0, 'job', 'jobs', 'no jobs')).toBe('no jobs');
  });
});
