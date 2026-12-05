import { memo, useEffect } from 'react';
import type { FC } from 'react';

import { Timeline } from '@renderer/components/shared/timeline';
import { useSetting } from '@renderer/state/settings';
import {
  registerTimelineControls,
  registerTimelineCueNavigation,
} from '@renderer/state/shortcuts';
import { useTimeline } from '@renderer/state/subtitle-editing';
import {
  usePlayback,
  useWorkspaceAudioStreams,
} from '@renderer/state/workspace';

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
 * @returns The wired Timeline panel.
 */
export const WorkspaceTimeline: FC = memo(function WorkspaceTimeline() {
  const timeline = useTimeline();
  const { selectedAudioIndex, selectAudio, ensureWaveform, seek } =
    usePlayback();
  const [timelineLayout] = useSetting('timelineLayout');
  const [waveformChannels] = useSetting('waveformChannels');
  const [normalizeWaveform] = useSetting('normalizeWaveform');

  // The "Waveform" setting decides how many channels the selected track is
  // read with: a change re-reads it (a cached read with the other channel
  // count doesn't count as read — see `ensureWaveform`).
  useEffect(() => {
    ensureWaveform();
  }, [ensureWaveform, waveformChannels, selectedAudioIndex]);

  const audioStreams = useWorkspaceAudioStreams();

  return (
    <Timeline
      registerCueNavigation={registerTimelineCueNavigation}
      registerControls={registerTimelineControls}
      cues={timeline.cues}
      secondaryCues={timeline.secondaryCues}
      cueLanguages={timeline.cueLanguages}
      secondaryCueLanguages={timeline.secondaryCueLanguages}
      onSelectSecondaryCue={timeline.selectSecondaryCue}
      onChangeSecondaryCue={timeline.changeSecondaryCue}
      onMoveSecondaryCueGroup={timeline.moveSecondaryCueGroup}
      clock={timeline.clock}
      duration={timeline.duration}
      windowDuration={timeline.windowDuration}
      selectedIndex={timeline.selectedIndex}
      secondarySelectedIndex={timeline.secondarySelectedIndex}
      layout={timelineLayout}
      audioStreams={audioStreams}
      selectedAudioIndex={selectedAudioIndex}
      waveform={timeline.waveform}
      normalizeWaveform={normalizeWaveform}
      onSelectAudio={selectAudio}
      onSelectCue={timeline.selectCue}
      onClearCueSelection={timeline.clearCueSelection}
      onChangeCue={timeline.changeCue}
      onMoveCueGroup={timeline.moveCueGroup}
      onSeek={seek}
      canZoomIn={timeline.canZoomIn}
      canZoomOut={timeline.canZoomOut}
      onZoomIn={timeline.zoomIn}
      onZoomOut={timeline.zoomOut}
      onZoomBy={timeline.zoomBy}
    />
  );
});
