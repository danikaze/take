import { describe, expect, it } from 'vitest';

import {
  isJobSpec,
  isJobType,
  JOB_TYPES,
  subtitleSnapshotError,
} from '@shared/jobs';
import { isFileDescriptor, isStreamDescriptor } from '@shared/media';

const SOURCE = { path: '/media/sample.mkv', name: 'sample.mkv' };
const STREAM = { index: 4, type: 'subtitle', codec: 'srt' };

describe('isJobType', () => {
  it('accepts every job type and nothing else', () => {
    for (const type of JOB_TYPES) expect(isJobType(type)).toBe(true);
    expect(isJobType('merge-subtitles')).toBe(false);
    expect(isJobType(undefined)).toBe(false);
  });
});

describe('isFileDescriptor', () => {
  it('requires a non-empty path and a name', () => {
    expect(isFileDescriptor(SOURCE)).toBe(true);
    expect(isFileDescriptor({ ...SOURCE, path: '' })).toBe(false);
    expect(isFileDescriptor({ path: '/x' })).toBe(false);
    expect(isFileDescriptor('sample.mkv')).toBe(false);
  });
});

describe('isStreamDescriptor', () => {
  it('requires an integer index, a known type and a codec', () => {
    expect(isStreamDescriptor(STREAM)).toBe(true);
    expect(isStreamDescriptor({ ...STREAM, index: 1.5 })).toBe(false);
    expect(isStreamDescriptor({ ...STREAM, type: 'thumbnail' })).toBe(false);
    expect(isStreamDescriptor({ index: 0, type: 'video' })).toBe(false);
  });
});

describe('isJobSpec', () => {
  it('preserves zero-duration cues and identifies reversed timings without text', () => {
    const cue = { start: 100, end: 100, text: 'private' };
    const file = {
      path: '/media/merged.srt',
      name: 'merged.srt',
      container: 'srt',
    };
    const spec = {
      source: SOURCE,
      file,
      cues: [cue, { ...cue, text: '日本語' }],
      subtitleTitle: 'English + Japanese',
    };
    expect(isJobSpec('add-stream', spec)).toBe(true);
    const cues = [cue, { ...cue, end: 99 }];
    expect(isJobSpec('add-stream', { ...spec, cues })).toBe(false);
    expect(subtitleSnapshotError(cues)).toBe('cue 2 ends before it starts');
  });

  it('accepts a spec with the fields its type needs', () => {
    expect(
      isJobSpec('extract-stream', { source: SOURCE, stream: STREAM })
    ).toBe(true);
    expect(isJobSpec('remove-stream', { source: SOURCE, stream: STREAM })).toBe(
      true
    );
    expect(isJobSpec('add-stream', { source: SOURCE, file: SOURCE })).toBe(
      true
    );
  });

  it('rejects a missing source, a missing type-specific field, and non-objects', () => {
    expect(isJobSpec('extract-stream', { stream: STREAM })).toBe(false);
    expect(isJobSpec('extract-stream', { source: SOURCE })).toBe(false);
    expect(isJobSpec('add-stream', { source: SOURCE, stream: STREAM })).toBe(
      false
    );
    expect(isJobSpec('add-stream', null)).toBe(false);
    expect(isJobSpec('add-stream', 'nope')).toBe(false);
  });
});
