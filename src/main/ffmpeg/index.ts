/**
 * Layer A of the main process (roadmap 5.1 A): the typed ffmpeg/ffprobe
 * library. ONE exported function per feature the app needs, each with
 * concrete input/result types and the binary path(s) always passed in —
 * stateless, `electron`-free (eslint-enforced), unit-tested under vitest.
 * Today: {@link probeBinaryVersion}, the validation behind roadmap 4.3,
 * {@link probeMedia}, the stream listing behind `media.probe`, and
 * {@link readSubtitleStream}, the cue read behind `media.readSubtitles`
 * (both roadmap 5.6); `extractStream` and `remux` follow.
 *
 * {@link spawnBinary} — the untyped runner underneath — is exported ONLY so
 * `tests/unit/ffmpeg` can drive it with `process.execPath -e "…"` as a fake
 * binary. Nothing outside this folder spawns through it directly; the
 * layers above call the typed feature functions.
 */
export { FfmpegError, isFfmpegError } from './private/ffmpeg-error';
export type {
  FfmpegErrorDetails,
  FfmpegErrorKind,
} from './private/ffmpeg-error';
export {
  parseVersionBanner,
  PROBE_TIMEOUT,
  probeBinaryVersion,
} from './private/probe-binary-version';
export type {
  BinaryVersion,
  BinaryVersionResult,
  ProbeBinaryVersionOptions,
} from './private/probe-binary-version';
export {
  containerLabel,
  parseFrameRate,
  parseProbeOutput,
} from './private/parse-probe';
export { parseSrt } from './private/parse-srt';
export { PROBE_MEDIA_TIMEOUT, probeMedia } from './private/probe-media';
export type {
  ProbeMediaOptions,
  ProbeMediaResult,
} from './private/probe-media';
export { classifyQueryFailure } from './private/query-error';
export type { QueryError, QueryErrorKind } from './private/query-error';
export {
  READ_SUBTITLES_TIMEOUT,
  readSubtitleStream,
} from './private/read-subtitle-stream';
export type {
  ReadSubtitlesResult,
  ReadSubtitleStreamOptions,
} from './private/read-subtitle-stream';
export { spawnBinary, STDERR_TAIL_LINES } from './private/spawn-binary';
export type { SpawnBinaryOptions } from './private/spawn-binary';
