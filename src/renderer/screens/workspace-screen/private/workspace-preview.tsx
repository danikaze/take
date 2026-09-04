import { useEffect, useRef } from 'react';
import type { FC } from 'react';

import { PanelVideo } from '@renderer/components/shared/panel-video';
import type {
  AudioStreamDescriptor,
  SubtitleStreamDescriptor,
} from '@renderer/shared/media';
import { useSubtitleOverlayCues } from '@renderer/state/subtitle-editing';
import { useLoadedMedia, usePlayback } from '@renderer/state/workspace';
import type { LoadedMedia } from '@renderer/state/workspace';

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
 * live overlay-cue text, plus the real `<video>` element when a real file
 * was dropped (`useLoadedMedia().videoUrl` — the demo file has no bytes, so
 * it stays the placeholder glyph; see `loadRealMedia`). The position travels
 * as the clock ANCHOR (`playback.clock`) — this component re-renders on
 * play/pause/seek and cue changes only; the panel's timecode/seek-bar leaves
 * interpolate the clock per animation frame themselves (see
 * `renderer/shared/playback`). The real element is the one exception to
 * "nothing ticks": its `timeupdate` corrects the clock's drift
 * (`syncVideoPosition`) and `loadedmetadata` fills in the real duration
 * (`reportVideoMetadata`) — neither touches ffmpeg/ffprobe.
 *
 * @param props - {@link WorkspacePreviewProps}.
 * @returns The wired Preview panel.
 */
export const WorkspacePreview: FC<WorkspacePreviewProps> = ({ media }) => {
  const playback = usePlayback();
  const { videoUrl } = useLoadedMedia();
  const overlayCues = useSubtitleOverlayCues();
  const videoRef = useRef<HTMLVideoElement>(null);

  // Commands the real element on play/pause/seek — the clock changes only
  // then (see `renderer/shared/playback`), so this never fights the
  // element's own frame-by-frame playback. While PAUSED the target is
  // always applied exactly (frame-stepping moves by a fraction of
  // SEEK_TOLERANCE_SECONDS, e.g. 40ms at 25fps — tolerating that would
  // silently no-op the step); while PLAYING only a drift past the
  // tolerance re-seeks, so normal playback doesn't fight the element's own
  // advancing `currentTime` with redundant writes every render.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const targetSeconds = playback.clock.position / 1000;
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
  }, [playback.clock]);

  // Volume is 0-100 in state, 0-1 on the element.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = playback.volume / 100;
  }, [playback.volume]);

  const audioStreams = media.streams.filter(
    (stream): stream is AudioStreamDescriptor => stream.type === 'audio'
  );
  const subtitleStreams = media.streams.filter(
    (stream): stream is SubtitleStreamDescriptor => stream.type === 'subtitle'
  );

  return (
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
          className="h-full w-full object-contain"
          onLoadedMetadata={(event) =>
            playback.reportVideoMetadata(event.currentTarget.duration * 1000)
          }
          onTimeUpdate={(event) =>
            playback.syncVideoPosition(event.currentTarget.currentTime * 1000)
          }
        />
      )}
    </PanelVideo>
  );
};
