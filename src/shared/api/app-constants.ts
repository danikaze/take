/**
 * Contract of `window.appConstants` — the static app constants the preload
 * exposes next to the IPC bridge (`window.appApi`). NOT an IPC namespace: no
 * allowlist entry, no channel, no main-process round trip. The preload
 * composes the object synchronously at startup from values it knows
 * natively — the build-time defines baked into its bundle
 * (`src/preload/build-info.ts`) and its sandbox-polyfilled `process` — so
 * everything here is infallible and immutable for the app's lifetime.
 *
 * The boundary rule: anything the main process must DO WORK to produce —
 * even once (probe a binary, check for updates) — is NOT a constant and
 * belongs in `AppInfo` (`appApi.app.getInfo()`) instead.
 *
 * Renderer code never reads the global directly: it consumes the constants
 * through `useAppConstants()` (`src/renderer/shared/app-constants`), whose
 * provider also covers the preload-less environments (Storybook, component
 * tests) with deterministic fallback values.
 */
export type AppConstants = {
  /** The OS platform (`darwin`, `win32`, `linux`, …) — `process.platform`. */
  platform: string;
  /** The Electron runtime version — `process.versions.electron`. */
  electronVersion: string;
  /** The bundled Chromium version — `process.versions.chrome`. */
  chromeVersion: string;
  /** The embedded Node.js version — `process.versions.node`. */
  nodeVersion: string;
  /** The app title (electron-builder.yml `productName` — the single source of truth). */
  productName: string;
  /** The app version (package.json `version`). */
  appVersion: string;
  /** The product tagline (package.json `description`). */
  description: string;
  /** The app author (package.json `author`). */
  author: string;
  /** Short hash of the last git commit at build time, or `undefined` when git was unavailable. */
  commitHash: string | undefined;
  /** ISO 8601 timestamp of the last git commit at build time, or `undefined` when git was unavailable. */
  commitDate: string | undefined;
};
