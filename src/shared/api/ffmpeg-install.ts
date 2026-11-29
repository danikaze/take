import type { Bytes } from '../types';

export type FfmpegProvider = 'Gyan' | 'BtbN' | 'Martin Riedl';

export type FfmpegDownload = {
  url: string;
  sha256: string;
  size?: Bytes;
};

export type FfmpegBuild = {
  id: string;
  provider: FfmpegProvider;
  flavor: string;
  version: string;
  downloads: readonly FfmpegDownload[];
};

export type FfmpegBuildCatalog = {
  builds: readonly FfmpegBuild[];
  failures: readonly FfmpegProvider[];
};

export type FfmpegInstallProgress = {
  phase: 'download' | 'verify' | 'extract' | 'validate';
  received: Bytes;
  total?: Bytes;
};

export type FfmpegInstallResult = { ok: true } | { ok: false; error: string };

export type FfmpegUpdateCheck = {
  checkedAt: number;
  latestVersion: string;
};
