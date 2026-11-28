import { describe, expect, it } from 'vitest';

import { compileRuns } from '@main/jobs';
import type { Job } from '@shared/jobs';

const SAMPLE = { path: '/media/sample.mkv', name: 'sample.mkv' };
const OTHER = { path: '/media/other.mkv', name: 'other.mkv' };

/** A pending job on `source`. */
function job(
  id: string,
  source: typeof SAMPLE,
  type: Exclude<Job['type'], 'reorder-streams'>
): Job {
  const outputPath =
    type === 'extract-stream'
      ? `${source.path}.${id}.srt`
      : source.path.replace('.mkv', '.edited.mkv');
  const base = { id, status: 'pending' as const, runId: '' };
  if (type === 'add-stream') {
    return {
      ...base,
      type,
      input: {
        source,
        file: { path: `/media/${id}.srt`, name: `${id}.srt` },
        outputPath,
      },
    };
  }
  return {
    ...base,
    type,
    input: {
      source,
      stream: { index: 3, type: 'subtitle', codec: 'subrip' },
      outputPath,
    },
  };
}

describe('compileRuns', () => {
  it('groups every pending job of a source into one run, sources in first-appearance order', () => {
    const groups = compileRuns([
      job('a', SAMPLE, 'extract-stream'),
      job('b', OTHER, 'remove-stream'),
      job('c', SAMPLE, 'remove-stream'),
      job('d', SAMPLE, 'add-stream'),
    ]);
    expect(groups.map((group) => group.source.path)).toEqual([
      SAMPLE.path,
      OTHER.path,
    ]);
    expect(groups[0]?.jobs.map((entry) => entry.id)).toEqual(['a', 'c', 'd']);
    expect(groups[1]?.jobs.map((entry) => entry.id)).toEqual(['b']);
  });

  it('plans nothing for no jobs', () => {
    expect(compileRuns([])).toEqual([]);
  });
});
