import { describe, expect, it } from 'vitest';

import { formatCommand } from '@main/ffmpeg';

describe('formatCommand', () => {
  it('shows ffmpeg by name with plain arguments bare', () => {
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
    ).toBe('ffmpeg -n -i /m/sample.mkv -map 0:3 -c:s srt /m/sample.eng.srt');
  });

  it('single-quotes arguments with spaces or shell characters, escaping quotes', () => {
    expect(
      formatCommand(['-i', '/m/my movie.mkv', "/m/it's $here.srt", ''])
    ).toBe(`ffmpeg -i '/m/my movie.mkv' '/m/it'\\''s $here.srt' ''`);
  });

  it('keeps ffmpeg option syntax bare (colons, equals, plus)', () => {
    expect(
      formatCommand([
        '-metadata:s:6',
        'language=spa',
        '-disposition:s:0',
        'default+forced',
      ])
    ).toBe('ffmpeg -metadata:s:6 language=spa -disposition:s:0 default+forced');
  });
});
