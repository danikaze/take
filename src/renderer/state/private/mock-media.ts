import type {
  FileDescriptor,
  StreamDescriptor,
  SubtitleCue,
  Waveform,
} from '@shared/media';
import type { Milliseconds } from '@shared/types';

/**
 * Demo-file fixtures for the mock UI (roadmap step 3): the file, streams,
 * and cues that "Open media…"/the drop zone load until real `ffprobe`
 * results arrive with the jobs API (step 5). Mirrors the wireframe's
 * fake data (`docs/ui-wireframe.html`).
 */

/**
 * The demo media file. Its `path` is synthetic (nothing on disk): a
 * `FileDescriptor` always has one, and the jobs staged on the demo file
 * derive their output paths next to it.
 */
export const MOCK_FILE: FileDescriptor = {
  path: '/demo/sample.mkv',
  name: 'sample.mkv',
  container: 'mkv',
  duration: 1_452_000,
  size: 373_293_056,
};

/**
 * The demo file's English audio stream — main's seed jobs
 * (`src/main/jobs/private/mock-jobs.ts`) describe the same stream.
 */
export const MOCK_ENG_AUDIO_STREAM: StreamDescriptor = {
  index: 2,
  type: 'audio',
  codec: 'ac3',
  language: 'eng',
  title: 'English stereo',
  channelLayout: 'stereo',
  sampleRate: 48_000,
  bitrate: 192_000,
};

/**
 * The demo file's English subtitle stream — main's seed jobs
 * (`src/main/jobs/private/mock-jobs.ts`) describe the same stream.
 */
export const MOCK_ENG_SUBTITLE_STREAM: StreamDescriptor = {
  index: 4,
  type: 'subtitle',
  codec: 'subrip',
  language: 'eng',
  title: 'English',
  cueCount: 10,
};

/**
 * The demo file's streams, as ffprobe would report them (codec names are
 * ffprobe's `codec_name`s — `subrip`, not `srt`; the rows display them
 * through `formatCodec`). The video entry's
 * `width`/`height`/`frameRate` deliberately match `tests/assets/sample-h264.mp4`
 * — the REAL clip that loops under this fictional stream list (see
 * `loadDemoMedia`) — so frame-stepping the demo moves by an actual frame of
 * what's genuinely on screen, not an arbitrary guess.
 */
export const MOCK_STREAMS: readonly StreamDescriptor[] = [
  {
    index: 0,
    type: 'video',
    codec: 'h264',
    title: 'Main video',
    width: 320,
    height: 240,
    frameRate: 25,
    flags: ['default'],
  },
  {
    index: 1,
    type: 'audio',
    codec: 'aac',
    language: 'jpn',
    title: 'Japanese 5.1',
    channelLayout: '5.1',
    sampleRate: 48_000,
    bitrate: 320_000,
    flags: ['default'],
  },
  MOCK_ENG_AUDIO_STREAM,
  {
    index: 3,
    type: 'subtitle',
    codec: 'subrip',
    language: 'jpn',
    title: 'Japanese',
    cueCount: 10,
    flags: ['default'],
  },
  MOCK_ENG_SUBTITLE_STREAM,
  {
    // A BITMAP subtitle stream (Blu-ray PGS): nothing to edit, and not
    // extractable until the extract action learns image formats — the row
    // shows its disabled extract button (see `ExtractBlockedReason`).
    index: 5,
    type: 'subtitle',
    codec: 'hdmv_pgs_subtitle',
    language: 'eng',
    title: 'English (signs)',
    flags: ['forced'],
  },
  {
    index: 6,
    type: 'attachment',
    codec: 'ttf',
    fileName: 'OpenSans-Bold.ttf',
    mimeType: 'application/x-truetype-font',
    readonly: true,
  },
];

/** Cues of the Japanese subtitle stream (index 3). */
const JPN_CUES: readonly SubtitleCue[] = [
  { start: 12_400, end: 15_100, text: 'ここはどこだ？' },
  { start: 16_800, end: 19_400, text: '静かに。誰か来る。' },
  { start: 21_000, end: 24_600, text: '心配するな、すぐに終わる。' },
  { start: 26_200, end: 29_000, text: 'その扉を開けてはいけない！' },
  { start: 31_500, end: 34_800, text: 'もう遅い…' },
  { start: 36_000, end: 39_900, text: '走れ！振り返るな！' },
  { start: 42_300, end: 45_700, text: '彼らは何を望んでいるんだ？' },
  { start: 47_100, end: 50_200, text: '答えは地下室にある。' },
  { start: 52_800, end: 56_400, text: '信じられない…本当だったのか。' },
  { start: 58_000, end: 61_500, text: 'ここから先は一人で行く。' },
];

/**
 * Cues of the English subtitle stream (index 4). The 5th/6th cues overlap on
 * purpose, so the "warn on overlapping cues" tint has something to show.
 */
const ENG_CUES: readonly SubtitleCue[] = [
  { start: 12_400, end: 15_100, text: 'Where are we?' },
  { start: 16_800, end: 19_400, text: "Quiet. Someone's coming." },
  { start: 21_000, end: 24_600, text: "Don't worry, it'll be over soon." },
  { start: 26_200, end: 29_000, text: "Don't open that door!" },
  { start: 31_500, end: 35_200, text: "It's too late…" },
  { start: 34_800, end: 39_900, text: "Run! Don't look back!" },
  { start: 42_300, end: 45_700, text: 'What do they want from us?' },
  { start: 47_100, end: 50_200, text: 'The answer is in the basement.' },
  { start: 52_800, end: 56_400, text: "I can't believe it… it was true." },
  { start: 58_000, end: 61_500, text: 'From here on, I go alone.' },
];

/** Cues per subtitle-stream index — the demo stand-in for parsed subtitles. */
export const MOCK_CUES_BY_STREAM: ReadonlyMap<number, readonly SubtitleCue[]> =
  new Map([
    [3, JPN_CUES],
    [4, ENG_CUES],
  ]);

/**
 * The external subtitle file the mock "+ Add" action stages until the real
 * file picker arrives with the screens/step-4 work.
 */
export const MOCK_EXTERNAL_SUBTITLE: FileDescriptor = {
  path: '/demo/sample.forced.eng.srt',
  name: 'sample.forced.eng.srt',
  container: 'srt',
  size: 24_812,
};

/**
 * Deterministic pseudo-amplitude (0–1) of stream `seed` at `time` — summed
 * sines like the wireframe's canvas. The demo file has no audio to decode
 * (its clip is a fixture looping under a fictional stream list), so its
 * waveforms are synthesized from this instead of read through ffmpeg.
 */
function amplitude(time: Milliseconds, seed: number): number {
  const t = time / 1000;
  return (
    Math.abs(
      Math.sin(t * 2.1 + seed * 5) * 0.55 +
        Math.sin(t * 0.53 + seed * 11) * 0.3 +
        Math.sin(t * 11.3 + seed * 17) * 0.25
    ) / 1.1
  );
}

/** Synthesizes a stereo waveform for one demo audio stream over the demo's duration. */
function mockWaveform(seed: number): Waveform {
  const peaksPerSecond = 100;
  const buckets = Math.ceil(
    ((MOCK_FILE.duration ?? 0) / 1000) * peaksPerSecond
  );
  const peaks = new Uint8Array(buckets * 2);
  for (let bucket = 0; bucket < buckets; bucket++) {
    const time = (bucket / peaksPerSecond) * 1000;
    peaks[bucket * 2] = Math.round(amplitude(time, seed) * 255);
    peaks[bucket * 2 + 1] = Math.round(amplitude(time, seed + 1) * 200);
  }
  return { channels: 2, peaksPerSecond, peaks };
}

/** Waveforms per demo audio-stream index — the demo stand-in for read peaks. */
export const MOCK_WAVEFORMS: ReadonlyMap<number, Waveform> = new Map(
  MOCK_STREAMS.filter((stream) => stream.type === 'audio').map((stream) => [
    stream.index,
    mockWaveform(stream.index),
  ])
);
