import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { containerLabel, parseFrameRate, parseProbeOutput } from '@main/ffmpeg';
import type { StreamDescriptor } from '@shared/media';

/** `tests/fixtures/ffprobe` — captured by `npm run fixtures:probe`, plus handcrafted ones. */
const FIXTURES_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'fixtures',
  'ffprobe'
);

/** Loads a fixture's parsed JSON. */
async function fixture(name: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(FIXTURES_DIR, name), 'utf8'));
}

/** The stream at a container index, asserted present. */
function streamAt(
  streams: readonly StreamDescriptor[],
  index: number
): StreamDescriptor {
  const stream = streams.find((entry) => entry.index === index);
  if (!stream) throw new Error(`no stream #${index}`);
  return stream;
}

describe('parseFrameRate', () => {
  it('reads ffprobe fractions', () => {
    expect(parseFrameRate('25/1')).toBe(25);
    expect(parseFrameRate('24000/1001')).toBeCloseTo(23.976, 3);
    expect(parseFrameRate('30')).toBe(30);
  });

  it('rejects the 0/0 of non-video streams and junk', () => {
    expect(parseFrameRate('0/0')).toBeUndefined();
    expect(parseFrameRate('abc')).toBeUndefined();
    expect(parseFrameRate(undefined)).toBeUndefined();
  });
});

describe('containerLabel', () => {
  it('prefers the extension when ffprobe lists its format', () => {
    expect(containerLabel('matroska,webm', '/m/sample.mkv')).toBe('mkv');
    expect(containerLabel('matroska,webm', '/m/sample.webm')).toBe('webm');
    expect(containerLabel('mov,mp4,m4a,3gp,3g2,mj2', '/m/sample.mp4')).toBe(
      'mp4'
    );
    expect(containerLabel('mov,mp4,m4a,3gp,3g2,mj2', 'C:\\m\\clip.MOV')).toBe(
      'mov'
    );
  });

  it('falls back to the first listed format', () => {
    expect(containerLabel('mov,mp4,m4a,3gp,3g2,mj2', '/m/renamed.bin')).toBe(
      'mov'
    );
    expect(containerLabel('avi', '/m/noext')).toBe('avi');
    expect(containerLabel(undefined, '/m/sample.mkv')).toBeUndefined();
  });
});

describe('parseProbeOutput', () => {
  it('rejects anything that is not ffprobe output', () => {
    expect(parseProbeOutput(undefined, '/m/x.mkv')).toBeUndefined();
    expect(parseProbeOutput({}, '/m/x.mkv')).toBeUndefined();
    expect(parseProbeOutput({ streams: 'nope' }, '/m/x.mkv')).toBeUndefined();
    expect(parseProbeOutput([], '/m/x.mkv')).toBeUndefined();
  });

  it('parses every captured fixture into a file with streams', async () => {
    const names = (await readdir(FIXTURES_DIR)).filter((name) =>
      name.startsWith('sample-')
    );
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const assetName = name.replace(/\.json$/, '');
      const info = parseProbeOutput(await fixture(name), `/m/${assetName}`);
      expect(info, name).toBeDefined();
      expect(info?.file.name).toBe(assetName);
      expect(info?.file.duration).toBeGreaterThan(0);
      expect(info?.file.size).toBeGreaterThan(0);
      expect(
        info?.streams.some((s) => s.type === 'video'),
        name
      ).toBe(true);
    }
  });

  it('maps the h264 mkv: container from the extension, typed video and audio details', async () => {
    const info = parseProbeOutput(
      await fixture('sample-h264.mkv.json'),
      '/media/sample-h264.mkv'
    );
    // Matroska reports the muxed duration (audio padding included): 6.023 s.
    expect(info?.file).toMatchObject({
      path: '/media/sample-h264.mkv',
      name: 'sample-h264.mkv',
      container: 'mkv',
      duration: 6023,
      size: 83025,
      streamCount: 2,
    });
    expect(streamAt(info?.streams ?? [], 0)).toMatchObject({
      index: 0,
      type: 'video',
      codec: 'h264',
      width: 320,
      height: 240,
      frameRate: 25,
    });
    expect(streamAt(info?.streams ?? [], 1)).toMatchObject({
      type: 'audio',
      codec: 'aac',
      channelLayout: 'mono',
      sampleRate: 44100,
    });
  });

  it('maps the multitrack mkv: languages, titles, flags, and the cover art as an attachment', async () => {
    const info = parseProbeOutput(
      await fixture('sample-multitrack.mkv.json'),
      '/media/sample-multitrack.mkv'
    );
    const streams = info?.streams ?? [];
    expect(streams.map((s) => [s.index, s.type, s.codec])).toEqual([
      [0, 'video', 'h264'],
      [1, 'audio', 'aac'],
      [2, 'audio', 'aac'],
      [3, 'subtitle', 'subrip'],
      [4, 'subtitle', 'subrip'],
      [5, 'subtitle', 'subrip'],
      [6, 'attachment', 'png'],
    ]);
    expect(streamAt(streams, 1)).toMatchObject({
      language: 'eng',
      title: 'English',
      flags: ['default'],
      channels: 1,
      channelLayout: 'mono',
    });
    expect(streamAt(streams, 2)).toMatchObject({
      language: 'jpn',
      title: 'Japanese',
    });
    expect(streamAt(streams, 2)).not.toHaveProperty('flags');
    expect(streamAt(streams, 5)).toMatchObject({
      language: 'eng',
      title: 'English (forced)',
      flags: ['forced'],
      probeDetails: {
        codec_long_name: 'SubRip subtitle',
        disposition: { forced: 1 },
        tags: { title: 'English (forced)' },
      },
    });
    expect(streamAt(streams, 6)).toMatchObject({
      index: 6,
      type: 'attachment',
      codec: 'png',
      fileName: 'cover.png',
      mimeType: 'image/png',
      readonly: true,
    });
  });

  it('maps the handcrafted bitmap fixture: fractions, dispositions, attachments, skipped data streams', async () => {
    const info = parseProbeOutput(
      await fixture('handcrafted-bitmap.json'),
      '/media/handcrafted.mkv'
    );
    expect(info?.file).toMatchObject({
      path: '/media/handcrafted.mkv',
      name: 'handcrafted.mkv',
      container: 'mkv',
      duration: 5_412_480,
      size: 3_981_264_896,
      bitrate: 5_885_000,
      streamCount: 8,
    });
    const streams = info?.streams ?? [];
    // The `data` stream (#8) is skipped; indexes are kept as ffprobe numbers them.
    expect(streams.map((s) => s.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(
      info?.file.remuxStreams?.map(({ index, codec }) => [index, codec])
    ).toEqual(streams.map(({ index, codec }) => [index, codec]));
    // `und` is not a language; upper-case Matroska tag keys are read too.
    expect(streamAt(streams, 0)).toMatchObject({
      index: 0,
      type: 'video',
      codec: 'hevc',
      title: 'Main video',
      flags: ['default'],
      width: 1920,
      height: 1080,
      frameRate: 24000 / 1001,
    });
    expect(streamAt(streams, 1)).toMatchObject({
      type: 'audio',
      channels: 6,
      channelLayout: '5.1(side)',
      sampleRate: 48000,
      bitrate: 640000,
      flags: ['default'],
    });
    // No channel_layout: derived from the channel count. `comment` → commentary.
    expect(streamAt(streams, 2)).toMatchObject({
      channelLayout: 'stereo',
      flags: ['commentary'],
    });
    expect(streamAt(streams, 3)).toMatchObject({
      index: 3,
      type: 'subtitle',
      codec: 'hdmv_pgs_subtitle',
      language: 'jpn',
      title: 'Japanese (signs)',
      flags: ['default', 'forced'],
    });
    expect(streamAt(streams, 4)).toMatchObject({
      index: 4,
      type: 'subtitle',
      codec: 'dvd_subtitle',
    });
    expect(streamAt(streams, 5)).toMatchObject({
      codec: 'ass',
      flags: ['sdh'],
    });
    expect(streamAt(streams, 6)).toMatchObject({
      index: 6,
      type: 'attachment',
      codec: 'ttf',
      fileName: 'OpenSans-Bold.ttf',
      mimeType: 'application/x-truetype-font',
      readonly: true,
    });
    // No codec_name: the attached file's extension stands in.
    expect(streamAt(streams, 7)).toMatchObject({
      type: 'attachment',
      codec: 'txt',
      fileName: 'notes.txt',
    });
  });
});
