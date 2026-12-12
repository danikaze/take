import { useEffect } from 'react';
import type { FC } from 'react';

import { useAppConstants } from '@renderer/shared/app-constants';
import {
  ignoreShortcutEvent,
  shortcutFromEvent,
  trackShortcutKeyboardLayout,
} from '@renderer/shared/shortcuts';
import { runAllJobs, useHasPlannedRuns } from '@renderer/state/jobs';
import { useNavigation } from '@renderer/state/navigation';
import { readSetting, writeSetting } from '@renderer/state/settings';
import {
  centerTimeline,
  focusSubtitleSearch,
  isShortcutCaptureActive,
  navigateTimelineCue,
  openSubtitleFindReplace,
  zoomTimelineIn,
  zoomTimelineOut,
} from '@renderer/state/shortcuts';
import {
  addCueAtPlayhead,
  copySelectedCues,
  distributeSubtitleCues,
  pasteCuesAtPlayhead,
  redoWorkspaceEdit,
  removeSelectedCues,
  selectCuesRelativeToAnchor,
  undoWorkspaceEdit,
} from '@renderer/state/subtitle-editing';
import {
  adjustVolume,
  closeFile,
  cycleAudio,
  cycleSubtitle,
  jumpBack,
  jumpForward,
  nextFrame,
  pickAndOpenMedia,
  previousFrame,
  seek,
  seekBy,
  seekToEnd,
  toggleMute,
  togglePlay,
  toggleWorkspacePanel,
} from '@renderer/state/workspace';
import {
  SHORTCUT_DEFINITIONS,
  ShortcutCommand,
  isAssignableShortcut,
  shortcutOwner,
} from '@shared/api/shortcuts';

const SCREEN_SHORTCUTS = {
  [ShortcutCommand.ShowWorkspace]: 'workspace',
  [ShortcutCommand.ShowJobs]: 'jobs',
  [ShortcutCommand.ShowSettings]: 'settings',
  [ShortcutCommand.ShowLogs]: 'logs',
  [ShortcutCommand.ShowAbout]: 'about',
} as const;
type ScreenShortcut = keyof typeof SCREEN_SHORTCUTS;

function isScreenShortcut(command: ShortcutCommand): command is ScreenShortcut {
  return Object.hasOwn(SCREEN_SHORTCUTS, command);
}

const WORKSPACE_ACTIONS: Record<
  Exclude<
    ShortcutCommand,
    | ScreenShortcut
    | ShortcutCommand.RunAllJobs
    | ShortcutCommand.CloseMedia
    | ShortcutCommand.OpenMedia
    | ShortcutCommand.Undo
    | ShortcutCommand.Redo
  >,
  () => void
> = {
  [ShortcutCommand.TogglePreview]: () => toggleWorkspacePanel('preview'),
  [ShortcutCommand.ToggleStreams]: () => toggleWorkspacePanel('streams'),
  [ShortcutCommand.ToggleSubtitles]: () => toggleWorkspacePanel('subs'),
  [ShortcutCommand.ToggleTimeline]: () => toggleWorkspacePanel('timeline'),
  [ShortcutCommand.CenterTimeline]: centerTimeline,
  [ShortcutCommand.ToggleCueSnap]: () =>
    writeSetting('snapTimelineCues', !readSetting('snapTimelineCues')),
  [ShortcutCommand.ToggleLinkedCueEdges]: () =>
    writeSetting('linkTimelineCueEdges', !readSetting('linkTimelineCueEdges')),
  [ShortcutCommand.ZoomTimelineIn]: zoomTimelineIn,
  [ShortcutCommand.ZoomTimelineOut]: zoomTimelineOut,
  [ShortcutCommand.AddCueAtPlayhead]: addCueAtPlayhead,
  [ShortcutCommand.CopySelectedCues]: copySelectedCues,
  [ShortcutCommand.PasteCuesAtPlayhead]: pasteCuesAtPlayhead,
  [ShortcutCommand.DistributeSelectedCues]: () => distributeSubtitleCues(),
  [ShortcutCommand.DeleteSelectedCues]: removeSelectedCues,
  [ShortcutCommand.FocusCueSearch]: focusSubtitleSearch,
  [ShortcutCommand.FindAndReplaceCues]: openSubtitleFindReplace,
  [ShortcutCommand.SelectPreviousCues]: () =>
    selectCuesRelativeToAnchor(-1, true),
  [ShortcutCommand.DeselectPreviousCues]: () =>
    selectCuesRelativeToAnchor(-1, false),
  [ShortcutCommand.SelectLaterCues]: () => selectCuesRelativeToAnchor(1, true),
  [ShortcutCommand.DeselectLaterCues]: () =>
    selectCuesRelativeToAnchor(1, false),
  [ShortcutCommand.NextAudio]: () => cycleAudio(1),
  [ShortcutCommand.PreviousAudio]: () => cycleAudio(-1),
  [ShortcutCommand.NextSubtitle]: () => cycleSubtitle(1),
  [ShortcutCommand.PreviousSubtitle]: () => cycleSubtitle(-1),
  [ShortcutCommand.PlayPause]: togglePlay,
  [ShortcutCommand.GoToBeginning]: () => seek(0),
  [ShortcutCommand.GoToEnd]: seekToEnd,
  [ShortcutCommand.JumpBack]: jumpBack,
  [ShortcutCommand.JumpForward]: jumpForward,
  [ShortcutCommand.JumpBackLong]: () =>
    seekBy(-readSetting('longJumpSpan') * 1000),
  [ShortcutCommand.JumpForwardLong]: () =>
    seekBy(readSetting('longJumpSpan') * 1000),
  [ShortcutCommand.PreviousCue]: () => navigateTimelineCue(-1),
  [ShortcutCommand.NextCue]: () => navigateTimelineCue(1),
  [ShortcutCommand.PreviousFrame]: previousFrame,
  [ShortcutCommand.NextFrame]: nextFrame,
  [ShortcutCommand.IncreaseVolume]: () => adjustVolume(5),
  [ShortcutCommand.DecreaseVolume]: () => adjustVolume(-5),
  [ShortcutCommand.ToggleMute]: toggleMute,
};

/** Leaves text editing, modal dialogs, and controls' activation keys alone. */
function controlOwnsKey(event: KeyboardEvent): boolean {
  const target = event.target;
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest(
        'input, textarea, select, [role="textbox"], [role="combobox"], [role="slider"], [role="listbox"], [role="menu"], [aria-modal="true"]'
      ) !== null ||
      ((event.key === ' ' || event.key === 'Enter') &&
        !(event.key === ' ' && target.closest('[data-timeline-cue]')) &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        target.closest('button, a[href], [role="button"]') !== null))
  );
}

function allowsWorkspaceShortcut(event: KeyboardEvent): boolean {
  if (!(event.target instanceof HTMLElement)) return false;
  if (!event.target.closest('[data-workspace-shortcuts]')) return false;
  if (event.key === ' ' || event.key === 'Enter' || event.key === 'Escape')
    return false;
  // Keep plain typing, selection, and text-editing keys in the input.
  if (event.target.closest('input, textarea, [role="textbox"]')) {
    return event.altKey || (event.shiftKey && event.key.startsWith('Arrow'));
  }
  return true;
}

/** Dispatches global shortcuts and limits Workspace actions to loaded media on that screen. */
export const ShortcutManager: FC<{
  hasMedia: boolean;
  canOpenMedia: boolean;
}> = ({ hasMedia, canOpenMedia }) => {
  const { isMac, isWindows } = useAppConstants();
  const { activeScreen, navigate } = useNavigation();
  const workspaceActive = activeScreen.screen === 'workspace';
  const hasPlannedRuns = useHasPlannedRuns();

  useEffect(trackShortcutKeyboardLayout, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        isShortcutCaptureActive() ||
        ignoreShortcutEvent(event, isWindows, isMac)
      )
        return;

      const binding = shortcutFromEvent(event, isMac);
      if (!isAssignableShortcut(binding)) return;
      const shortcuts = readSetting('shortcuts');
      // Keep older character-based bindings working alongside physical bindings.
      const command =
        shortcutOwner(shortcuts, binding, isMac) ??
        (binding.code
          ? shortcutOwner(
              shortcuts,
              shortcutFromEvent(event, isMac, false),
              isMac
            )
          : undefined) ??
        (binding.code && /^Digit[0-9]$/.test(binding.code)
          ? shortcutOwner(
              shortcuts,
              {
                ...binding,
                key: binding.code.slice(-1),
              },
              isMac
            )
          : undefined);
      if (command === undefined) return;
      const cueHistoryCommand =
        command === ShortcutCommand.Undo || command === ShortcutCommand.Redo;
      const cueCommandRequiringUnfocusedEditor =
        command === ShortcutCommand.CopySelectedCues ||
        command === ShortcutCommand.PasteCuesAtPlayhead ||
        cueHistoryCommand;
      const historyFromCueEditor =
        cueHistoryCommand &&
        (isMac ? event.metaKey : event.ctrlKey) &&
        event.target instanceof HTMLTextAreaElement &&
        event.target.closest('[data-cue-text-editor]') !== null &&
        event.target.closest('[role="menu"], [aria-modal="true"]') === null;
      const openFindFromEditor =
        command === ShortcutCommand.FindAndReplaceCues &&
        (isMac ? event.metaKey : event.ctrlKey) &&
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, [role="textbox"]') !== null &&
        event.target.closest('[role="menu"], [aria-modal="true"]') === null;
      if (
        controlOwnsKey(event) &&
        !openFindFromEditor &&
        !historyFromCueEditor &&
        !(
          !cueCommandRequiringUnfocusedEditor &&
          Object.hasOwn(WORKSPACE_ACTIONS, command) &&
          allowsWorkspaceShortcut(event)
        )
      )
        return;

      let action: () => void;
      if (isScreenShortcut(command)) {
        const screen = SCREEN_SHORTCUTS[command];
        action = () => navigate({ screen });
      } else if (command === ShortcutCommand.RunAllJobs) {
        if (!hasPlannedRuns) return;
        action = runAllJobs;
      } else if (command === ShortcutCommand.OpenMedia) {
        if (!canOpenMedia) return;
        action = () => void pickAndOpenMedia();
      } else if (command === ShortcutCommand.CloseMedia) {
        if (!hasMedia) return;
        action = closeFile;
      } else if (
        command === ShortcutCommand.Undo ||
        command === ShortcutCommand.Redo
      ) {
        if (activeScreen.screen !== 'jobs' && (!workspaceActive || !hasMedia))
          return;
        action =
          command === ShortcutCommand.Undo
            ? undoWorkspaceEdit
            : redoWorkspaceEdit;
      } else {
        if (!workspaceActive || !hasMedia) return;
        action = WORKSPACE_ACTIONS[command];
      }

      event.preventDefault();
      if (!event.repeat || SHORTCUT_DEFINITIONS[command].allowRepeat) action();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canOpenMedia,
    activeScreen.screen,
    hasMedia,
    hasPlannedRuns,
    isMac,
    isWindows,
    navigate,
    workspaceActive,
  ]);

  return null;
};
