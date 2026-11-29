/**
 * Main's FFmpeg resolver and managed installer. The resolver probes and
 * selects a pair, using settings accessors supplied by the IPC adapter.
 */
export { createBinaryResolver } from './private/resolver';
export type {
  BinaryResolver,
  BinaryResolverEvents,
  BinaryResolverOptions,
} from './private/resolver';
export {
  detectSystem,
  parseShellLookup,
  SHELL_LOOKUP_TIMEOUT,
  systemBinaryDirectories,
} from './private/detect-system';
export type { DetectSystemOptions } from './private/detect-system';

export { fetchFfmpegBuilds } from './private/build-catalog';
export type { InstallableBuild } from './private/build-catalog';
export { installFfmpegBuild } from './private/install-build';
export { isFfmpegUpdateDue } from './private/update-schedule';
