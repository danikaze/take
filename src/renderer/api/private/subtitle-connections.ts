import type {
  SubtitleConnectionsApi,
  SubtitleDownloadProgress,
} from '@shared/api/subtitle-connections';

import { bridge } from './bridge';

export const subtitleConnectionStatus: SubtitleConnectionsApi['status'] = () =>
  bridge().subtitleConnections.status();
export const getSubtitleQuota: SubtitleConnectionsApi['quota'] = () =>
  bridge().subtitleConnections.quota();
export const testSubtitleConnection: SubtitleConnectionsApi['testConnection'] =
  () => bridge().subtitleConnections.testConnection();
export const saveSubtitleConnection: SubtitleConnectionsApi['save'] = (
  username,
  password
) => bridge().subtitleConnections.save(username, password);
export const searchSubtitles: SubtitleConnectionsApi['search'] = (
  query,
  languages,
  page
) => bridge().subtitleConnections.search(query, languages, page);
export const downloadSubtitles: SubtitleConnectionsApi['download'] = (
  matches,
  requestId
) => bridge().subtitleConnections.download(matches, requestId);

export function onSubtitleDownloadProgress(
  listener: (progress: SubtitleDownloadProgress) => void
): () => void {
  return bridge().events.on('subtitleConnections.downloadProgress', listener);
}
