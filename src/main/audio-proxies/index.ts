/**
 * Main's store of the Preview's AUDIO PROXIES: temporary, Chromium-playable
 * copies of the open file's audio tracks whose codec the Preview can't
 * decode (AC-3, DTS, … — `isPreviewPlayableAudio`), converted through layer
 * A (`transcodeAudioProxy`), cached per stream while the file stays open,
 * served by the media protocol and deleted with the file. Stateful,
 * `electron`-free by rule (eslint-enforced) so vitest can load it; the IPC
 * adapter (`src/main/api/media.ts`) injects the folder and owns the open
 * file. Dependency direction: `api/ → audio-proxies/ → ffmpeg/`.
 */
export { createAudioProxies } from './private/audio-proxies';
export type {
  AudioProxies,
  AudioProxiesOptions,
  AudioProxy,
  PrepareAudioProxyResult,
} from './private/audio-proxies';
