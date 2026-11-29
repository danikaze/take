/**
 * Main's binary resolution (roadmap step 4): WHICH `ffmpeg`/`ffprobe` the
 * app spawns — the configured path, or the first system install detection
 * finds — each probed for its version through layer A
 * (`src/main/ffmpeg`). Stateful (the current snapshot), `electron`-free by
 * rule (eslint-enforced) so vitest can load it: the settings accessors are
 * injected by the IPC adapter (`src/main/api/ffmpeg.ts`), and so will the
 * managed-download folder be (roadmap 4.2). Dependency direction:
 * `api/ → jobs/ → binaries/ → ffmpeg/` — the job service asks the resolver
 * for the paths right before each run.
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
