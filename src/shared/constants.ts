/**
 * App-wide constants shared by every process. Deliberately a flat file —
 * split into per-topic files once it grows (see AGENTS.md "Project
 * structure").
 *
 * Note the app TITLE is not here: its single source of truth is
 * electron-builder.yml's `productName`, exposed via `appApi.app.getInfo()`
 * (see AGENTS.md "App identity & build info").
 */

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
