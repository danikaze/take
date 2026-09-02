import type { Job } from '@renderer/shared/jobs';

import {
  MOCK_ENG_AUDIO_STREAM,
  MOCK_ENG_SUBTITLE_STREAM,
  MOCK_FILE,
} from './mock-media';

/**
 * Seed jobs for the mock UI (roadmap step 3), newest first: one finished
 * extraction (collapsible log, elapsed time) and one failed removal (error
 * excerpt + Retry). Neither is active, so the nav-rail badge starts at 0.
 * Replaced by real job history with the jobs API (step 5).
 */
export const MOCK_JOBS: readonly Job[] = [
  {
    id: 'job-mock-remove-failed',
    type: 'remove-stream',
    status: 'failed',
    source: MOCK_FILE,
    stream: MOCK_ENG_AUDIO_STREAM,
    outputName: 'sample.edited.mkv',
    command: 'ffmpeg -i sample.mkv -map 0 -map -0:2 -c copy sample.edited.mkv',
    error: 'sample.edited.mkv: Permission denied',
    log: [
      'Input #0, matroska,webm, from sample.mkv:',
      '  Duration: 00:24:12.00, start: 0.000000, bitrate: 2056 kb/s',
      'sample.edited.mkv: Permission denied',
    ].join('\n'),
  },
  {
    id: 'job-mock-extract-done',
    type: 'extract-stream',
    status: 'done',
    source: MOCK_FILE,
    stream: MOCK_ENG_SUBTITLE_STREAM,
    outputName: 'sample.eng.srt',
    command: 'ffmpeg -i sample.mkv -map 0:4 -c:s srt sample.eng.srt',
    elapsed: 2.1,
    log: [
      '[srt @ 0x55d3] muxing overhead unknown',
      'size=      42kB time=00:24:10.00 bitrate=   0.2kbits/s speed=1.2e+03x',
    ].join('\n'),
  },
];
