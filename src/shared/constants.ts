/**
 * App-wide constants shared by every process. Deliberately a flat file —
 * split into per-topic files once it grows (see AGENTS.md "Project
 * structure").
 *
 * Note the app TITLE is not here: its single source of truth is
 * electron-builder.yml's `productName`, baked into the preload bundle and
 * exposed via `window.appConstants` (see AGENTS.md "App identity & build
 * info"). Platform-derived UI constants (the ⌘/Ctrl key label, …) also live
 * there — `useAppConstants()` in `src/renderer/shared/app-constants`.
 */
import type { LayoutPreset } from '@shared/api';
import type { LogLevel } from '@shared/logs';

/** One entry of {@link ABOUT_LINKS}. */
export type AboutLink = {
  /** The link's visible text. */
  text: string;
  /**
   * Destination URL — `undefined` while the destination doesn't exist yet
   * (no public repo/site); the UI renders such links disabled.
   */
  url: string | undefined;
};

/**
 * The links shown on the About screen. Rendered as `target="_blank"` anchors
 * so the main process' window-open handler deflects them to
 * `shell.openExternal` — links open in the system browser, never in the app
 * window.
 */
export const ABOUT_LINKS: readonly AboutLink[] = [
  { text: 'Website', url: undefined },
  { text: 'GitHub', url: undefined },
  { text: 'Report an issue', url: undefined },
  { text: 'Release notes', url: undefined },
  { text: 'License (MIT)', url: undefined },
  { text: 'Third-party licenses', url: undefined },
];

/**
 * Content-driven minimum widths (px) of the Workspace panels: each is the
 * measured width required by its header controls or Preview transport. The
 * panel header's title and action buttons must
 * never clip or hide (everything below a header may shrink or truncate
 * instead) — rounded up a few px for cross-platform font variance. The
 * workspace grid uses them as its column minimums, and
 * {@link WINDOW_MIN_WIDTH} derives from them. RE-MEASURE when a panel
 * header gains or loses controls (title width + actions width + the
 * header's gap, padding, and borders).
 */
export const PANEL_MIN_WIDTHS = {
  /** Preview: header controls and the two-line transport. */
  preview: 437,
  /** Streams: title + the filter chips + "+ Add". */
  streams: 328,
  /** Subtitles: title + search + offset − / + + Export + Save. */
  subtitles: 456,
} as const;

/** Width (px) of the nav rail — mirrors `app-nav-bar`'s `w-19`. */
export const NAV_RAIL_WIDTH = 76;

/** Padding/gap (px) of the workspace grid — mirrors its `p-2` / `gap-2`. */
const WORKSPACE_GRID_GAP = 8;

/**
 * Minimum width of the app window (`BrowserWindow.minWidth`): the nav rail
 * plus the narrowest usable Workspace arrangement — the video + streams
 * layout preset with both panels at their {@link PANEL_MIN_WIDTHS} — plus
 * the grid's outer padding and column gap. Wider presets (`all`) may exceed
 * a window this narrow; the workspace grid then scrolls horizontally rather
 * than hiding anything.
 */
export const WINDOW_MIN_WIDTH =
  NAV_RAIL_WIDTH +
  WORKSPACE_GRID_GAP * 3 +
  PANEL_MIN_WIDTHS.preview +
  PANEL_MIN_WIDTHS.streams;

/**
 * Minimum height of the app window (`BrowserWindow.minHeight`): unlike the
 * width there is no single content-driven driver (every panel scrolls
 * vertically), so it keeps a sane windowed proportion instead — 3/4 of
 * {@link WINDOW_MIN_WIDTH}.
 */
export const WINDOW_MIN_HEIGHT = Math.round((WINDOW_MIN_WIDTH * 3) / 4);

/**
 * Display labels of the Workspace's layout presets (`LayoutPreset`,
 * `@shared/api`). The workspace toolbar's buttons and the Settings screen's
 * "Default layout" options render the same text from here, so a preset is
 * recognizable in both places.
 */
export const LAYOUT_PRESET_LABELS: Record<LayoutPreset, string> = {
  all: 'All',
  subs: 'Video + Subs',
  streams: 'Video + Streams',
};

/**
 * Display labels of the log levels (`LogLevel`, `@shared/logs`) — the Logs
 * screen's level filter names each level by these.
 */
export const LOG_LEVEL_LABELS: Record<LogLevel, string> = {
  error: 'Errors',
  warn: 'Warnings',
  info: 'Info',
  debug: 'Debug',
};

/**
 * The ONE folder Take keeps in the OS temp folder: everything temporary goes
 * in a subfolder of it, never loose next to other programs' files — the
 * app's own (`audio-proxies/`, the Preview's audio proxies) and the test
 * suites' (`unit/`, `e2e/`). Not just `take`: the OS temp folder is shared
 * by every program, and "take" is too generic a word to be recognizably
 * ours there. A fixed token like the `take:` IPC prefix and the
 * `take-media://` scheme, deliberately NOT derived from `productName`: a
 * rename must not scatter the folders.
 */
export const TEMP_FOLDER_NAME = 'take-media-tool';
