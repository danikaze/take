export enum ShortcutCommand {
  PlayPause = 'playPause',
  GoToBeginning = 'goToBeginning',
  GoToEnd = 'goToEnd',
  JumpBack = 'jumpBack',
  JumpForward = 'jumpForward',
  PreviousFrame = 'previousFrame',
  NextFrame = 'nextFrame',
  IncreaseVolume = 'increaseVolume',
  DecreaseVolume = 'decreaseVolume',
  ToggleMute = 'toggleMute',
  JumpBackLong = 'jumpBackLong',
  JumpForwardLong = 'jumpForwardLong',
  PreviousCue = 'previousCue',
  NextCue = 'nextCue',
  OpenMedia = 'openMedia',
  CloseMedia = 'closeMedia',
  AddCueAtPlayhead = 'addCueAtPlayhead',
  Undo = 'undo',
  Redo = 'redo',
  CopySelectedCues = 'copySelectedCues',
  PasteCuesAtPlayhead = 'pasteCuesAtPlayhead',
  DistributeSelectedCues = 'distributeSelectedCues',
  DeleteSelectedCues = 'deleteSelectedCues',
  FocusCueSearch = 'focusCueSearch',
  FindAndReplaceCues = 'findAndReplaceCues',
  ZoomTimelineIn = 'zoomTimelineIn',
  ZoomTimelineOut = 'zoomTimelineOut',
  ShowWorkspace = 'showWorkspace',
  ShowJobs = 'showJobs',
  ShowSettings = 'showSettings',
  ShowLogs = 'showLogs',
  ShowAbout = 'showAbout',
  TogglePreview = 'togglePreview',
  ToggleStreams = 'toggleStreams',
  ToggleSubtitles = 'toggleSubtitles',
  ToggleTimeline = 'toggleTimeline',
  CenterTimeline = 'centerTimeline',
  ToggleCueSnap = 'toggleCueSnap',
  ToggleLinkedCueEdges = 'toggleLinkedCueEdges',
  SelectPreviousCues = 'selectPreviousCues',
  DeselectPreviousCues = 'deselectPreviousCues',
  SelectLaterCues = 'selectLaterCues',
  DeselectLaterCues = 'deselectLaterCues',
  NextAudio = 'nextAudio',
  PreviousAudio = 'previousAudio',
  NextSubtitle = 'nextSubtitle',
  PreviousSubtitle = 'previousSubtitle',
  RunAllJobs = 'runAllJobs',
}

export enum ShortcutModifier {
  None = 0,
  CommandOrCtrl = 1 << 0,
  Alt = 1 << 1,
  Shift = 1 << 2,
  Meta = 1 << 3,
}

export type ShortcutKey = {
  /** Label captured from the keyboard layout or the key event. */
  key: string;
  modifiers: ShortcutModifier;
  /** Physical key identifier for Shift-modified printable keys. */
  code?: string;
};

export const SHORTCUT_GROUPS = [
  'Global operations',
  'Screen selection',
  'Workspace panels',
  'Playback',
  'Track selection',
  'Timeline',
  'Subtitle editing',
] as const;

type ShortcutDefinition = {
  group: (typeof SHORTCUT_GROUPS)[number];
  name: string;
  defaultKey: ShortcutKey;
  allowRepeat?: boolean;
};

export type ShortcutOverrides = Partial<
  Record<ShortcutCommand, ShortcutKey | null>
>;

export const SHORTCUT_DEFINITIONS: Record<ShortcutCommand, ShortcutDefinition> =
  {
    [ShortcutCommand.OpenMedia]: {
      group: 'Global operations',
      name: 'Open media',
      defaultKey: { key: 'O', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.CloseMedia]: {
      group: 'Global operations',
      name: 'Close media',
      defaultKey: { key: 'W', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.RunAllJobs]: {
      group: 'Global operations',
      name: 'Run all jobs',
      defaultKey: { key: 'Enter', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.ShowWorkspace]: {
      group: 'Screen selection',
      name: 'Select Workspace screen',
      defaultKey: { key: '1', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ShowJobs]: {
      group: 'Screen selection',
      name: 'Select Jobs screen',
      defaultKey: { key: '2', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ShowSettings]: {
      group: 'Screen selection',
      name: 'Select Settings screen',
      defaultKey: { key: '3', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ShowLogs]: {
      group: 'Screen selection',
      name: 'Select Logs screen',
      defaultKey: { key: '9', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ShowAbout]: {
      group: 'Screen selection',
      name: 'Select About screen',
      defaultKey: { key: '0', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.TogglePreview]: {
      group: 'Workspace panels',
      name: 'Toggle Preview panel',
      defaultKey: { key: 'Q', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ToggleStreams]: {
      group: 'Workspace panels',
      name: 'Toggle Streams panel',
      defaultKey: { key: 'W', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ToggleSubtitles]: {
      group: 'Workspace panels',
      name: 'Toggle Subtitles panel',
      defaultKey: { key: 'E', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ToggleTimeline]: {
      group: 'Workspace panels',
      name: 'Toggle Timeline panel',
      defaultKey: { key: 'R', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.PlayPause]: {
      group: 'Playback',
      name: 'Play/pause',
      defaultKey: { key: 'Space', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.GoToBeginning]: {
      group: 'Playback',
      name: 'Go to beginning',
      defaultKey: { key: 'Home', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.GoToEnd]: {
      group: 'Playback',
      name: 'Go to end',
      defaultKey: { key: 'End', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.JumpBack]: {
      group: 'Playback',
      name: 'Jump back',
      defaultKey: { key: 'ArrowLeft', modifiers: ShortcutModifier.None },
      allowRepeat: true,
    },
    [ShortcutCommand.JumpForward]: {
      group: 'Playback',
      name: 'Jump forward',
      defaultKey: { key: 'ArrowRight', modifiers: ShortcutModifier.None },
      allowRepeat: true,
    },
    [ShortcutCommand.JumpBackLong]: {
      group: 'Playback',
      name: 'Long jump back',
      defaultKey: {
        key: 'ArrowLeft',
        modifiers: ShortcutModifier.CommandOrCtrl,
      },
      allowRepeat: true,
    },
    [ShortcutCommand.JumpForwardLong]: {
      group: 'Playback',
      name: 'Long jump forward',
      defaultKey: {
        key: 'ArrowRight',
        modifiers: ShortcutModifier.CommandOrCtrl,
      },
      allowRepeat: true,
    },
    [ShortcutCommand.PreviousFrame]: {
      group: 'Playback',
      name: 'Previous frame',
      defaultKey: { key: 'ArrowLeft', modifiers: ShortcutModifier.Alt },
      allowRepeat: true,
    },
    [ShortcutCommand.NextFrame]: {
      group: 'Playback',
      name: 'Next frame',
      defaultKey: { key: 'ArrowRight', modifiers: ShortcutModifier.Alt },
      allowRepeat: true,
    },
    [ShortcutCommand.IncreaseVolume]: {
      group: 'Playback',
      name: 'Increase volume 5%',
      defaultKey: { key: 'ArrowUp', modifiers: ShortcutModifier.None },
      allowRepeat: true,
    },
    [ShortcutCommand.DecreaseVolume]: {
      group: 'Playback',
      name: 'Decrease volume 5%',
      defaultKey: { key: 'ArrowDown', modifiers: ShortcutModifier.None },
      allowRepeat: true,
    },
    [ShortcutCommand.ToggleMute]: {
      group: 'Playback',
      name: 'Toggle mute',
      defaultKey: { key: 'M', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.NextAudio]: {
      group: 'Track selection',
      name: 'Next audio track',
      defaultKey: { key: 'A', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.PreviousAudio]: {
      group: 'Track selection',
      name: 'Previous audio track',
      defaultKey: { key: 'A', modifiers: ShortcutModifier.Shift },
    },
    [ShortcutCommand.NextSubtitle]: {
      group: 'Track selection',
      name: 'Next subtitle track',
      defaultKey: { key: 'S', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.PreviousSubtitle]: {
      group: 'Track selection',
      name: 'Previous subtitle track',
      defaultKey: { key: 'S', modifiers: ShortcutModifier.Shift },
    },
    [ShortcutCommand.ZoomTimelineOut]: {
      group: 'Timeline',
      name: 'Zoom Timeline out',
      defaultKey: { key: '-', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ZoomTimelineIn]: {
      group: 'Timeline',
      name: 'Zoom Timeline in',
      defaultKey: { key: '=', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.AddCueAtPlayhead]: {
      group: 'Subtitle editing',
      name: 'Add cue at playhead',
      defaultKey: { key: 'N', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.Undo]: {
      group: 'Global operations',
      name: 'Undo',
      defaultKey: { key: 'Z', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.Redo]: {
      group: 'Global operations',
      name: 'Redo',
      defaultKey: {
        key: 'Z',
        modifiers: ShortcutModifier.CommandOrCtrl | ShortcutModifier.Shift,
      },
    },
    [ShortcutCommand.CopySelectedCues]: {
      group: 'Subtitle editing',
      name: 'Copy selected cues',
      defaultKey: { key: 'C', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.PasteCuesAtPlayhead]: {
      group: 'Subtitle editing',
      name: 'Paste cues at playhead',
      defaultKey: { key: 'V', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.DistributeSelectedCues]: {
      group: 'Subtitle editing',
      name: 'Distribute selected cues',
      defaultKey: { key: 'D', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.DeleteSelectedCues]: {
      group: 'Subtitle editing',
      name: 'Delete selected cues',
      defaultKey: { key: 'Delete', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.FocusCueSearch]: {
      group: 'Subtitle editing',
      name: 'Focus cue search',
      defaultKey: {
        key: 'F',
        modifiers: ShortcutModifier.CommandOrCtrl | ShortcutModifier.Shift,
      },
    },
    [ShortcutCommand.FindAndReplaceCues]: {
      group: 'Subtitle editing',
      name: 'Find and replace',
      defaultKey: { key: 'F', modifiers: ShortcutModifier.CommandOrCtrl },
    },
    [ShortcutCommand.CenterTimeline]: {
      group: 'Timeline',
      name: 'Center Timeline on playhead',
      defaultKey: { key: 'C', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.PreviousCue]: {
      group: 'Timeline',
      name: 'Previous subtitle cue',
      defaultKey: { key: 'ArrowLeft', modifiers: ShortcutModifier.Shift },
      allowRepeat: true,
    },
    [ShortcutCommand.NextCue]: {
      group: 'Timeline',
      name: 'Next subtitle cue',
      defaultKey: { key: 'ArrowRight', modifiers: ShortcutModifier.Shift },
      allowRepeat: true,
    },
    [ShortcutCommand.ToggleCueSnap]: {
      group: 'Timeline',
      name: 'Toggle Snap cues',
      defaultKey: { key: 'G', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.ToggleLinkedCueEdges]: {
      group: 'Timeline',
      name: 'Toggle Link cue edges',
      defaultKey: { key: 'L', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.SelectPreviousCues]: {
      group: 'Timeline',
      name: 'Select previous cues',
      defaultKey: { key: '[', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.DeselectPreviousCues]: {
      group: 'Timeline',
      name: 'Deselect previous cues',
      defaultKey: {
        key: '[',
        modifiers: ShortcutModifier.Shift,
        code: 'BracketLeft',
      },
    },
    [ShortcutCommand.SelectLaterCues]: {
      group: 'Timeline',
      name: 'Select later cues',
      defaultKey: { key: ']', modifiers: ShortcutModifier.None },
    },
    [ShortcutCommand.DeselectLaterCues]: {
      group: 'Timeline',
      name: 'Deselect later cues',
      defaultKey: {
        key: ']',
        modifiers: ShortcutModifier.Shift,
        code: 'BracketRight',
      },
    },
  };

export const SHORTCUT_COMMANDS = Object.values(ShortcutCommand);

export const MODIFIER_KEYS = new Set([
  'Control',
  'Alt',
  'Shift',
  'Meta',
  'AltGraph',
  'OS',
  'Super',
  'Hyper',
]);

const ALL_MODIFIERS =
  ShortcutModifier.CommandOrCtrl |
  ShortcutModifier.Alt |
  ShortcutModifier.Shift |
  ShortcutModifier.Meta;

/** Older macOS captures stored Command in the Meta bit. */
function normalizeSavedShortcut(
  binding: ShortcutKey,
  isMac: boolean
): ShortcutKey {
  if (!isMac || !(binding.modifiers & ShortcutModifier.Meta)) return binding;
  return {
    ...binding,
    modifiers:
      (binding.modifiers & ~ShortcutModifier.Meta) |
      ShortcutModifier.CommandOrCtrl,
  };
}

function sameShortcut(first: ShortcutKey, second: ShortcutKey): boolean {
  return (
    first.modifiers === second.modifiers &&
    (first.code && second.code
      ? first.code === second.code
      : first.key === second.key)
  );
}

/** An existing custom assignment takes precedence over a conflicting new default. */
export function effectiveShortcut(
  overrides: ShortcutOverrides,
  command: ShortcutCommand,
  isMac: boolean
): ShortcutKey | null {
  const override = overrides[command];
  if (override !== undefined)
    return override && normalizeSavedShortcut(override, isMac);
  const binding = SHORTCUT_DEFINITIONS[command].defaultKey;
  return Object.values(overrides).some(
    (other) =>
      other && sameShortcut(normalizeSavedShortcut(other, isMac), binding)
  )
    ? null
    : binding;
}

/** Identifies the effective binding that owns this combination. */
export function shortcutOwner(
  overrides: ShortcutOverrides,
  binding: ShortcutKey,
  isMac: boolean,
  except?: ShortcutCommand
): ShortcutCommand | undefined {
  return SHORTCUT_COMMANDS.find((command) => {
    if (command === except) return false;
    const effective = effectiveShortcut(overrides, command, isMac);
    return effective !== null && sameShortcut(effective, binding);
  });
}

/** Checks whether a normalized combination can be assigned or dispatched. */
export function isAssignableShortcut({ key, modifiers }: ShortcutKey): boolean {
  return (
    key.length > 0 &&
    key.length <= 64 &&
    key.trim() === key &&
    !MODIFIER_KEYS.has(key) &&
    !['Unidentified', 'Dead', 'Process'].includes(key) &&
    !(key === 'Tab' && modifiers & ShortcutModifier.Alt) &&
    !(key === 'Escape' && modifiers === ShortcutModifier.None)
  );
}

/** Checks a printable key's physical identifier from a DOM keyboard event. */
export function isPhysicalShortcutCode(code: string): boolean {
  return /^[A-Z][A-Za-z0-9]{1,31}$/.test(code);
}

function isShortcutKey(value: unknown): value is ShortcutKey {
  if (
    !value ||
    typeof value !== 'object' ||
    !('key' in value) ||
    !('modifiers' in value)
  )
    return false;
  const { key, modifiers } = value;
  return (
    typeof key === 'string' &&
    (Array.from(key).length !== 1 || key === key.toUpperCase()) &&
    typeof modifiers === 'number' &&
    Number.isInteger(modifiers) &&
    modifiers >= 0 &&
    modifiers <= ALL_MODIFIERS &&
    isAssignableShortcut({ key, modifiers }) &&
    (!('code' in value) ||
      (typeof value.code === 'string' &&
        isPhysicalShortcutCode(value.code) &&
        (modifiers & ShortcutModifier.Shift) !== 0))
  );
}

/** Validates persisted overrides and rejects duplicate explicit assignments. */
export function isShortcutOverrides(
  value: unknown
): value is ShortcutOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (
    !Object.entries(value).every(
      ([command, binding]) =>
        Object.hasOwn(SHORTCUT_DEFINITIONS, command) &&
        (binding === null || isShortcutKey(binding))
    )
  )
    return false;
  const overrides = value as ShortcutOverrides;
  return SHORTCUT_COMMANDS.every((command) => {
    const binding = overrides[command];
    return (
      !binding ||
      SHORTCUT_COMMANDS.every((other) => {
        const otherBinding = overrides[other];
        return (
          other === command ||
          !otherBinding ||
          !sameShortcut(binding, otherBinding)
        );
      })
    );
  });
}
