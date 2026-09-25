import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { FC } from 'react';

import { PanelVideo } from '@renderer/components/shared/panel-video';
import { Code } from '@renderer/components/ui/code';
import { useDialog } from '@renderer/components/ui/dialog';
import { useSubtitleOverlayCues } from '@renderer/state/subtitle-editing';
import { useLoadedMedia, usePlayback } from '@renderer/state/workspace';
import type { LoadedMedia } from '@renderer/state/workspace';
import type {
  AudioStreamDescriptor,
  SubtitleStreamDescriptor,
} from '@shared/media';

/** Props for {@link WorkspacePreview}. */
export type WorkspacePreviewProps = {
  /** The loaded media (the screen only renders this panel with one). */
  media: LoadedMedia;
};

/**
 * Seconds of drift between the real `<video>` element's own position and a
 * commanded play/pause/seek target before the effect re-issues it — avoids
 * fighting the element's own sub-second scrubbing during normal playback.
 */
const SEEK_TOLERANCE_SECONDS = 0.05;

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
 * @param props - {@link WorkspacePreviewProps}.
 * @returns The wired Preview panel.
 */
/**
 * Chromium's `HTMLMediaElement.audioTracks`, exposed by the
 * `AudioVideoTracks` Blink feature main enables on the window — TypeScript's
 * DOM library dropped it (Safari-only on the open web), so the shape is
 * declared here: one entry per audio stream, in CONTAINER order, and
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

export const WorkspacePreview: FC<WorkspacePreviewProps> = ({ media }) => {
  const playback = usePlayback();
  const { videoUrl, isDemoVideo, closeFile } = useLoadedMedia();
  const overlayCues = useSubtitleOverlayCues();
  const videoRef = useRef<HTMLVideoElement>(null);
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
        video.play().catch(() => undefined);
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

  const audioStreams = useMemo(
    () =>
      media.streams.filter(
        (stream): stream is AudioStreamDescriptor => stream.type === 'audio'
      ),
    [media.streams]
  );
  const subtitleStreams = media.streams.filter(
    (stream): stream is SubtitleStreamDescriptor => stream.type === 'subtitle'
  );

  // The selected audio stream is the one the element PLAYS, not just the
  // waveform's source: enable its entry of `audioTracks` and disable the
  // rest. The list has one entry per audio stream in container order — the
  // same order the probe lists them — so the selected stream's position
  // among the audio streams is its position in the list. Applied on every
  // selection change and again at `loadedmetadata`, since the list only
  // exists from then on. Never for the demo (a fixture with one track).
  const applyAudioTrack = useCallback((): void => {
    const video = videoRef.current as VideoWithAudioTracks | null;
    const tracks = video?.audioTracks;
    if (!tracks || isDemoVideo) return;
    const position = audioStreams.findIndex(
      (stream) => stream.index === playback.selectedAudioIndex
    );
    if (position === -1) return;
    for (let entry = 0; entry < tracks.length; entry++) {
      const track = tracks[entry];
      if (!track) continue;
      track.enabled = entry === position;
    }
  }, [audioStreams, isDemoVideo, playback.selectedAudioIndex]);

  useEffect(() => {
    applyAudioTrack();
  }, [applyAudioTrack]);

  return (
    <>
      <PanelVideo
        audioStreams={audioStreams}
        subtitleStreams={subtitleStreams}
        selectedAudioIndex={playback.selectedAudioIndex}
        selectedSubtitleIndex={playback.selectedSubtitleIndex}
        overlayCues={overlayCues}
        clock={playback.clock}
        duration={playback.duration}
        volume={playback.volume}
        onSelectAudio={playback.selectAudio}
        onSelectSubtitle={playback.selectSubtitle}
        onTogglePlay={playback.togglePlay}
        onSeek={playback.seek}
        onJumpBack={playback.jumpBack}
        onJumpForward={playback.jumpForward}
        onPreviousFrame={playback.previousFrame}
        onNextFrame={playback.nextFrame}
        onVolumeChange={playback.setVolume}
      >
        {videoUrl && (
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
            onError={isDemoVideo ? undefined : showPlaybackError}
          />
        )}
      </PanelVideo>
      <PlaybackErrorDialog />
    </>
  );
};
