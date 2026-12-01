import { describe, expect, it } from 'vitest';

import {
  formatBitrate,
  formatCodec,
  formatCueCount,
  formatFfmpegWarning,
  formatFileSize,
  formatFrameRate,
  formatIsoDate,
  formatJobDuration,
  formatJobsStatus,
  formatLogTime,
  formatLogTimestamp,
  formatMediaDuration,
  formatRunRemainingTime,
  formatSecondsBrief,
  formatTimecode,
  formatResolution,
  formatSampleRate,
  parseTimecode,
} from '@shared/utils/format';

describe('formatMediaDuration', () => {
  it('formats minutes and seconds below one hour', () => {
    expect(formatMediaDuration(59_000)).toBe('0:59');
    expect(formatMediaDuration(1_452_000)).toBe('24:12');
  });

  it('adds the hours part from one hour up', () => {
    expect(formatMediaDuration(3_600_000)).toBe('1:00:00');
    expect(formatMediaDuration(7_345_000)).toBe('2:02:25');
  });

  it('returns the empty string for undefined', () => {
    expect(formatMediaDuration(undefined)).toBe('');
  });
});

describe('formatFileSize', () => {
  it('picks the unit and rounds (whole from 10 up, one decimal below)', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(720)).toBe('720 B');
    expect(formatFileSize(46387)).toBe('45 KB');
    expect(formatFileSize(373293056)).toBe('356 MB');
    expect(formatFileSize(1503238554)).toBe('1.4 GB');
  });

  it('returns the empty string for undefined', () => {
    expect(formatFileSize(undefined)).toBe('');
  });
});

describe('formatResolution', () => {
  it('joins width and height with ×', () => {
    expect(formatResolution([1920, 1080])).toBe('1920×1080');
  });

  it('returns the empty string for undefined', () => {
    expect(formatResolution(undefined)).toBe('');
  });
});

describe('formatFrameRate', () => {
  it('truncates to at most two decimal places and appends the fps unit', () => {
    expect(formatFrameRate(24000 / 1001)).toBe('23.97 fps');
    expect(formatFrameRate(29.9)).toBe('29.9 fps');
    expect(formatFrameRate(25)).toBe('25 fps');
  });

  it('returns the empty string for undefined', () => {
    expect(formatFrameRate(undefined)).toBe('');
  });
});

describe('formatIsoDate', () => {
  it('returns the calendar date part of an ISO timestamp', () => {
    expect(formatIsoDate('2026-09-01T12:30:00+02:00')).toBe('2026-09-01');
    expect(formatIsoDate('2026-09-01T12:30:00.000Z')).toBe('2026-09-01');
  });

  it('returns the empty string for undefined', () => {
    expect(formatIsoDate(undefined)).toBe('');
  });
});

describe('formatSampleRate', () => {
  it('converts hertz to kHz', () => {
    expect(formatSampleRate(48000)).toBe('48 kHz');
    expect(formatSampleRate(44100)).toBe('44.1 kHz');
  });

  it('returns the empty string for undefined', () => {
    expect(formatSampleRate(undefined)).toBe('');
  });
});

describe('formatBitrate', () => {
  it('uses kb/s below 1 Mb/s and Mb/s above', () => {
    expect(formatBitrate(192000)).toBe('192 kb/s');
    expect(formatBitrate(320000)).toBe('320 kb/s');
    expect(formatBitrate(1500000)).toBe('1.5 Mb/s');
  });

  it('returns the empty string for undefined', () => {
    expect(formatBitrate(undefined)).toBe('');
  });
});

describe('formatCueCount', () => {
  it('pluralizes the unit', () => {
    expect(formatCueCount(1)).toBe('1 cue');
    expect(formatCueCount(498)).toBe('498 cues');
  });

  it('returns the empty string for undefined', () => {
    expect(formatCueCount(undefined)).toBe('');
  });
});

describe('formatTimecode', () => {
  it('formats with millisecond precision', () => {
    expect(formatTimecode(261_300)).toBe('00:04:21.300');
    expect(formatTimecode(1_452_400)).toBe('00:24:12.400');
    expect(formatTimecode(0)).toBe('00:00:00.000');
    expect(formatTimecode(3_723_056)).toBe('01:02:03.056');
  });

  it('returns the empty string for undefined', () => {
    expect(formatTimecode(undefined)).toBe('');
  });
});

describe('parseTimecode', () => {
  it('round-trips formatTimecode output', () => {
    expect(parseTimecode('00:04:21.300')).toBe(261_300);
    expect(parseTimecode('00:00:00.000')).toBe(0);
    expect(parseTimecode('01:02:03.056')).toBe(3_723_056);
  });

  it('accepts lenient shapes: short forms, comma fractions, whitespace', () => {
    expect(parseTimecode('4:21')).toBe(261_000);
    expect(parseTimecode('4:21,3')).toBe(261_300);
    expect(parseTimecode('21.45')).toBe(21_450);
    expect(parseTimecode('90')).toBe(90_000);
    expect(parseTimecode(' 1:02:03 ')).toBe(3_723_000);
  });

  it('rejects non-timecodes and out-of-range units', () => {
    expect(parseTimecode('')).toBeUndefined();
    expect(parseTimecode('abc')).toBeUndefined();
    expect(parseTimecode('-4:21')).toBeUndefined();
    expect(parseTimecode('4:21.')).toBeUndefined();
    expect(parseTimecode('4:21.3456')).toBeUndefined();
    expect(parseTimecode('1:90')).toBeUndefined();
    expect(parseTimecode('1:75:00')).toBeUndefined();
  });
});

describe('formatSecondsBrief', () => {
  it('trims trailing zeros and float noise', () => {
    expect(formatSecondsBrief(2.1)).toBe('2.1s');
    expect(formatSecondsBrief(1.8000000000000114)).toBe('1.8s');
    expect(formatSecondsBrief(3)).toBe('3s');
    expect(formatSecondsBrief(0.55)).toBe('0.55s');
  });

  it('returns the empty string for undefined', () => {
    expect(formatSecondsBrief(undefined)).toBe('');
  });
});

describe('formatJobDuration', () => {
  it('formats seconds with up to two decimals below one minute', () => {
    expect(formatJobDuration(2.1)).toBe('2.1s');
    expect(formatJobDuration(1.8000000000000114)).toBe('1.8s');
    expect(formatJobDuration(45)).toBe('45s');
  });

  it('formats minutes plus the remaining seconds from one minute up', () => {
    expect(formatJobDuration(60)).toBe('1m:0s');
    expect(formatJobDuration(90)).toBe('1m:30s');
    expect(formatJobDuration(305)).toBe('5m:5s');
    expect(formatJobDuration(90.5)).toBe('1m:30.5s');
  });

  it('returns the empty string for undefined', () => {
    expect(formatJobDuration(undefined)).toBe('');
  });
});

describe('formatJobsStatus', () => {
  it('reports no background jobs when both counts are zero', () => {
    expect(formatJobsStatus(0, 0)).toBe('no background jobs');
  });

  it('pluralizes a single-kind count', () => {
    expect(formatJobsStatus(1, 0)).toBe('1 job running');
    expect(formatJobsStatus(2, 0)).toBe('2 jobs running');
    expect(formatJobsStatus(0, 1)).toBe('1 job pending');
    expect(formatJobsStatus(0, 3)).toBe('3 jobs pending');
  });

  it('joins running and pending with · and drops the second unit', () => {
    expect(formatJobsStatus(2, 1)).toBe('2 jobs running · 1 pending');
    expect(formatJobsStatus(1, 4)).toBe('1 job running · 4 pending');
  });

  it('shows only the active run percentage beside the running count', () => {
    expect(formatJobsStatus(4, 0, 22.8)).toBe('4 jobs running (23%)');
    expect(formatJobsStatus(2, 1, 0)).toBe('2 jobs running (0%) · 1 pending');
    expect(formatJobsStatus(0, 3, 23)).toBe('3 jobs pending');
  });
});

describe('formatRunRemainingTime', () => {
  it('updates the estimate with elapsed time and reported progress', () => {
    expect(formatRunRemainingTime(25, 1_000, 11_000)).toBe(
      'About 0:30 remaining'
    );
    expect(formatRunRemainingTime(25, 1_000, 12_000)).toBe(
      'About 0:33 remaining'
    );
    expect(formatRunRemainingTime(50, 1_000, 12_000)).toBe(
      'About 0:11 remaining'
    );
  });

  it('handles runs without measurable progress and fully processed runs', () => {
    expect(formatRunRemainingTime(0, 1_000, 11_000)).toBe(
      'Estimating time remaining…'
    );
    expect(formatRunRemainingTime(100, 1_000, 11_000)).toBe('Finishing…');
  });
});

describe('formatFfmpegWarning', () => {
  const resolved = {
    source: 'detected',
    path: '/x',
    version: '9.0.1',
  } as const;
  const missing = { source: 'none' } as const;

  it('returns undefined while every binary resolved', () => {
    expect(
      formatFfmpegWarning({ ffmpeg: resolved, ffprobe: resolved })
    ).toBeUndefined();
  });

  it('names the unavailable binaries, ffmpeg first', () => {
    expect(formatFfmpegWarning({ ffmpeg: resolved, ffprobe: missing })).toBe(
      'ffprobe not available · set up'
    );
    expect(formatFfmpegWarning({ ffmpeg: missing, ffprobe: missing })).toBe(
      'ffmpeg and ffprobe not available · set up'
    );
  });

  it('counts a configured path that failed its probe as unavailable', () => {
    expect(
      formatFfmpegWarning({
        ffmpeg: {
          source: 'configured',
          path: '/gone',
          error: { kind: 'missing', message: 'ENOENT' },
        },
        ffprobe: resolved,
      })
    ).toBe('ffmpeg not available · set up');
  });
});

describe('formatCodec', () => {
  it('shows the common name for the codecs ffprobe names unusually', () => {
    expect(formatCodec('subrip')).toBe('srt');
    expect(formatCodec('hdmv_pgs_subtitle')).toBe('pgs');
    expect(formatCodec('dvd_subtitle')).toBe('vobsub');
    expect(formatCodec('mov_text')).toBe('tx3g');
  });

  it('passes every other codec name through', () => {
    expect(formatCodec('h264')).toBe('h264');
    expect(formatCodec('ass')).toBe('ass');
    expect(formatCodec('aac')).toBe('aac');
  });
});

describe('formatLogTime', () => {
  it('formats the local clock time with milliseconds, zero-padded', () => {
    // Built from local parts, so the expectation holds in any time zone.
    expect(formatLogTime(new Date(2026, 9, 5, 14, 3, 27, 123).getTime())).toBe(
      '14:03:27.123'
    );
    expect(formatLogTime(new Date(2026, 0, 1, 0, 0, 0, 5).getTime())).toBe(
      '00:00:00.005'
    );
  });
});

describe('formatLogTimestamp', () => {
  it('prefixes the local date to the clock time', () => {
    expect(
      formatLogTimestamp(new Date(2026, 9, 5, 14, 3, 27, 123).getTime())
    ).toBe('2026-10-05 14:03:27.123');
    expect(
      formatLogTimestamp(new Date(2026, 0, 9, 9, 8, 7, 60).getTime())
    ).toBe('2026-01-09 09:08:07.060');
  });
});
