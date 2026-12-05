import { memo, useState } from 'react';
import type { FC } from 'react';

import { PanelStreams } from '@renderer/components/shared/panel-streams';
import { Button } from '@renderer/components/ui/button';
import { SubtitleSearchIcon } from '@renderer/components/ui/icons';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { useNavigation } from '@renderer/state/navigation';
import { useSetting } from '@renderer/state/settings';
import {
  subtitleWorkspaceGeneration,
  useStreamsPanel,
} from '@renderer/state/workspace';

import { DownloadSubtitlesDialog } from './download-subtitles-dialog';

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
  const video = panel.items.find(
    ({ stream }) => stream.type === 'video'
  )?.stream;
  const [dialogGeneration, setDialogGeneration] = useState<number>();
  const generation = subtitleWorkspaceGeneration();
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
    <>
      {panel.file && dialogGeneration === generation && (
        <DownloadSubtitlesDialog
          key={generation}
          fileName={panel.file.name}
          videoFps={video?.type === 'video' ? video.frameRate : undefined}
          generation={generation}
          preferences={preferences}
          presentLanguages={panel.items.flatMap(({ stream, staged }) =>
            stream.type === 'subtitle' &&
            staged !== 'removed' &&
            stream.language
              ? [stream.language]
              : []
          )}
          onClose={() => setDialogGeneration(undefined)}
        />
      )}
      <PanelStreams
        beforeFilter={
          panel.file && (
            <Tooltip content="Find subtitles">
              <Button
                size="sm"
                square
                className="size-[22px]"
                ariaLabel="Find subtitles"
                disabled={panel.probe.status !== 'ready'}
                onClick={() => setDialogGeneration(generation)}
              >
                <SubtitleSearchIcon size={16} className="shrink-0" />
              </Button>
            </Tooltip>
          )
        }
        items={panel.items}
        file={panel.file}
        getStreamSize={panel.getStreamSize}
        streamSizeMode={streamSizeMode}
        preferredLanguages={preferences}
        recentLanguages={{
          codes: recentLanguages,
          onChange: setRecentLanguages,
        }}
        onSaveStreamMetadata={panel.editStreamMetadata}
        loading={panel.probe.status === 'loading'}
        probeError={
          panel.probe.status === 'failed' ? panel.probe.error.kind : undefined
        }
        onSetUpFfmpeg={() =>
          navigate({ screen: 'settings', section: 'ffmpeg' })
        }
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
    </>
  );
});
