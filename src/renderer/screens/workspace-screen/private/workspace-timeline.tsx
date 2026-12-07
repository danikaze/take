import { memo, useEffect, useMemo } from 'react';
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
  const [snapCues, setSnapCues] = useSetting('snapTimelineCues');
  const [linkCueEdges, setLinkCueEdges] = useSetting('linkTimelineCueEdges');
  const [cueSnapThreshold] = useSetting('cueSnapThreshold');
  const [cueLinkThreshold] = useSetting('cueLinkThreshold');
  const [waveformChannels] = useSetting('waveformChannels');
  const [normalizeWaveform, setNormalizeWaveform] =
    useSetting('normalizeWaveform');

  useEffect(() => {
    ensureWaveform();
  }, [ensureWaveform, selectedAudioIndex]);

  const audioStreams = useWorkspaceAudioStreams();
  const waveform = useMemo(() => {
    const state = timeline.waveform;
    if (waveformChannels !== 'mono' || !state || state.status === 'failed') {
      return state;
    }
    const source = state.waveform;
    if (source?.channels !== 2) return state;

    // Each mono bucket preserves the stronger of the two channel peaks.
    const peaks = new Uint8Array(source.peaks.length / 2);
    for (let bucket = 0; bucket < peaks.length; bucket++) {
      peaks[bucket] = Math.max(
        source.peaks[2 * bucket]!,
        source.peaks[2 * bucket + 1]!
      );
    }
    return { ...state, waveform: { ...source, channels: 1 as const, peaks } };
  }, [timeline.waveform, waveformChannels]);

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
      selectedIndices={timeline.selectedIndices}
      secondarySelectedIndices={timeline.secondarySelectedIndices}
      selectedIndex={timeline.selectedIndex}
      secondarySelectedIndex={timeline.secondarySelectedIndex}
      layout={timelineLayout}
      snapCues={snapCues}
      linkCueEdges={linkCueEdges}
      onLinkCueEdgesChange={setLinkCueEdges}
      onSnapCuesChange={setSnapCues}
      cueSnapThreshold={cueSnapThreshold}
      cueLinkThreshold={cueLinkThreshold}
      audioStreams={audioStreams}
      selectedAudioIndex={selectedAudioIndex}
      waveform={waveform}
      normalizeWaveform={normalizeWaveform}
      onNormalizeWaveformChange={setNormalizeWaveform}
      onSelectAudio={selectAudio}
      onSelectCue={timeline.selectCue}
      onClearCueSelection={timeline.clearCueSelection}
      onDistributeCues={timeline.distributeCues}
      distributeDisabledReason={timeline.distributeDisabledReason}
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
