import type { FileDescriptor } from '@shared/media';

export type SubtitleMatch = {
  id: number;
  name: string;
  language: string;
  release?: string;
  fps?: number;
  hearingImpaired?: boolean;
  cached?: boolean;
};
export type SubtitleSearch = {
  matches: SubtitleMatch[];
  page: number;
  totalPages: number;
};
export type SubtitleQuota = { remaining: number; resetAt?: string };

export type DownloadedSubtitle = FileDescriptor & { sourceFps?: number };

export type SubtitleDownload = {
  quota?: SubtitleQuota;
  files: DownloadedSubtitle[];
  downloadedIds: number[];
  cachedIds: number[];
  failed: number;
  quotaExhausted: boolean;
};

export type SubtitleDownloadProgress = {
  requestId: string;
  processed: number;
  downloadedIds: number[];
};

export type SubtitleConnectionEvents = {
  'subtitleConnections.downloadProgress': SubtitleDownloadProgress;
};

export const SUBTITLE_CONNECTION_EVENTS = [
  'subtitleConnections.downloadProgress',
] as const;

export type SubtitleConnectionsApi = {
  status(): Promise<{
    available: boolean;
    username: string;
    configured: boolean;
    language: string;
  }>;
  quota(): Promise<SubtitleQuota>;
  testConnection(): Promise<SubtitleQuota>;
  save(username: string, password?: string): Promise<void>;
  search(
    query: string,
    languages: string[],
    page: number
  ): Promise<SubtitleSearch>;
  download(
    matches: SubtitleMatch[],
    requestId: string
  ): Promise<SubtitleDownload>;
};

export const SUBTITLE_CONNECTION_METHODS = [
  'status',
  'quota',
  'testConnection',
  'save',
  'search',
  'download',
] as const;
