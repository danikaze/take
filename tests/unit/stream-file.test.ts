import { describe, expect, it } from 'vitest';

import {
  addedStreamType,
  AUDIO_FILE_EXTENSIONS,
  inferStreamLanguage,
  SUBTITLE_FILE_EXTENSIONS,
} from '@shared/utils/stream-file';
import { VIDEO_FILE_EXTENSIONS } from '@shared/utils/video-file';

describe('inferStreamLanguage', () => {
  it('normalizes whole-stem and dotted language tokens to three letters', () => {
    expect(inferStreamLanguage('ja.srt')).toBe('jpn');
    expect(inferStreamLanguage('x.ja.srt')).toBe('jpn');
    expect(inferStreamLanguage('x.JPN.forced.SRT')).toBe('jpn');
    expect(inferStreamLanguage('commentary.eng.m4a')).toBe('eng');
  });

  it('prefers a hyphenated language suffix over earlier filename tokens', () => {
    expect(inferStreamLanguage('Police Story 2013 BR 1080p-en.srt')).toBe(
      'eng'
    );
    expect(inferStreamLanguage('Police Story 2013 BR 1080p-ja.srt')).toBe(
      'jpn'
    );
    expect(inferStreamLanguage('movie-JPN.SRT')).toBe('jpn');
    expect(inferStreamLanguage('Spider-Man.1080p.srt')).toBeUndefined();
  });

  it('skips unknown tokens and unsupported file types', () => {
    expect(inferStreamLanguage('movie.zzz.srt')).toBeUndefined();
    expect(inferStreamLanguage('ja.txt')).toBeUndefined();
  });
});

describe('addedStreamType', () => {
  it('classifies text subtitle files as subtitle streams', () => {
    expect(addedStreamType('movie.srt')).toBe('subtitle');
    expect(addedStreamType('movie.eng.ass')).toBe('subtitle');
    expect(addedStreamType('movie.vtt')).toBe('subtitle');
  });

  it('classifies audio files as audio streams', () => {
    expect(addedStreamType('movie.mp3')).toBe('audio');
    expect(addedStreamType('movie.jpn.m4a')).toBe('audio');
    expect(addedStreamType('commentary.flac')).toBe('audio');
  });

  it('is case-insensitive', () => {
    expect(addedStreamType('MOVIE.SRT')).toBe('subtitle');
    expect(addedStreamType('movie.Mp3')).toBe('audio');
  });

  it('matches nothing else — videos, bitmap subtitles, other files', () => {
    expect(addedStreamType('movie.mkv')).toBeUndefined();
    expect(addedStreamType('movie.sup')).toBeUndefined();
    expect(addedStreamType('notes.txt')).toBeUndefined();
  });

  it('matches no name without a real extension', () => {
    expect(addedStreamType('srt')).toBeUndefined();
    expect(addedStreamType('.srt')).toBeUndefined();
  });

  it('reads only the extension after the last dot in a full path', () => {
    expect(addedStreamType('C:\\media\\movie.mkv.srt')).toBe('subtitle');
    expect(addedStreamType('/media/movie.srt.zip')).toBeUndefined();
  });

  it('never overlaps the video extensions, so a drop routes one way only', () => {
    const video: readonly string[] = VIDEO_FILE_EXTENSIONS;
    for (const extension of [
      ...SUBTITLE_FILE_EXTENSIONS,
      ...AUDIO_FILE_EXTENSIONS,
    ]) {
      expect(video).not.toContain(extension);
    }
  });
});
