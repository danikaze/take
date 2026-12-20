# App identity & build info

- **Static vs runtime facts — two channels, one rule.** Everything knowable at
  app start and immutable per run is a **static constant**: build identity
  (product name, version, description, author, commit hash/date — baked as
  `define` constants) plus environment facts (`process.platform`, the
  electron/chrome/node versions), composed by the PRELOAD into
  `window.appConstants` (contract: `AppConstants` in
  `src/shared/api/app-constants.ts` — NOT an IPC namespace, no channel).
  Anything only main knows or must DO WORK to produce (`app.isPackaged`;
  later an update check) is **runtime-resolved** and stays on the async
  `appApi.app.getInfo()` (`AppInfo`, today just `isPackaged`), fetched
  lazily and cached ONCE by `state/app-info.ts` — so only facts fixed for
  the app's lifetime belong there; anything that CHANGES while the app runs
  gets its own pushed namespace (the resolved binaries: `ffmpeg.getStatus()`
  - `ffmpeg.statusChanged`, mirrored by `state/ffmpeg.ts`).
- **The app title's single source of truth is `productName` in
  `electron-builder.yml`** (`Take`). Nothing else hardcodes
  it — the placeholder identity in `DEFAULT_APP_CONSTANTS` is deliberately
  fake: at build time `electron.vite.config.ts` bakes it — together with
  package.json's `version` + `description` (the product tagline) + `author`
  and the last git commit's short hash + ISO date — into the PRELOAD bundle as
  `define` constants, consumed only by `src/preload/build-info.ts` and exposed
  as part of `window.appConstants`. Renderer code reads the constants ONLY
  through `useAppConstants()` (`src/renderer/shared/app-constants`): a React
  context whose provider wraps the app once (`main.tsx`) — the one sanctioned
  context, injected constants rather than state — so Storybook's decorator
  (platform toolbar: ⌘ vs Ctrl labels) and component tests can supply their
  own values, with deterministic macOS-flavored placeholders where no provider
  or preload runs. `index.html` ships an empty `<title>`. `app.tsx` builds
  the window title from the name and version in `useAppConstants()` and the
  portable mode flag from the cached `AppInfo` response. The top bar uses
  the product name. Main reports
  the flag set by storage initialization and logs portable startup at info
  level after attaching the log transports. The About screen renders the
  build constants and is a
  purely static screen since its ffmpeg row went (below). The one
  unavoidable duplicate is the e2e spec's literal assertion — update it when
  renaming the app.
- **App icon — ONE master artwork, three cuts.** `src/renderer/assets/app-icon.svg`
  (the full-colour tile: ink rounded square, white slate with two caption
  lines, bamboo-green clapstick with pale node rings) is THE source:
  1. The About screen renders it directly (`<img>` over the Vite asset URL).
  2. `npm run icon:render` (`scripts/render-app-icon.mjs`) bakes it into
     `resources/icon.png` — 1024², the tile on the macOS icon grid (824 px of
     the canvas, transparent margin) so the dock shows it at native size;
     Windows/Linux accept the same PNG. The script runs INSIDE Electron (a
     hidden window rasterizes the SVG through a canvas), so it needs no image
     tooling — but `ELECTRON_RUN_AS_NODE` must be unset. The PNG is COMMITTED
     (packaging never depends on the render step); re-run after every SVG
     change. electron-builder derives the `.icns`/`.ico` from it
     (`mac/win/linux.icon` in `electron-builder.yml`), and the main process
     imports it (`?asset`) for the Linux window icon and the dev-mode
     Windows window icon and macOS dock icon (`npm run dev` runs the bare
     Electron binary, whose embedded icon is Electron's own: Windows gets
     the window `icon` option, macOS `app.dock.setIcon`). Windows only
     builds a window icon from images up to 256² — a larger one is silently
     dropped for the executable's — so `windowIconOption()` scales the PNG
     down to 256² there; packaged Windows builds skip it and keep the
     multi-size `.ico` embedded in `Take.exe`. `resources/` is
     electron-vite's public dir: the `?asset` import resolves to it IN PLACE
     (nothing is copied into `out/`) and electron-builder ships the folder
     inside the app, so the path works built-unpackaged and packaged alike.
  3. The monochrome cut for running text is `ui/icons`' `AppLogoIcon`
     (outlined slate + filled stick, `currentColor`), used by the top bar.
     The UI accent IS the icon's bamboo green (`--color-accent` in
     `main.css`: Material light-green 700 `#689f38` on light, the icon's own
     600 `#7cb342` on dark; `accent-soft` and `wave` tinted to match), so the
     mark and the chrome share one hue. `ok` stays its own emerald green —
     success and selection must stay tellable apart, so eye any new pairing
     of `bg-ok-soft` next to `bg-accent-soft`.
- The defines stay out of the main/renderer builds on purpose (no ambient
  globals in `tsconfig.web.json`, nothing for Storybook to mirror; if the main
  process ever needs them, add the SAME `buildDefines` map to the main section
  of `electron.vite.config.ts` — never a second, divergent one). If preload
  code importing `./build-info` ever gets unit-tested, vitest.config.ts must
  mirror the `define` entries — none needed today.
- Git info is best-effort: built from a checkout without git (source tarball),
  both fields are `undefined` and the About screen hides the commit fragments.
  In dev they're frozen at dev-server start.
- **The About screen shows NO ffmpeg row** (owner decision 2026-09, a
  deviation from the wireframe's `ffmpeg (bundled) 7.0.1` line, which
  predates the runtime-resolution design): the build block lists the
  runtimes THIS build ships (Electron, Chromium, Node), and the resolved
  `ffmpeg`/`ffprobe` are not that — resolved at runtime, per machine,
  changeable under the app by a brew upgrade, the managed download or a
  hand-picked path. Their version, path and source live in Settings →
  FFmpeg (resolved and pushed live), the one place a bug
  report's "Copy info" will read them from too. `AppInfo` therefore carries
  no `ffmpegVersion` and holds `isPackaged` only.
- About web links live in `ABOUT_LINKS` (`src/shared/constants.ts`) and use `target="_blank"`
  anchors: the main process' `setWindowOpenHandler` deflects them to
  `shell.openExternal` — links open in the system browser, never in the app
  window. See [future plans](../specs/TODO.md) for deferred About actions.
