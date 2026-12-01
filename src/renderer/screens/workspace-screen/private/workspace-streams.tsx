import { memo } from 'react';
import type { FC } from 'react';

import { PanelStreams } from '@renderer/components/shared/panel-streams';
import { useNavigation } from '@renderer/state/navigation';
import { useSetting } from '@renderer/state/settings';
import { useStreamsPanel } from '@renderer/state/workspace';

/**
 * The Streams panel, wired: `PanelStreams` fed by the workspace's stream
 * rows (pristine streams + staged marks derived from the active jobs), the
 * probe's state (loading while ffprobe runs, the failure copy when it
 * couldn't — with "Set up ffmpeg" leading to Settings → FFmpeg when no
 * ffprobe resolves, roadmap 4.6) and the staging actions. `onEditStream`
 * is handled by Stream info. The Add picker is available when the probe can supply
 * the stream list needed to stage a job.
 *
 * @returns The wired Streams panel.
 */
export const WorkspaceStreams: FC = memo(function WorkspaceStreams() {
  const panel = useStreamsPanel();
  const { navigate } = useNavigation();
  const [preferences] = useSetting('preferredLanguageOrder');
  const [recentLanguages, setRecentLanguages] = useSetting(
    'recentStreamLanguages'
  );
  const [streamSizeMode] = useSetting('streamSizeMode');
  const organizeDisabledReason =
    preferences.length === 0
      ? 'Add a language in Settings → Streams → Preferred language order to enable Organize.'
      : panel.probe.status !== 'ready' || !panel.organizeStreams
        ? 'Organize is available when the media streams are ready to edit.'
        : undefined;

  return (
    <PanelStreams
      items={panel.items}
      file={panel.file}
      getStreamSize={panel.getStreamSize}
      streamSizeMode={streamSizeMode}
      recentLanguages={{ codes: recentLanguages, onChange: setRecentLanguages }}
      onSaveStreamMetadata={panel.editStreamMetadata}
      loading={panel.probe.status === 'loading'}
      probeError={
        panel.probe.status === 'failed' ? panel.probe.error.kind : undefined
      }
      onSetUpFfmpeg={() => navigate({ screen: 'settings', section: 'ffmpeg' })}
      filter={panel.filter}
      selectedIndices={panel.selectedIndices}
      secondarySubtitleIndex={panel.secondarySubtitleIndex}
      canExtractSelectedStreams={panel.canExtractSelectedStreams}
      onExtractSelectedStreams={panel.extractSelectedStreams}
      canMergeSelectedSubtitles={panel.canMergeSelectedSubtitles}
      loadingMergeSelection={panel.loadingMergeSelection}
      onMergeSelectedSubtitles={(start) =>
        void panel.mergeSelectedSubtitles(start)
      }
      onFilterChange={panel.setFilter}
      onSelectStream={panel.selectStream}
      onAddStream={
        panel.probe.status === 'failed' ? undefined : panel.stageAddStream
      }
      onExtractStream={panel.extractStream}
      onRemoveStream={panel.stageRemoveStream}
      onReorderStreams={panel.reorderStreams}
      onOrganizeStreams={(start) => void panel.organizeStreams?.(start)}
      organizeDisabledReason={organizeDisabledReason}
    />
  );
});
