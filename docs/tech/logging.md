# Application logging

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
    The [log contract](../../src/shared/api/logs.ts) defines the renderer's history, event, and write interfaces. Validate and truncate renderer messages before recording them. Renderer logging forwards entries to main, echoes them to DevTools during development, and captures uncaught errors and rejected promises. The renderer subscribes at boot and merges history by entry index, keeping the latest 2,000 entries across screen switches. Keep filter state in the logging domain. See [Logs behavior](../specs/settings.md).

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
