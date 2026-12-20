# Application architecture

[Main](../README.md#main-process) owns the window, settings, media and execution. Thin API adapters inject dependencies into Electron-free services. Preload bridges allowlisted IPC, static constants, and synchronous file lookup. The [renderer](renderer.md) has browser privileges. [Shared contracts](../README.md#shared-contracts) hold cross-process data. See [media and jobs](media-pipeline.md) for service boundaries.

Before Electron is ready, packaged Windows and unpacked Linux builds check for `.portable` beside the executable. In this mode, `userData`, `sessionData`, `crashDumps`, and `temp` point inside `data/`. Electron and Take use the same log directory under `userData`. The main process also sets the temp environment variables so Node's `tmpdir()` and spawned tools use the portable temp directory.

Main clears Electron's default application menu before creating the first window. On macOS, a focused Take window routes Command+Q through the normal app quit flow.

Main tracks the normal window bounds on move and resize in the main-process-only `windowBounds` settings field. At creation Main checks the saved bounds against each connected display's work area. Omitting the position lets Electron choose its default placement.

## Settings

Main owns atomic writes to userData's settings.json through electron-store. Validate keys and values, heal invalid stored entries to defaults, drop unknown keys, and clear unparseable JSON. Renderer awaits hydration to prevent a theme flash and keeps a write-through cache, retaining the session value when persistence fails. There is no migration from dev-only localStorage. Old layout preferences migrate into a single layout object.

Settings changes take effect immediately in memory. The main-process store batches disk writes over 250 ms and flushes pending changes on window close and normal quit.

## Application updates

The main process owns the `updates` API and uses `electron-updater` with the
GitHub feed baked into eligible packages. Other builds query GitHub's latest
release and select a matching asset or the tagged release page. The renderer receives update status
snapshots and can request a check, download, or restart. The normal quit flow
confirms unapplied edits and finishes cleanup before the installer starts. The
[release workflow](../versioning.md#github-actions-release-workflow) keeps binaries and feeds together.

## IPC / application API pattern (IMPORTANT)

Security invariants — never weaken these in `BrowserWindow.webPreferences`:
`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer never sees
`ipcRenderer`; only the typed, allowlisted bridge (`window.appApi`), the static
`window.appConstants` object (no IPC behind it — see "App identity & build info"; renderer
code consumes it only through `useAppConstants()` in `src/renderer/shared/app-constants`,
never the global) and the preload-native `window.appFiles` helpers (`getPathForFile`,
wrapped by `renderer/api`). The renderer's CSP lives in `src/renderer/index.html`;
`media-src` allows `'self'` and the app's own `take-media:` scheme, whose handler serves
ONLY the file `media.open` accepted and that file's audio proxies, by random
id — never `file:`, never `blob:`.

The API is **typed end-to-end at compile time** and organized in **namespaces**
(`app`, `settings`, `jobs`, `media`, `dialogs`, …): the bridge shape is
`window.appApi.<namespace>.<method>(…)` (channel `take:<namespace>.<method>`),
and each namespace lives in its own pair of files — contract in
`src/shared/api/<namespace>.ts`, implementations in `src/main/api/<namespace>.ts`.
React components still call plain flat async functions
(`const info = await getAppInfo()`) with no knowledge of IPC or namespaces.

### Adding a new API method (follow exactly)

1. **`src/shared/api/<namespace>.ts`** — add the method signature to the namespace's
   `<Namespace>ApiNamespace` type (+ any payload types) and its name to the
   `<NAMESPACE>_METHOD_NAMES` tuple. A compile-time guard in `src/shared/api/index.ts`
   fails the typecheck if you forget the allowlist entry; the tuple's `satisfies`
   clause catches a misspelled name. A NEW namespace gets its own file plus three
   one-liners in `src/shared/api/index.ts`: `export * from './<namespace>'`, a
   property in `AppApi`, and its tuple in `API_METHOD_NAMES` (whose `satisfies`
   clause catches a missing namespace).
2. **`src/main/api/<namespace>.ts`** — implement it in that namespace's
   `AppApi['<namespace>']`-typed handlers object (missing/mistyped implementation =
   compile error). A NEW namespace also gets wired into the `handlers: AppApi` object
   in `src/main/api/index.ts`; method registration is automatic (loops over the
   allowlist).
3. **`src/renderer/api/private/<namespace>.ts`** — add the one-line typed wrapper:
   `export const myMethod: AppApi['ns']['myMethod'] = (...) => bridge().ns.myMethod(...)`,
   and re-export it from `src/renderer/api/index.ts` (a NEW namespace gets its own
   `private/<namespace>.ts` file).
4. **`src/renderer/state/<domain>.ts`** — components never call the wrapper
   directly (boundaries-enforced): expose the data/action through the owning
   state domain's hooks (see "State management" for the read/write/push atom
   shapes).
5. The preload needs **no changes** — it builds the bridge from the allowlist.
6. Add/extend unit tests in `tests/unit` when the method carries logic worth testing.

Treat IPC arguments as untrusted at runtime (validate in main-process handlers once real
file-system/ffmpeg operations land).

### Adding an API event (main → renderer push)

Events are the ONLY main→renderer direction (callbacks never cross IPC). Each event
has its own channel, `take:<namespace>.<event>` (`apiEventChannel`), exactly as each
method has `take:<namespace>.<method>` (`apiChannel`). See [the IPC decision](adr.md#typed-and-limited-electron-boundary).

1. **`src/shared/api/<namespace>.ts`** — add the event to the namespace's
   `<Namespace>ApiEvents` type (`'<namespace>.<event>': PayloadType`) and its name to
   the `<NAMESPACE>_EVENT_NAMES` tuple; `src/shared/api/index.ts` composes
   `AppApiEvents`/`API_EVENT_NAMES` with the same `satisfies` + compile-time guards
   as the methods.
2. **`src/main/…`** — emit through `emitApiEvent(name, payload)`
   (`src/main/api/events.ts`: `webContents.send` to every window). Payloads are
   full snapshots for state updates. Waveform reads also send request-scoped
   batches with explicit bucket offsets.
3. **`src/renderer/api`** needs no per-event wrapper: the generic
   `onApiEvent(name, listener)` (`private/events.ts`) is typed by the composed
   `AppApiEvents`, so the new name is accepted the moment step 1 lands.
4. **`src/renderer/state/<domain>.ts`** — the state domain subscribes and writes its
   atom(s) through `getDefaultStore()`; components never see events. Data the app
   shell needs at all times (the jobs mirror, for the badge) subscribes from a
   `load…()` awaited in `main.tsx` — subscribe FIRST, then hydrate from the
   namespace's `list()`; data only a mounted screen shows may use `onMount`.
5. The preload needs **no changes** — `events.on` does the `ipcRenderer.on` for the
   event's channel, wrapped so the `IpcRendererEvent` never reaches the page.
6. `tests/unit/api.test.ts` already covers every allowlisted name (channel rule,
   no collision with a method channel); add a case only when a payload carries
   logic worth testing.

### Debugging IPC traffic

`@electron/devtron` (devDependency) adds a "Devtron" tab to DevTools that logs every
`ipcMain`/`ipcRenderer` message (channel, direction, args). It's installed in
`src/main/index.ts` — gated on `!app.isPackaged` so it never ships in packaged builds — and
must run before any window/session is created, or early IPC events are missed. `npm run dev`
also auto-opens DevTools for this reason. On the very first launch of a fresh user-data dir,
expect a one-time `Failed to start Devtron service-worker ... trying again` warning in the
terminal — this is Devtron's own documented first-run workaround, not an error; it resolves
itself once the extension's service worker registers.

## App identity & build info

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

## Application logging

- **The logger.** `src/main/logs` — `electron`-free (eslint), below every
  main module in the dependency order, so anything in main logs, layer A
  included. ONE global instance, `log`, called like `console`:
  `log.error(…)`/`warn`/`info`/`debug`, any arguments, formatted into one
  message by `formatLogMessage` (`@shared/logs`: strings verbatim, errors
  with stack and cause, the rest as JSON with errors, bigints and cycles
  kept readable). Each entry is stamped — `LogEntry`: `index` (0, 1, 2, …
  per launch, main-assigned), `time` (epoch ms), `level` (one of
  `LOG_LEVELS`: error, warn, info, debug), `source` (main or renderer),
  `message` — and handed to every TRANSPORT whose threshold it passes
  (`LogThreshold` = a level or `off`; `isLevelEnabled`). A transport (`LogTransport`) exposes its
  `level`, read on every entry so it can change live, and a `write` that
  must not throw (the logger swallows a throw so one broken transport
  can't silence the others or recurse). `createLogger` exists for the
  unit tests; with no transport attached, entries go nowhere.
- **Three transports**, attached by the adapter `registerLogging()`
  (`src/main/api/logs.ts`) FIRST thing at app ready — IPC and console
  before the settings are read, so what opening the store logs is
  captured:
  - **IPC** (`createIpcTransport`) — ALWAYS every entry (fixed `debug`,
    no setter): pushes `logs.added` to the window (`send` injected —
    `emitApiEvent`) and keeps the last `LOG_HISTORY_LIMIT` (2000) for
    `logs.list`, which the window hydrates from (it loads after main has
    logged, and survives reloads).
  - **Console** (`createConsoleTransport`) — `debug` in unpackaged runs
    (`npm run dev`, e2e), `off` when packaged; one line per entry
    (`14:03:27.123 [warn] [renderer] …`) through the level's `console`
    method. The only file allowed to touch `console` in main (eslint
    `no-console` over `src/**`, this file exempted).
  - **File** (`createFileTransport`) — the `fileLogLevel` setting
    (`LogThreshold`, default `warn`, Settings → Advanced → "Log file"),
    followed LIVE through `onSettingChange` (`src/main/settings`, over
    `electron-store`'s `onDidChange`). One file per launch,
    `<userData>/logs/<local date>_<time>.txt` (`2026-10-05_14-03-27.txt`
    — dashes, Windows forbids colons; NOT `app.getPath('logs')`, which on
    macOS ignores `--user-data-dir` and would leak the e2e runs), created
    on the FIRST write (a launch that logs nothing at its level leaves no
    file), written synchronously through one descriptor (`writeSync`, so
    the lines before a crash are on disk), one line per entry: local
    date and time, `[level]`, `[source]`, the message. `sweep()` at
    startup deletes all but the newest `LOG_FILES_KEPT` (10) launches'
    files, this one included, touching only names of that exact pattern. A write failure
    turns the transport `off` and reports ONCE through `onError` (logged
    to the other transports — no recursion). Closed on `will-quit`.
    The [log contract](../../src/shared/api/logs.ts) defines the renderer's history, event, and write interfaces. Validate and truncate renderer messages before recording them. Renderer logging forwards entries to main, echoes them to DevTools during development, and captures uncaught errors and rejected promises. The renderer subscribes at boot and merges history by entry index, keeping the latest 2,000 entries across screen switches. Keep filter state in the logging domain. See [Logs behavior](../specs/product.md#settings-shortcuts-about-and-logs).

## Logged events

- App and window: startup, log path, page load mode, opened external links, blocked navigation, and a window
  re-created on `activate` (`debug`); quitting (`info`); a helper
  process gone (`warn`, never a clean exit), the window unresponsive
  (`warn`) or responsive again (`info`); a failed page load (main frame,
  not an aborted one), a failed preload script, the renderer process
  gone (`error`).
- _Settings_ — the store created from defaults (`info`), replaced as
  invalid JSON or a stored value healed (`warn`); every renderer write
  (`debug`); the log file level changed (`info`).
- _Binaries_ — each detection's findings and every candidate it
  skipped with why (`debug`), a login-shell lookup that timed out
  (`warn`, it delays every detection) or failed otherwise (`debug`), a
  failed detection (`error`); each binary's resolution (`info`) or why
  it didn't resolve (`warn`); paths set (`info`) or rejected (`warn`).
- Subtitle encoding emits one summary per newly staged file or encoding change, including the filename, selection method and detector confidence when available. Use debug for unchanged bytes, info for conversion or BOM removal and warn for decoding failures or replacement characters. Never log cue text.
- _Media_ — the open dialog's pick or cancel (`debug`); a file opened,
  closed (`info`), or failing to open or to be queried (`warn`, never a
  cancellation); probe, cue and waveform reads with their timing
  (`debug`); an audio proxy conversion starting (`debug`) and done with
  its timing, path, type and size (`info`), ffmpeg lacking an encoder
  for it (`info`), the conversion setting switched (`info`), old proxy
  folders swept (`debug`), a proxy file that couldn't be deleted
  (`warn`); a media request refused as not the open file or an unknown
  proxy (`debug`), a served file vanishing under the protocol (`warn`).
  Renderer side: the preview's dimensions, duration and audio track
  count (`debug`), a proxy that won't play (`warn`), an audio track
  list that doesn't match the probe's decodable tracks or is unavailable
  with several tracks (`warn`), a file the preview can't play with its
  media error, a `play()` rejected for anything but an abort (`warn`);
  a rejected drop (`info`), several files dropped (`debug`), a drop
  with no file behind it (`warn`), a dropped stream not added because
  the probe failed (`warn`); discarding unsaved changes on
  confirm (`info`); an open superseded by a close, the demo loaded
  (`debug`); a media request, the open dialog or a media read failing
  unexpectedly (`error`).
- _Jobs_ — staged, queued, split by "Run only this", retried,
  discarded, dismissed; a run starting with its command (`debug`);
  finished (`info`), failed with kind and excerpt or crashed (`error`),
  cancelled (`info`); a partial output deleted (`info`) or left behind
  because it couldn't be (`warn`); ffmpeg killed after ignoring the
  graceful `q` (`warn`); the quit drain (`info`). Renderer side: any
  job request or staging that fails — including cue staging, whose
  edits are kept (`error`).
- _Renderer at large_ — setting writes, hydrations, detection, the
  logs folder, uncaught errors and unhandled rejections (`error`).

  New code logs where it learns something worth knowing — see [logging conventions](../../CODING_STANDARDS.md#logging).

- Tests: `tests/unit/logs/` — the logger (stamping, thresholds, live
  levels, detach, a throwing transport), the IPC and console transports,
  the file transport against a temp dir (lazy creation, append, live
  level, failure → off + one report, the sweep), the shared helpers
  (`formatLogMessage`, `mergeLogEntries`, filters); `tests/e2e/logs.spec.ts`
  — rail order, the startup entry hydrated, renderer entries live, both
  filters and the empty state, the file at the default `warn` and after
  switching the setting to debug, the setting persisted.
