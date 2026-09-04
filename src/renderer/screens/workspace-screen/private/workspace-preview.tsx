import type { FC } from 'react';

import { PanelVideo } from '@renderer/components/shared/panel-video';
import type {
  AudioStreamDescriptor,
  SubtitleStreamDescriptor,
} from '@renderer/shared/media';
import { useSubtitleOverlayCues } from '@renderer/state/subtitle-editing';
import { usePlayback } from '@renderer/state/workspace';
import type { LoadedMedia } from '@renderer/state/workspace';

/** Props for {@link WorkspacePreview}. */
export type WorkspacePreviewProps = {
  /** The loaded media (the screen only renders this panel with one). */
  media: LoadedMedia;
};

/**
 * The Preview panel, wired: `PanelVideo` fed by the playback state and the
 * live overlay-cue text. The position travels as the clock ANCHOR
 * (`playback.clock`) — this component re-renders on play/pause/seek and cue
 * changes only; the panel's timecode/seek-bar leaves interpolate the clock
 * per animation frame themselves (see `renderer/shared/playback`).
 *
 * @param props - {@link WorkspacePreviewProps}.
 * @returns The wired Preview panel.
 */
export const WorkspacePreview: FC<WorkspacePreviewProps> = ({ media }) => {
  const playback = usePlayback();
  const overlayCues = useSubtitleOverlayCues();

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
    />
  );
};
