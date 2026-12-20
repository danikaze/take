/**
 * Layer A of the main process (roadmap 5.1 A): the typed ffmpeg/ffprobe
 * library. ONE exported function per feature the app needs, each with
 * concrete input/result types and the binary path(s) always passed in —
 * stateless, `electron`-free (eslint-enforced), unit-tested under vitest.
 * Today: {@link probeBinaryVersion}, the validation behind roadmap 4.3,
 * {@link probeMedia}, the stream listing behind `media.probe`,
 * {@link readSubtitleStream}, the cue read behind `media.readSubtitles`, and
 * {@link readWaveform}, the peaks behind `media.readWaveform` (all roadmap
 * 5.6), {@link transcodeAudioProxy}, the Preview's audio proxy behind
 * `media.prepareAudioProxy`, and {@link executeRun}, THE operation: one ffmpeg invocation over a
 * {@link RunPlan} — the source, its extra inputs and every output written
 * in one pass (roadmap 5.12) — with its pure companions `buildRunArgs`,
 * `formatCommand` and `createProgressParser`.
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
export { readStreamSizes } from './private/read-stream-size';
export type {
  ProbeMediaOptions,
  ProbeMediaResult,
} from './private/probe-media';
export { classifyQueryFailure } from './private/query-error';
export type { QueryError, QueryErrorKind } from './private/query-error';
export {
  READ_SUBTITLES_TIMEOUT,
  readSubtitleData,
  readSubtitleStream,
  readSubtitleTracks,
} from './private/read-subtitle-stream';
export {
  createPeakFolder,
  READ_WAVEFORM_TIMEOUT,
  readWaveform,
  WAVEFORM_PEAKS_PER_SECOND,
  WAVEFORM_SAMPLE_RATE,
} from './private/read-waveform';
export type {
  PeakFolder,
  ReadWaveformOptions,
  ReadWaveformResult,
} from './private/read-waveform';
export type {
  ReadSubtitlesResult,
  ReadSubtitleStreamOptions,
} from './private/read-subtitle-stream';
export {
  AUDIO_PROXY_FORMATS,
  audioProxyArgs,
  TRANSCODE_AUDIO_PROXY_TIMEOUT,
  transcodeAudioProxy,
} from './private/transcode-audio-proxy';
export type {
  AudioProxyFile,
  AudioProxyFormat,
  TranscodeAudioProxyOptions,
  TranscodeAudioProxyResult,
} from './private/transcode-audio-proxy';
export { buildRunArgs } from './private/build-run-args';
export {
  CANCEL_GRACE_TIMEOUT,
  executeRun,
  RUN_PLUMBING_ARGS,
} from './private/execute-run';
export type {
  ExecuteRunOptions,
  ExecuteRunResult,
  RunOutcome,
} from './private/execute-run';
export { formatCommand } from './private/format-command';
export { createProgressParser } from './private/parse-progress';
export type { ProgressBlock, ProgressParser } from './private/parse-progress';
export type {
  AddedStream,
  EditedOutput,
  ExtractCodec,
  ExtractOutput,
  RunInput,
  RunOutput,
  RunPlan,
  RunSource,
} from './private/run-plan';
export { spawnBinary, STDERR_TAIL_LINES } from './private/spawn-binary';
export type { SpawnBinaryOptions } from './private/spawn-binary';
