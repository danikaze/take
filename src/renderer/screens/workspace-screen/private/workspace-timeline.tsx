import { useEffect } from 'react';
import type { FC } from 'react';

import { Timeline } from '@renderer/components/shared/timeline';
import { useSetting } from '@renderer/state/settings';
import { useTimeline } from '@renderer/state/subtitle-editing';
import { usePlayback } from '@renderer/state/workspace';
import type { LoadedMedia } from '@renderer/state/workspace';
import type { AudioStreamDescriptor } from '@shared/media';

/** Props for {@link WorkspaceTimeline}. */
export type WorkspaceTimelineProps = {
  /** The loaded media (source of the waveform's audio streams). */
  media: LoadedMedia;
};

/**
 * The Timeline panel, wired: `Timeline` fed by the timeline view (edited
 * cues, the playback clock, shared cue selection, block drag-editing via
 * `changeCue`) and the file's audio streams for the waveform-source select —
 * that selection is deliberately SHARED with the preview's Audio select
 * (both drive `usePlayback`'s `selectedAudioIndex`): the waveform pictures
 * the track being played, drawn from the peaks `media.readWaveform` decoded
 * for it (`useTimeline().waveform` — loading and failure states included). The playhead travels as the clock ANCHOR — the
 * timeline's strip interpolates it per animation frame itself (see
 * `renderer/shared/playback`), so this component re-renders only on
 * play/pause/seek, zoom, and cue changes.
 *
 * @param props - {@link WorkspaceTimelineProps}.
 * @returns The wired Timeline panel.
 */
export const WorkspaceTimeline: FC<WorkspaceTimelineProps> = ({ media }) => {
  const timeline = useTimeline();
  const { selectedAudioIndex, selectAudio, ensureWaveform, seek } =
    usePlayback();
  const [timelineLayout] = useSetting('timelineLayout');
  const [waveformChannels] = useSetting('waveformChannels');

  // The "Waveform" setting decides how many channels the selected track is
  // read with: a change re-reads it (a cached read with the other channel
  // count doesn't count as read — see `ensureWaveform`).
  useEffect(() => {
    ensureWaveform();
  }, [ensureWaveform, waveformChannels]);

  const audioStreams = media.streams.filter(
    (stream): stream is AudioStreamDescriptor => stream.type === 'audio'
  );

  return (
    <Timeline
      cues={timeline.cues}
      clock={timeline.clock}
      duration={timeline.duration}
      windowDuration={timeline.windowDuration}
      selectedIndex={timeline.selectedIndex}
      layout={timelineLayout}
      audioStreams={audioStreams}
      selectedAudioIndex={selectedAudioIndex}
      waveform={timeline.waveform}
      onSelectAudio={selectAudio}
      onSelectCue={timeline.selectCue}
      onChangeCue={timeline.changeCue}
      onSeek={seek}
      onZoomIn={timeline.zoomIn}
      onZoomOut={timeline.zoomOut}
      onZoomBy={timeline.zoomBy}
    />
  );
};
