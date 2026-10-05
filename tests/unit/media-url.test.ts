import { describe, expect, it } from 'vitest';

import {
  audioProxyUrl,
  audioProxyUrlId,
  MEDIA_URL_SCHEME,
  mediaUrl,
  mediaUrlPath,
} from '@shared/api';

/** Paths the round trip must survive: separators, spaces, non-ASCII, URL-special characters. */
const PATHS = [
  '/media/sample.mkv',
  '/Users/ana/Vídeos/episodio 02 #1 (final).mkv',
  '/tmp/100%/a?b&c=d+e.mp4',
  '/data/../not/normalized/../x.mp4',
  'C:\\Users\\Ana\\Videos\\sample.mkv',
  'C:\\Vídeos\\episodio 02.mkv',
] as const;

describe('mediaUrl', () => {
  it('encodes the whole path as one segment under the fixed host', () => {
    expect(mediaUrl('/media/sample.mkv')).toBe(
      `${MEDIA_URL_SCHEME}://file/%2Fmedia%2Fsample.mkv`
    );
    expect(mediaUrl('C:\\media\\sample.mkv')).toBe(
      `${MEDIA_URL_SCHEME}://file/C%3A%5Cmedia%5Csample.mkv`
    );
  });

  it('never leaves a separator or a dot segment in the URL path', () => {
    const { pathname } = new URL(mediaUrl('/data/../x/./y.mp4'));
    expect(pathname.slice(1)).not.toContain('/');
    expect(pathname.slice(1)).not.toContain('\\');
    // The parser sees ONE segment, so `..` can't climb anywhere.
    expect(pathname.split('/')).toHaveLength(2);
  });
});

describe('mediaUrlPath', () => {
  it('inverts mediaUrl exactly', () => {
    for (const path of PATHS) {
      expect(mediaUrlPath(mediaUrl(path))).toBe(path);
    }
  });

  it('tolerates a re-cased escape, as Chromium may canonicalize', () => {
    expect(
      mediaUrlPath(`${MEDIA_URL_SCHEME}://file/%2fmedia%2fsample.mkv`)
    ).toBe('/media/sample.mkv');
  });

  it('refuses another scheme or host', () => {
    expect(mediaUrlPath('file:///media/sample.mkv')).toBeUndefined();
    expect(mediaUrlPath('http://file/%2Fmedia%2Fsample.mkv')).toBeUndefined();
    expect(
      mediaUrlPath(`${MEDIA_URL_SCHEME}://other/%2Fmedia%2Fsample.mkv`)
    ).toBeUndefined();
  });

  it('refuses what it cannot parse or decode, without throwing', () => {
    expect(mediaUrlPath('not a url')).toBeUndefined();
    expect(mediaUrlPath('')).toBeUndefined();
    expect(mediaUrlPath(`${MEDIA_URL_SCHEME}://file/%E0%A4%A`)).toBeUndefined();
  });
});

describe('audioProxyUrl', () => {
  const ID = '0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';

  it('names the proxy id under its own host', () => {
    expect(audioProxyUrl(ID)).toBe(`${MEDIA_URL_SCHEME}://proxy/${ID}`);
  });

  it('round-trips through audioProxyUrlId', () => {
    expect(audioProxyUrlId(audioProxyUrl(ID))).toBe(ID);
  });

  it('keeps the two hosts apart: a proxy URL is no file, a file URL no proxy', () => {
    expect(mediaUrlPath(audioProxyUrl(ID))).toBeUndefined();
    expect(audioProxyUrlId(mediaUrl('/media/sample.mkv'))).toBeUndefined();
  });

  it('refuses another scheme, or what it cannot parse', () => {
    expect(audioProxyUrlId(`http://proxy/${ID}`)).toBeUndefined();
    expect(audioProxyUrlId('not a url')).toBeUndefined();
  });
});
