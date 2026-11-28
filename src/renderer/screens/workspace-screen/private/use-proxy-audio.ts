import { useEffect } from 'react';
import type { RefObject } from 'react';

import { log } from '@renderer/state/logs';

/**
 * Seconds the proxy's position may drift from the video's while both play
 * before the proxy is re-seeked: a seek is an audible hiccup, so small
 * drifts (the two elements start a few tens of milliseconds apart, and
 * the video's clock isn't the sound card's) are let be.
 */
const PROXY_DRIFT_SECONDS = 0.15;

/**
 * Keeps the Preview's hidden `<audio>` element — playing an AUDIO PROXY,
 * the converted copy of a track Chromium can't decode — in step with the
 * `<video>` element, which stays the master: the proxy follows its
 * play/pause, its seeks and its stalls (`waiting`: a large file read from
 * a slow disk), is re-seeked whenever it drifts past
 * {@link PROXY_DRIFT_SECONDS}, and catches up when it loads mid-playback
 * (the conversion finished while the video played). The video itself is
 * muted meanwhile (see `WorkspacePreview`).
 *
 * @param videoRef - The Preview's `<video>` element.
 * @param audioRef - The `<audio>` element playing the proxy.
 * @param url - The proxy's URL; `undefined` while there is none (nothing to sync).
 * @param volume - The volume percentage, 0–100.
 * @param muted - Whether the preview is muted.
 * @example
 * ```tsx
 * useProxyAudio(videoRef, audioRef, proxyUrl, playback.volume, playback.muted);
 * return proxyUrl && <audio ref={audioRef} src={proxyUrl} preload="auto" />;
 * ```
 */
export function useProxyAudio(
  videoRef: RefObject<HTMLVideoElement | null>,
  audioRef: RefObject<HTMLAudioElement | null>,
  url: string | undefined,
  volume: number,
  muted: boolean
): void {
  // Volume is 0-100 in state, 0-1 on the element; re-applied when a new
  // proxy element mounts.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume / 100;
    audio.muted = muted;
  }, [audioRef, url, volume, muted]);

  useEffect(() => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio || url === undefined) return;

    /** Moves the proxy to the video's position, unless within `tolerance`. */
    const align = (tolerance: number): void => {
      const position = Number.isFinite(audio.duration)
        ? Math.min(video.currentTime, audio.duration)
        : video.currentTime;
      if (Math.abs(audio.currentTime - position) <= tolerance) return;
      audio.currentTime = position;
    };
    /** Starts the proxy where the video is. */
    const play = (): void => {
      align(0);
      if (video.currentTime >= audio.duration) {
        audio.pause();
        return;
      }
      audio.play().catch((error: unknown) => {
        // A pause or seek interrupting the start is routine.
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        log.warn(`The preview could not play the audio proxy ${url}:`, error);
      });
    };
    const stop = (): void => {
      audio.pause();
      align(0);
    };
    const follow = (): void => {
      if (video.paused || video.seeking) return;
      if (audio.paused) {
        play();
        return;
      }
      align(PROXY_DRIFT_SECONDS);
    };
    const onLoaded = (): void => {
      if (video.paused) {
        align(0);
        return;
      }
      play();
    };
    const onStall = (): void => audio.pause();
    const onSeek = (): void => align(0);

    video.addEventListener('playing', play);
    video.addEventListener('pause', stop);
    video.addEventListener('waiting', onStall);
    video.addEventListener('seeking', onSeek);
    video.addEventListener('timeupdate', follow);
    audio.addEventListener('loadedmetadata', onLoaded);
    return () => {
      video.removeEventListener('playing', play);
      video.removeEventListener('pause', stop);
      video.removeEventListener('waiting', onStall);
      video.removeEventListener('seeking', onSeek);
      video.removeEventListener('timeupdate', follow);
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.pause();
    };
  }, [videoRef, audioRef, url]);
}
