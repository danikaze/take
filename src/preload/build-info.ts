/**
 * Build-time constants baked into the preload bundle by the `define` entries
 * in electron.vite.config.ts — values that cannot be resolved at runtime: git
 * is not available in a packaged app, and no renderer-reachable API exposes
 * package.json's `version`/`description`/`author` or electron-builder's
 * `productName`.
 *
 * This module is the ONLY place the raw `__…__` globals are referenced (the
 * `declare const` lines below are module-scoped). They only exist after
 * define replacement (electron-vite dev/build) — a unit test importing this
 * module under plain Node would need the same `define` entries mirrored in
 * vitest.config.ts.
 */

declare const __APP_PRODUCT_NAME__: string;
declare const __APP_VERSION__: string;
declare const __APP_DESCRIPTION__: string;
declare const __APP_AUTHOR__: string;
declare const __GIT_COMMIT_HASH__: string | undefined;
declare const __GIT_COMMIT_DATE__: string | undefined;

/** The build-time constants — see the module doc above. */
export type BuildInfo = {
  /** The app title (electron-builder.yml `productName` — the single source of truth). */
  productName: string;
  /** The app version (package.json `version`). */
  appVersion: string;
  /** The product tagline (package.json `description`). */
  description: string;
  /** The app author (package.json `author`). */
  author: string;
  /** Short hash of the last git commit, or `undefined` when git was unavailable. */
  commitHash: string | undefined;
  /** ISO 8601 timestamp of the last git commit, or `undefined` when git was unavailable. */
  commitDate: string | undefined;
};

/** The values injected at build time (see the module doc above). */
export const BUILD_INFO: BuildInfo = {
  productName: __APP_PRODUCT_NAME__,
  appVersion: __APP_VERSION__,
  description: __APP_DESCRIPTION__,
  author: __APP_AUTHOR__,
  commitHash: __GIT_COMMIT_HASH__,
  commitDate: __GIT_COMMIT_DATE__,
};
