import type {
  FfmpegBuild,
  FfmpegBuildCatalog,
  FfmpegInstallProgress,
} from '@shared/api';

export type FfmpegInstallStep =
  | { step: 'closed' }
  | { step: 'fetching' }
  | { step: 'selection'; catalog: FfmpegBuildCatalog; selected?: string }
  | { step: 'download'; progress: FfmpegInstallProgress; cancelling: boolean }
  | { step: 'choosing-existing' }
  | {
      step: 'result';
      catalog?: FfmpegBuildCatalog;
      build?: FfmpegBuild;
      error?: string;
    };
