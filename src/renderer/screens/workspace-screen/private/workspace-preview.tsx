import { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import type { FC } from 'react';

import {
  PanelVideo,
  VideoOverlay,
} from '@renderer/components/shared/panel-video';
import type { PanelVideoAudioNote } from '@renderer/components/shared/panel-video';
import { Code } from '@renderer/components/ui/code';
import { useDialog } from '@renderer/components/ui/dialog';
import { useAppConstants } from '@renderer/shared/app-constants';
import type { PlaybackClock } from '@renderer/shared/playback';
import { shortcutLabels } from '@renderer/shared/shortcuts';
import { log } from '@renderer/state/logs';
import { useNavigation } from '@renderer/state/navigation';
import { useSetting } from '@renderer/state/settings';
import { useSubtitleOverlayCues } from '@renderer/state/subtitle-editing';
import {
  useAudioProxy,
  useLoadedMedia,
  usePlayback,
  useWorkspaceAudioStreams,
  useWorkspaceSubtitleStreams,
} from '@renderer/state/workspace';
import type { AudioProxyView, LoadedMedia } from '@renderer/state/workspace';
import { ShortcutCommand, effectiveShortcut } from '@shared/api/shortcuts';
import { isPreviewPlayableAudio } from '@shared/media';
import type { AudioStreamDescriptor } from '@shared/media';
import type { Milliseconds } from '@shared/types';

import { useProxyAudio } from './use-proxy-audio';

/** Props for {@link WorkspacePreview}. */
export type WorkspacePreviewProps = {
  /** The loaded media (the screen only renders this panel with one). */
  media: LoadedMedia;
};

const WorkspaceSubtitleOverlay: FC<{
  clock: PlaybackClock;
  duration: Milliseconds;
}> = ({ clock, duration }) => {
  const cues = useSubtitleOverlayCues();
  return cues.length > 0 ? (
    <VideoOverlay cues={cues} clock={clock} duration={duration} />
  ) : null;
};

/**
 * Seconds of drift between the real `<video>` element's own position and a
 * commanded play/pause/seek target before the effect re-issues it — avoids
 * fighting the element's own sub-second scrubbing during normal playback.
 */
const SEEK_TOLERANCE_SECONDS = 0.05;

/**
 * Chromium's `HTMLMediaElement.audioTracks`, exposed by the
 * `AudioVideoTracks` Blink feature main enables on the window — TypeScript's
 * DOM library dropped it (Safari-only on the open web), so the shape is
 * declared here: one entry per audio stream Chromium can DECODE, in
 * container order (it skips the others — `isPreviewPlayableAudio`), and
 * setting `enabled` switches which one the demuxer plays.
 */
type AudioTrackLike = {
  /** Whether the demuxer plays this track. Exactly one is enabled. */
  enabled: boolean;
};

/** A `<video>` element with the experimental `audioTracks` list. */
type VideoWithAudioTracks = HTMLVideoElement & {
  /** Absent when the Blink feature is off. */
  audioTracks?: ArrayLike<AudioTrackLike>;
};

/**
 * The note telling why a track the Preview can't decode is silent — or
 * when it will play: the conversion turned off, its proxy on the way (with
 * the share of the file converted, once known), or its failure.
 *
 * @param codec - The selected track's codec.
 * @param proxy - Its audio proxy, as the workspace state has it.
 * @param converts - Whether the `convertPreviewAudio` setting is on.
 * @param duration - The file's duration, for the progress share.
 * @returns The note, or `undefined` once the proxy is ready to play.
 */
function audioNoteFor(
  codec: string,
  proxy: AudioProxyView,
  converts: boolean,
  duration: Milliseconds | undefined
): PanelVideoAudioNote | undefined {
  const { state, convertedUpTo } = proxy;
  if (state === undefined) {
    return converts
      ? undefined
      : { status: 'off', codec, external: proxy.external };
  }
  switch (state.status) {
    case 'checking-cache':
      return undefined;
    case 'queued':
      return { status: 'queued', codec };
    case 'converting':
      return {
        status: 'converting',
        codec,
        progress:
          convertedUpTo !== undefined && duration
            ? convertedUpTo / duration
            : undefined,
      };
    case 'failed':
      return { status: 'failed', codec, error: state.error };
    case 'ready':
      return undefined;
    default:
      return state satisfies never;
  }
}

/**
 * The Preview panel, wired: `PanelVideo` fed by the playback state and the
 * live overlay-cue text, plus the real `<video>` element whenever
 * `useLoadedMedia().videoUrl` is set — a real file opened by path
 * (`loadMediaPath`; main streams it through `take-media://`) OR the built-in
 * demo fixture (`loadDemoMedia`, dev-only); `undefined` only
 * for the empty state, where the panel falls back to its placeholder glyph.
 * The position travels as the clock ANCHOR (`playback.clock`) — this
 * component re-renders on play/pause/seek and cue changes only; the panel's
 * timecode/seek-bar leaves interpolate the clock per animation frame
 * themselves (see `renderer/shared/playback`).
 *
 * For a REAL file the element is the one exception to "nothing ticks": its
 * `timeupdate` corrects the clock's drift (`syncVideoPosition`) and
 * `loadedmetadata` fills in the real duration (`reportVideoMetadata`) —
 * neither touches ffmpeg/ffprobe. For the DEMO fixture (`isDemoVideo`) it's
 * the other way around: the clock/duration stay the FICTIONAL mock scenario
 * (see `isDemoVideoAtom`), so those two events are ignored, the element
 * LOOPS (`<video loop>`), and the commanding effect below WRAPS the clock's
 * position onto the element's real (short) duration via modulo instead of
 * using it directly — playing or seeking anywhere across the fictional
 * timeline always lands somewhere valid in the real, looping clip.
 *
 * A REAL file's `onError` (never wired for the demo fixture, a committed,
 * already-decode-tested asset) catches what the drop zone's extension gate
 * can't: a correctly-named but corrupt file, or a codec Chromium can't
 * decode — `isVideoFileName` only ever checked the name (see
 * `WorkspaceDropZone`). Shown with the SAME `ui/dialog` pattern (naming the
 * file via `ui/code`) via `useDialog`'s `onClose` option, which runs
 * `closeFile()` no matter how the dialog is dismissed — not just its "OK"
 * button — since nothing plays, so there's nothing to return to.
 *
 * The selected audio track plays in one of two ways. A track Chromium
 * decodes (`isPreviewPlayableAudio`) plays in the element itself, switched
 * through `audioTracks`. Any other (AC-3, DTS, … — Chromium skips them) is
 * converted into an AUDIO PROXY when the `convertPreviewAudio` setting is
 * on (`useAudioProxy`), and a hidden `<audio>` element plays it in step
 * with the muted video (`useProxyAudio`); until then — or for good, with
 * the conversion off — a note over the video says why there is no sound.
 *
 * @param props - {@link WorkspacePreviewProps}.
 * @returns The wired Preview panel.
 */
const WorkspacePreviewView: FC<WorkspacePreviewProps> = ({ media }) => {
  const playback = usePlayback();
  const [shortcutOverrides] = useSetting('shortcuts');
  const { isMac, cmdOrControlKeySymbol } = useAppConstants();
  const playShortcut = effectiveShortcut(
    shortcutOverrides,
    ShortcutCommand.PlayPause,
    isMac
  );
  const { videoUrl, isDemoVideo, closeFile } = useLoadedMedia();
  const audioProxy = useAudioProxy();
  const { ensureAudioProxy } = audioProxy;
  const [convertPreviewAudio] = useSetting('convertPreviewAudio');
  const { navigate } = useNavigation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const { show: showPlaybackError, Dialog: PlaybackErrorDialog } = useDialog({
    title: 'Playback error',
    onClose: closeFile,
    children: (
      <p>
        <Code>{media.file.name}</Code> could not be played. It may be corrupted,
        or use a codec this app can't decode.
      </p>
    ),
    actions: [{ label: 'OK', onClick: ({ close }) => close() }],
  });

  // Commands the real element on play/pause/seek — the clock changes only
  // then (see `renderer/shared/playback`), so this never fights the
  // element's own frame-by-frame playback. While PAUSED the target is
  // always applied exactly (frame-stepping moves by a fraction of
  // SEEK_TOLERANCE_SECONDS, e.g. 40ms at 25fps — tolerating that would
  // silently no-op the step); while PLAYING only a drift past the
  // tolerance re-seeks, so normal playback doesn't fight the element's own
  // advancing `currentTime` with redundant writes every render. For the
  // demo fixture the target wraps onto the element's own (real, short)
  // duration via modulo — see the component doc above.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const realDuration = video.duration;
    const wrapsToRealDuration =
      isDemoVideo && Number.isFinite(realDuration) && realDuration > 0;
    const targetSeconds = wrapsToRealDuration
      ? (playback.clock.position / 1000) % realDuration
      : playback.clock.position / 1000;
    const playing = playback.clock.startedAt !== undefined;
    if (
      !playing ||
      Math.abs(video.currentTime - targetSeconds) > SEEK_TOLERANCE_SECONDS
    ) {
      video.currentTime = targetSeconds;
    }
    if (playing) {
      if (video.paused) {
        video.play().catch((error: unknown) => {
          // A pause or seek interrupting the start is routine; anything
          // else means the clock runs while the picture stands still.
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }
          log.warn(`The preview could not start playing ${video.src}:`, error);
        });
      }
    } else if (!video.paused) {
      video.pause();
    }
  }, [playback.clock, isDemoVideo]);

  // Volume is 0-100 in state, 0-1 on the element.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = playback.volume / 100;
  }, [playback.volume]);

  const embeddedAudioStreams = useMemo(
    () =>
      media.streams.filter(
        (stream): stream is AudioStreamDescriptor => stream.type === 'audio'
      ),
    [media.streams]
  );
  const audioStreams = useWorkspaceAudioStreams();
  const subtitleStreams = useWorkspaceSubtitleStreams();
  // The streams the element itself can play — exactly the ones Chromium
  // lists in `audioTracks`.
  const decodableAudioStreams = useMemo(
    () =>
      embeddedAudioStreams.filter((stream) =>
        isPreviewPlayableAudio(stream.codec)
      ),
    [embeddedAudioStreams]
  );
  const selectedAudio = audioStreams.find(
    (stream) => stream.index === playback.selectedAudioIndex
  );
  // The element plays the selected track itself — or there's nothing to
  // play another way (no track, the demo's fixture).
  const playsInElement =
    selectedAudio === undefined ||
    (!audioProxy.external &&
      (isDemoVideo || isPreviewPlayableAudio(selectedAudio.codec)));
  const proxyUrl =
    !playsInElement && audioProxy.state?.status === 'ready'
      ? audioProxy.state.url
      : undefined;
  const audioNote =
    !selectedAudio || playsInElement || proxyUrl !== undefined
      ? undefined
      : audioNoteFor(
          selectedAudio.codec,
          audioProxy,
          convertPreviewAudio,
          audioProxy.external ? undefined : media.file.duration
        );

  useProxyAudio(videoRef, audioRef, proxyUrl, playback.volume, playback.muted);

  // Turning the conversion on converts the selected track if it needs it
  // (turning it off is main's to follow: it cancels the conversion).
  useEffect(() => {
    ensureAudioProxy();
  }, [ensureAudioProxy, convertPreviewAudio, playback.selectedAudioIndex]);

  // A track the element can't play is silent there anyway, but muting
  // keeps Chromium from playing ANOTHER (decodable) track under a selection
  // that names this one — and the proxy, if any, plays instead.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted =
      playback.muted ||
      !playsInElement ||
      (selectedAudio === undefined && embeddedAudioStreams.length > 0);
  }, [
    playback.muted,
    playsInElement,
    selectedAudio,
    embeddedAudioStreams,
    videoUrl,
  ]);

  // The selected audio stream is the one the element PLAYS, not just the
  // waveform's source: enable its entry of `audioTracks` and disable the
  // rest. The list has one entry per stream Chromium decodes, in container
  // order — the order the probe lists them — so the selected stream's
  // position among the decodable streams is its position in the list.
  // Applied on every selection change and again at `loadedmetadata`, since
  // the list only exists from then on. Not for a track the element can't
  // play (muted above), nor for the demo (a fixture with one track).
  const applyAudioTrack = useCallback((): void => {
    const video = videoRef.current as VideoWithAudioTracks | null;
    const tracks = video?.audioTracks;
    if (!tracks || isDemoVideo) return;
    const position = decodableAudioStreams.findIndex(
      (stream) => stream.index === playback.selectedAudioIndex
    );
    if (position === -1) return;
    for (let entry = 0; entry < tracks.length; entry++) {
      const track = tracks[entry];
      if (!track) continue;
      track.enabled = entry === position;
    }
  }, [decodableAudioStreams, isDemoVideo, playback.selectedAudioIndex]);

  useEffect(() => {
    applyAudioTrack();
  }, [applyAudioTrack]);

  /**
   * Logs what the element made of a real file once its metadata loaded —
   * and warns when its audio track list doesn't match the probe's
   * decodable audio streams: the selection maps by position, so a mismatch
   * plays the wrong track (or none switches at all without the Blink
   * feature).
   */
  const logLoadedMetadata = (video: VideoWithAudioTracks): void => {
    const tracks = video.audioTracks?.length;
    log.debug(
      `The preview loaded ${media.file.path}: ${video.videoWidth}x${video.videoHeight}, ${video.duration.toFixed(3)} s, audio tracks: ${tracks ?? 'unavailable'}`
    );
    // Before the probe answers there is nothing to compare with.
    if (media.probe.status !== 'ready') return;
    const decodable = decodableAudioStreams.length;
    if (tracks === undefined) {
      if (decodable < 2) return;
      log.warn(
        'The preview cannot switch audio tracks: the audioTracks list is unavailable'
      );
      return;
    }
    if (tracks === decodable) return;
    log.warn(
      `The preview lists ${tracks} audio track(s) but the probe found ${decodable} it can decode: the selected track may not be the one playing`
    );
  };

  /** Logs why a real file can't play, then shows the dialog that closes it. */
  const reportPlaybackError = (video: HTMLVideoElement): void => {
    const reason = video.error
      ? `media error ${video.error.code}: ${video.error.message || 'no detail'}`
      : 'no media error reported';
    log.warn(`The preview could not play ${media.file.path} (${reason})`);
    showPlaybackError();
  };

  return (
    <>
      <PanelVideo
        playShortcutLabel={
          playShortcut
            ? shortcutLabels(playShortcut, isMac, cmdOrControlKeySymbol).join(
                ' + '
              )
            : undefined
        }
        audioStreams={audioStreams}
        subtitleStreams={subtitleStreams}
        selectedAudioIndex={playback.selectedAudioIndex}
        selectedSubtitleIndex={playback.selectedSubtitleIndex}
        subtitleOverlay={
          <WorkspaceSubtitleOverlay
            clock={playback.clock}
            duration={playback.duration}
          />
        }
        audioNote={audioNote}
        onOpenAudioSettings={() =>
          navigate({ screen: 'settings', section: 'playback' })
        }
        clock={playback.clock}
        duration={playback.duration}
        volume={playback.volume}
        muted={playback.muted}
        onSelectAudio={playback.selectAudio}
        onSelectSubtitle={playback.selectSubtitle}
        onTogglePlay={playback.togglePlay}
        onSeek={playback.seek}
        onJumpBack={playback.jumpBack}
        onJumpForward={playback.jumpForward}
        onPreviousFrame={playback.previousFrame}
        onNextFrame={playback.nextFrame}
        onVolumeChange={playback.setVolume}
        onToggleMute={playback.toggleMute}
      >
        {videoUrl && (
          <>
            <video
              ref={videoRef}
              src={videoUrl}
              loop={isDemoVideo}
              className="h-full w-full object-contain"
              onLoadedMetadata={
                isDemoVideo
                  ? undefined
                  : (event) => {
                      playback.reportVideoMetadata(
                        event.currentTarget.duration * 1000
                      );
                      applyAudioTrack();
                      logLoadedMetadata(event.currentTarget);
                    }
              }
              onTimeUpdate={
                isDemoVideo
                  ? undefined
                  : (event) =>
                      playback.syncVideoPosition(
                        event.currentTarget.currentTime * 1000
                      )
              }
              onError={
                isDemoVideo
                  ? undefined
                  : (event) => reportPlaybackError(event.currentTarget)
              }
            />
            {proxyUrl !== undefined && (
              // The audio proxy of a track the element can't decode, kept in
              // step with it by `useProxyAudio`; renders nothing (no controls).
              <audio
                key={proxyUrl}
                ref={audioRef}
                src={proxyUrl}
                preload="auto"
              />
            )}
          </>
        )}
      </PanelVideo>
      <PlaybackErrorDialog />
    </>
  );
};

export const WorkspacePreview = memo(WorkspacePreviewView);
