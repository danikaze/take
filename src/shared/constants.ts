/**
 * App-wide constants shared by every process. Deliberately a flat file —
 * split into per-topic files once it grows (see AGENTS.md "Project
 * structure").
 *
 * Note the app TITLE is not here: its single source of truth is
 * electron-builder.yml's `productName`, exposed via `appApi.app.getInfo()`
 * (see AGENTS.md "App identity & build info").
 */

/**
 * Whether the current system is macOS, detectable from any process: the
 * main process (and unit tests) report through node's `process.platform`
 * (checked first — node ≥ 21 also has a `navigator`, whose user agent says
 * nothing about the OS), the sandboxed renderer (no `process` global)
 * through the user agent. Typed via a `globalThis` narrowing because this
 * file compiles in both tsconfig projects and neither declares the other
 * environment's globals.
 */
function isMacPlatform(): boolean {
  const runtime = globalThis as {
    process?: { platform: string };
    navigator?: { userAgent: string };
  };
  return runtime.process
    ? runtime.process.platform === 'darwin'
    : (runtime.navigator?.userAgent.includes('Mac') ?? false);
}

/**
 * Display label of the primary command modifier key: the `⌘` symbol on
 * macOS, `Ctrl` everywhere else. Resolved once at module load — the OS
 * cannot change under a running app. ALL UI copy that shows the modifier
 * (tooltips, shortcut hints) must interpolate this constant instead of
 * hardcoding one platform's key or listing both (see CODING_STANDARDS.md
 * "UI copy").
 */
export const CMD_OR_CONTROL_KEY_SYMBOL = isMacPlatform() ? '⌘' : 'Ctrl';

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
 * measured width of the panel header's title + action buttons — which must
 * never clip or hide (everything below a header may shrink or truncate
 * instead) — rounded up a few px for cross-platform font variance. The
 * workspace grid uses them as its column minimums, and
 * {@link WINDOW_MIN_WIDTH} derives from them. RE-MEASURE when a panel
 * header gains or loses controls (title width + actions width + the
 * header's gap, padding, and borders).
 */
export const PANEL_MIN_WIDTHS = {
  /** Preview: title + the audio/subtitle track selects. */
  preview: 368,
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
