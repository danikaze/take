# Application architecture

[Main](../README.md#main-process) owns the window, settings, media and execution. Thin API adapters inject dependencies into Electron-free services. Preload bridges [allowlisted IPC](ipc.md), static constants, and synchronous file lookup. The [renderer](renderer.md) has browser privileges. [Shared contracts](../README.md#shared-contracts) hold cross-process data. See [media](media-pipeline.md) and [jobs](jobs.md) for service boundaries.

Before Electron is ready, packaged Windows and unpacked Linux builds check for `.portable` beside the executable. In this mode, `userData`, `sessionData`, `crashDumps`, and `temp` point inside `data/`. Electron and Take use the same [log directory](logging.md) under `userData`. The main process also sets the temp environment variables so Node's `tmpdir()` and spawned tools use the portable temp directory.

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
