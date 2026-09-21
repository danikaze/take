import { describe, expect, it } from 'vitest';

import {
  GENERIC_BINARY_MIME_TYPE,
  isVideoFileName,
  VIDEO_FILE_EXTENSIONS,
  videoMimeType,
} from '@shared/utils/video-file';

describe('isVideoFileName', () => {
  it('accepts recognized video container extensions', () => {
    expect(isVideoFileName('sample.mp4')).toBe(true);
    expect(isVideoFileName('sample.mkv')).toBe(true);
    expect(isVideoFileName('sample.webm')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(isVideoFileName('SAMPLE.MP4')).toBe(true);
    expect(isVideoFileName('sample.Mkv')).toBe(true);
  });

  it('rejects non-video extensions', () => {
    expect(isVideoFileName('photo.png')).toBe(false);
    expect(isVideoFileName('archive.zip')).toBe(false);
    expect(isVideoFileName('document.pdf')).toBe(false);
  });

  it('rejects a name with no extension', () => {
    expect(isVideoFileName('sample')).toBe(false);
  });

  it('rejects a leading-dot name (a dotfile has no real extension)', () => {
    expect(isVideoFileName('.mkv')).toBe(false);
  });

  it('reads only the extension after the last dot in a full path', () => {
    expect(isVideoFileName('/Users/daniel/Movies/sample.final.mp4')).toBe(true);
    expect(isVideoFileName('/Users/daniel/Movies/sample.mp4.zip')).toBe(false);
  });
});

describe('videoMimeType', () => {
  it('maps every accepted extension, case-insensitively, from a name or a path', () => {
    expect(videoMimeType('sample.mp4')).toBe('video/mp4');
    expect(videoMimeType('/media/sample.MKV')).toBe('video/x-matroska');
    expect(videoMimeType('C:\\media\\sample.webm')).toBe('video/webm');
    expect(videoMimeType('clip.3gp')).toBe('video/3gpp');
    for (const extension of VIDEO_FILE_EXTENSIONS) {
      expect(videoMimeType(`sample.${extension}`)).toMatch(/^video\//);
    }
  });

  it('falls back to the generic binary type for anything else', () => {
    expect(videoMimeType('sample.bin')).toBe(GENERIC_BINARY_MIME_TYPE);
    expect(videoMimeType('README')).toBe(GENERIC_BINARY_MIME_TYPE);
    expect(videoMimeType('.mkv')).toBe(GENERIC_BINARY_MIME_TYPE);
  });
});
