import type { Job } from '@shared/jobs';
import type { FileDescriptor, StreamDescriptor } from '@shared/media';

/**
 * Seed jobs for non-packaged runs (dev, and the unpacked build the e2e
 * suite launches): one finished extraction (log, elapsed time) and one
 * failed removal (error excerpt, Retry) — the Jobs screen's finished-card
 * flows (Clear finished, Dismiss, Retry) have nothing else to show until
 * real jobs exist. Neither is active, so the nav-rail badge starts at 0.
 * Mirrors the renderer's demo file (`state/private/mock-media.ts` — same
 * synthetic path, same stream indexes) so the cards name the file the
 * workspace can load. Gated by `app.isPackaged` where the manager is
 * created (`src/main/api/jobs.ts`), like every other mock entry point
 * (AGENTS.md roadmap 3.13/3.14); deleted with roadmap 5.11 step 7.
 */

/** The demo media file, as the renderer's `MOCK_FILE` describes it. */
const DEMO_FILE: FileDescriptor = {
  path: '/demo/sample.mkv',
  name: 'sample.mkv',
  container: 'mkv',
  duration: 1_452_000,
  size: 373_293_056,
};

/** The demo file's English audio stream (`MOCK_ENG_AUDIO_STREAM`). */
const DEMO_ENG_AUDIO: StreamDescriptor = {
  index: 2,
  type: 'audio',
  codec: 'ac3',
  language: 'eng',
  title: 'English stereo',
  channelLayout: 'stereo',
  sampleRate: 48_000,
  bitrate: 192_000,
};

/** The demo file's English subtitle stream (`MOCK_ENG_SUBTITLE_STREAM`). */
const DEMO_ENG_SUBTITLE: StreamDescriptor = {
  index: 4,
  type: 'subtitle',
  codec: 'subrip',
  language: 'eng',
  title: 'English',
  cueCount: 10,
};

/** The seed jobs, oldest first (the manager's order; the UI shows newest first). */
export const MOCK_JOBS: readonly Job[] = [
  {
    id: 'job-mock-extract-done',
    type: 'extract-stream',
    status: 'done',
    input: {
      source: DEMO_FILE,
      stream: DEMO_ENG_SUBTITLE,
      outputPath: '/demo/sample.eng.srt',
    },
    command: 'ffmpeg -i sample.mkv -map 0:4 -c:s srt sample.eng.srt',
    elapsed: 2.1,
    result: { outputPath: '/demo/sample.eng.srt', size: 43_008 },
    log: [
      '[srt @ 0x55d3] muxing overhead unknown',
      'size=      42kB time=00:24:10.00 bitrate=   0.2kbits/s speed=1.2e+03x',
    ].join('\n'),
  },
  {
    id: 'job-mock-remove-failed',
    type: 'remove-stream',
    status: 'failed',
    input: {
      source: DEMO_FILE,
      stream: DEMO_ENG_AUDIO,
      outputPath: '/demo/sample.edited.mkv',
    },
    command: 'ffmpeg -i sample.mkv -map 0 -map -0:2 -c copy sample.edited.mkv',
    error: {
      kind: 'exit',
      exitCode: 1,
      excerpt: 'sample.edited.mkv: Permission denied',
    },
    log: [
      'Input #0, matroska,webm, from sample.mkv:',
      '  Duration: 00:24:12.00, start: 0.000000, bitrate: 2056 kb/s',
      'sample.edited.mkv: Permission denied',
    ].join('\n'),
  },
];
