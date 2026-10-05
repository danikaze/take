import { describe, expect, it } from 'vitest';

import {
  BITMAP_SUBTITLE_CODECS,
  isEditableSubtitle,
  isPreviewPlayableAudio,
  subtitleCodecKind,
  TEXT_SUBTITLE_CODECS,
} from '@shared/media';

describe('subtitleCodecKind', () => {
  it('classifies every listed codec', () => {
    for (const codec of TEXT_SUBTITLE_CODECS) {
      expect(subtitleCodecKind(codec)).toBe('text');
    }
    for (const codec of BITMAP_SUBTITLE_CODECS) {
      expect(subtitleCodecKind(codec)).toBe('bitmap');
    }
  });

  it('treats an unlisted codec as unknown', () => {
    expect(subtitleCodecKind('eia_608')).toBe('unknown');
    expect(subtitleCodecKind('')).toBe('unknown');
  });
});

describe('isEditableSubtitle', () => {
  it('is true only for text subtitle streams', () => {
    expect(
      isEditableSubtitle({ index: 3, type: 'subtitle', codec: 'subrip' })
    ).toBe(true);
    expect(
      isEditableSubtitle({
        index: 3,
        type: 'subtitle',
        codec: 'hdmv_pgs_subtitle',
      })
    ).toBe(false);
    expect(isEditableSubtitle({ index: 1, type: 'audio', codec: 'aac' })).toBe(
      false
    );
  });
});

describe('isPreviewPlayableAudio', () => {
  it('accepts the codecs Chromium decodes', () => {
    for (const codec of ['aac', 'mp3', 'opus', 'vorbis', 'flac', 'pcm_s16le']) {
      expect(isPreviewPlayableAudio(codec)).toBe(true);
    }
  });

  it('rejects the film codecs Chromium skips, and anything unknown', () => {
    for (const codec of ['ac3', 'eac3', 'dts', 'truehd', 'mp2', '']) {
      expect(isPreviewPlayableAudio(codec)).toBe(false);
    }
  });
});
