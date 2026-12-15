import { describe, expect, it } from 'vitest';

import {
  BITMAP_SUBTITLE_CODECS,
  isEditableSubtitle,
  isPreviewPlayableAudio,
  streamFlagOptions,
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

describe('streamFlagOptions', () => {
  const subtitle = { type: 'subtitle', codec: 'subrip' } as const;
  const audio = { type: 'audio', codec: 'aac' } as const;

  it('limits subtitles to the flags retained by each output', () => {
    expect(streamFlagOptions('mkv', subtitle).flags).toEqual([
      'default',
      'forced',
      'original',
      'comment',
      'hearing_impaired',
      'descriptions',
    ]);
    expect(streamFlagOptions('mp4', subtitle).flags).toEqual([
      'default',
      'forced',
      'comment',
      'captions',
      'descriptions',
    ]);
    expect(streamFlagOptions('webm', { ...subtitle, codec: 'webvtt' })).toEqual(
      {
        flags: ['default', 'forced', 'captions', 'descriptions'],
        exclusive: ['captions', 'descriptions'],
      }
    );
    expect(streamFlagOptions('webm', audio).flags).toEqual(['default']);
  });

  it('uses one control for each MP4 track kind', () => {
    expect(
      streamFlagOptions('mp4', { type: 'video', codec: 'h264' }).flags
    ).toEqual(['default', 'comment']);
    expect(streamFlagOptions('mp4', audio)).toMatchObject({
      flags: [
        'default',
        'dub',
        'comment',
        'hearing_impaired',
        'visual_impaired',
      ],
      aliases: {
        hearing_impaired: 'captions',
        visual_impaired: 'descriptions',
      },
    });
    expect(streamFlagOptions('mp4', subtitle).aliases).toEqual({
      captions: 'hearing_impaired',
      descriptions: 'visual_impaired',
    });
  });

  it('restricts transport stream flags to supported audio and DVB subtitles', () => {
    for (const extension of ['ts', 'mts', 'm2ts']) {
      const options = streamFlagOptions(extension, audio);
      expect(options.flags).toEqual([
        'hearing_impaired',
        'visual_impaired',
        'clean_effects',
      ]);
      expect(options.exclusive).toEqual(options.flags);
      expect(streamFlagOptions(extension, subtitle).flags).toEqual([]);
      expect(
        streamFlagOptions(extension, { ...subtitle, codec: 'dvb_subtitle' })
          .flags
      ).toEqual(['hearing_impaired']);
    }
  });

  it('keeps only Default for QuickTime and 3GPP outputs', () => {
    for (const extension of ['mov', 'm4v', '3gp', '3g2']) {
      expect(streamFlagOptions(extension, audio)).toEqual({
        flags: ['default'],
        autoDefault: true,
      });
    }
  });

  it('hides flag controls for attachments and unsupported formats', () => {
    expect(
      streamFlagOptions('mkv', { type: 'attachment', codec: 'png' }).flags
    ).toEqual([]);
    for (const extension of ['avi', 'wmv', 'flv', 'ogv', 'unknown']) {
      expect(streamFlagOptions(extension, audio).flags).toEqual([]);
    }
  });
});
