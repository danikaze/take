import { describe, expect, it } from 'vitest';

import { formatCommand } from '@main/ffmpeg';

const CONTINUATION = ' \\\n';

describe('formatCommand', () => {
  it('puts input and output paths on their own lines', () => {
    expect(
      formatCommand([
        '-n',
        '-i',
        '/m/sample.mkv',
        '-map',
        '0:3',
        '-c:s',
        'srt',
        '/m/sample.eng.srt',
      ])
    ).toBe(
      [
        'ffmpeg -n',
        '  -i /m/sample.mkv',
        '  -map 0:3',
        '  -c:s srt',
        '  /m/sample.eng.srt',
      ].join(CONTINUATION)
    );
  });

  it('single-quotes arguments with spaces or shell characters, escaping quotes', () => {
    expect(
      formatCommand(['-i', '/m/my movie.mkv', "/m/it's $here.srt", ''])
    ).toBe(
      [
        'ffmpeg',
        "  -i '/m/my movie.mkv'",
        "  '/m/it'\\''s $here.srt'",
        "  ''",
      ].join(CONTINUATION)
    );
  });

  it('packs short options and keeps their values with them', () => {
    expect(
      formatCommand([
        '-metadata:s:6',
        'language=spa',
        '-disposition:s:0',
        '-default',
      ])
    ).toBe('ffmpeg -metadata:s:6 language=spa -disposition:s:0 -default');
  });

  it('keeps the map group together even when it exceeds the line width', () => {
    const path = String.raw`G:\Anime\Chiikawa\[Gecko] Chiikawa - S01E02 [IQ.WEB-DL 1080P AVC, AAC, M-SUB][9303C588]`;
    expect(
      formatCommand([
        '-n',
        '-i',
        `${path}.mkv`,
        ...[0, 1, 2, 4, 5, 6, 3, 7, 8].flatMap((index) => [
          '-map',
          `0:${index}`,
        ]),
        '-c',
        'copy',
        '-disposition:0',
        '+default',
        `${path}.edited.mkv`,
      ])
    ).toBe(
      [
        'ffmpeg -n',
        `  -i '${path}.mkv'`,
        '  -map 0:0 -map 0:1 -map 0:2 -map 0:4 -map 0:5 -map 0:6 -map 0:3 -map 0:7 -map 0:8',
        '  -c copy -disposition:0 +default',
        `  '${path}.edited.mkv'`,
      ].join(CONTINUATION)
    );
  });
});
