import { memo } from 'react';
import type { FC } from 'react';

import { PanelSubtitle } from '@renderer/components/shared/panel-subtitle';
import { useSetting } from '@renderer/state/settings';
import {
  centerTimeline,
  registerSubtitleFindReplace,
  registerSubtitleSearch,
} from '@renderer/state/shortcuts';
import { useSubtitleEditing } from '@renderer/state/subtitle-editing';
import { useUnsupportedSubtitleKind } from '@renderer/state/workspace';

/**
 * The Subtitles panel, wired: `PanelSubtitle` fed by the subtitle-editing
 * state (edited stream + cues, the cue read's state — loading/failed —,
 * search, selection) and the "warn on overlapping cues" setting. Cue edits — text and per-cue times, from the
 * panel's details strip — land in the edit overlay through `changeCue`.
 *
 * @returns The wired Subtitles panel.
 */
export const WorkspaceSubtitles: FC = memo(function WorkspaceSubtitles() {
  const editing = useSubtitleEditing();
  const [overlapWarning] = useSetting('warnOverlappingCues');
  const unsupportedKind = useUnsupportedSubtitleKind();

  return (
    <PanelSubtitle
      unsupportedKind={unsupportedKind}
      stream={editing.stream}
      encoding={editing.encoding}
      secondaryTrack={editing.secondaryTrack}
      cues={editing.cues}
      cueLanguages={editing.cueLanguages}
      duration={editing.duration}
      readOnly={editing.readOnly}
      loading={editing.readState?.status === 'loading'}
      readError={
        editing.readState?.status === 'failed'
          ? editing.readState.error.kind
          : undefined
      }
      selectedIndices={editing.selectedIndices}
      selectedIndex={editing.selectedIndex}
      cueRevealRequest={editing.cueRevealRequest}
      search={editing.search}
      searchRef={registerSubtitleSearch}
      registerFindReplace={registerSubtitleFindReplace}
      overlapWarning={overlapWarning}
      onSearchChange={editing.setSearch}
      onSelectCue={editing.selectCue}
      onRevealCue={editing.revealCue}
      onSelectMatchingCues={(indices) => {
        editing.selectMatchingCues(indices);
        centerTimeline();
      }}
      onCueChange={editing.changeCue}
      onReplaceCueTexts={editing.replaceCueTexts}
      onAddCueAfter={editing.addCueAfter}
      onRemoveCue={editing.removeCue}
      onOffset={editing.offsetCues}
      conversion={editing.conversion}
      onConvertRate={editing.convertSubtitleRate}
      distributeDisabledReason={editing.distributeDisabledReason}
      onDistribute={editing.distributeSubtitleCues}
      canExport={editing.canExport}
      canRevert={editing.canRevert}
      edited={editing.edited}
      onExport={editing.exportCues}
      onRevert={editing.revertCues}
    />
  );
});
