# Repository index

Use this index to locate documentation, source, tests, and tooling by responsibility. The root [README](../README.md) introduces Take, and [AGENTS.md](../AGENTS.md) defines repository-wide instructions.

## Documentation

Start with the [development guide](dev.md) for local setup, tests, and packaging. See [Git workflow](git.md) for commit messages and pull request descriptions, and [versioning and releases](versioning.md) for app version bumps and publishing. The specs cover intended product behavior. The technical docs cover implementation and design decisions.

### Product specifications

- [Workspace](specs/workspace.md) covers opening, replacing, closing, and resuming media and the [shell layout](specs/workspace.md#shell-and-layout).
- [Settings](specs/settings.md) covers portable mode, About, logs, and [keyboard shortcuts](specs/settings.md#shortcuts).
- [Streams](specs/streams.md) covers stream information, cache settings, selection, metadata, ordering, additions, and Organize.
- [Playback](specs/playback.md) covers Preview, audio conversion, waveforms, and subtitle rendering.
- [Subtitles](specs/subtitles.md) covers the cue editor, [Timeline](specs/subtitles.md#timeline), duplication, and merging.
- [Jobs and output](specs/jobs.md) covers staging, extraction, edited copies, and run controls.
- [FFmpeg](specs/ffmpeg.md) covers tool discovery, setup, the [managed installer](specs/ffmpeg.md#managed-installer), and [updates](specs/ffmpeg.md#updates).

[Future plans](specs/TODO.md) tracks deferred features and remaining work.

The approved interactive wireframe v4 was recorded at `docs/ui-wireframe.html`. That path is absent in this working tree. The product specifications include subsequent owner-approved behavior.

### Technical documentation

| Document                                          | Consult for                                                                        |
| ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Architecture](tech/architecture.md)              | Process boundaries, portable mode, window state, settings, and app updates         |
| [IPC](tech/ipc.md)                                | Preload security, API methods, push events, and debugging IPC traffic              |
| [App identity and build info](tech/build-info.md) | Static build metadata, runtime facts, and app constants                            |
| [Logging](tech/logging.md)                        | Transports, log levels, renderer history, and logged events                        |
| [Renderer](tech/renderer.md)                      | Component layers, dependency rules, component anatomy, and Preview integration     |
| [State management](tech/state-management.md)      | Jotai domains, IPC subscriptions, navigation, and the playback clock               |
| [Media services](tech/media-pipeline.md)          | FFmpeg resolution, streaming, probes, subtitle downloads, cache, and audio proxies |
| [Jobs](tech/jobs.md)                              | Planning, queue management, subprocess execution, and job compilation              |
| [Coding conventions](tech/coding-conventions.md)  | Module layout, lint boundaries, aliases, design tokens, and TSDoc                  |
| [Development workflow](tech/development.md)       | Stack, dependency updates, commands, hooks, fixtures, and testing                  |
| [Architecture decision records](tech/adr.md)      | Decision context, superseded approaches, and trade-offs                            |

For intended user-visible behavior, see the [specification index](#product-specifications).

## Product website

- [Website and offline manual specification](specs/website.md) covers readers, downloads, guides and version navigation.
- [Website architecture](tech/website.md) covers URLs, generation and offline delivery. See the [deployment procedure](versioning.md#deploy-the-website) and [roadmap](specs/TODO.md#product-website-and-offline-manual).
- [Website project](../pages/README.md) contains the independent tooling and [agent guide](../pages/AGENTS.md). [Source](../pages/src/) holds [routes, layouts, components, styles and site data](tech/website.md#status-and-phases) and [public files](../pages/public/) are served unchanged.
- [Manual guides](../pages/src/guides/) supply the guide pages and homepage summaries. [Website captures](../pages/public/assets/) illustrate the released application.

## Source code

The app runs in Electron main, preload, and renderer processes. Cross-process contracts and pure logic live under shared. See the [technical index](#technical-documentation) for architecture and engineering rules.

### Main process

| Folder                                                                    | Responsibility                                                                                     |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [main](../src/main/)                                                      | App and window lifecycle, window bounds persistence, media cache and stream-size scan coordination |
| [main/api](../src/main/api/)                                              | IPC, native pickers, subtitle connections, media streaming, and application updates                |
| [main/binaries](../src/main/binaries/)                                    | FFmpeg and ffprobe detection, installation, resolution, and updates                                |
| [main/ffmpeg](../src/main/ffmpeg/)                                        | Subprocess execution, command arguments, probe and progress parsing, and media reads               |
| [main/jobs](../src/main/jobs/)                                            | Compile plans and manage the serial run queue and output paths                                     |
| [main/audio-proxies](../src/main/audio-proxies/)                          | Preview audio conversion and proxy lifecycle                                                       |
| [main/settings](../src/main/settings/) and [main/logs](../src/main/logs/) | Settings storage and application log transports                                                    |

### Preload

[preload](../src/preload/) exposes allowlisted IPC, static build information, and synchronous native file lookup through the isolated bridge.

### Renderer

| Folder                                       | Responsibility                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [renderer](../src/renderer/)                 | React bootstrap and shell, shortcut dispatch, and screen recovery                                      |
| [renderer/screens](../src/renderer/screens/) | Welcome, Workspace, Jobs, Settings, Logs, and About screen composition                                 |
| [renderer/components](#renderer-components)  | App components and design-system blocks                                                                |
| [renderer/state](../src/renderer/state/)     | Jotai state domains for workspace, playback, subtitles, jobs, workspace history, and preferences       |
| [renderer/api](../src/renderer/api/)         | Typed bridge wrappers called by state modules                                                          |
| [renderer/shared](../src/renderer/shared/)   | Playback clock, cue identity, and [subtitle comparison](../src/renderer/shared/subtitle-duplicates.ts) |
| [renderer/assets](../src/renderer/assets/)   | Semantic CSS tokens and the master app icon                                                            |

### Shared contracts

| Folder                                                                      | Responsibility                                                                                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [shared/api](../src/shared/api/)                                            | Typed IPC and preload contracts, settings, and shortcut definitions                                         |
| [shared/media](../src/shared/media/) and [shared/jobs](../src/shared/jobs/) | Media, stream, cue, job, and run models and [subtitle encodings](../src/shared/media/subtitle-encodings.ts) |
| [shared/logs](../src/shared/logs/) and [shared/types](../src/shared/types/) | Log data and shared unit types                                                                              |
| [shared/utils](../src/shared/utils/)                                        | Environment-independent path, formatting, byte-range, and subtitle helpers                                  |

### Renderer components

Use [shared](../src/renderer/components/shared/) for app-specific components such as the workspace panels, cue table, and job rows. Use [ui](../src/renderer/components/ui/) for domain-independent design-system building blocks such as buttons, inputs, dialogs, and icons. Shared components compose UI primitives, and screens connect components to state.

See [renderer architecture](tech/renderer.md) for dependency rules and component anatomy.

## Tests and fixtures

Start with [development workflow](tech/development.md) for commands, prerequisites, and fixture regeneration.

### Unit tests

[unit](../tests/unit/) holds Vitest coverage for contracts, parsers, settings, cache, logging, binary resolution, and queue behavior. Shared helpers provide isolated temporary directories and fake subprocesses.

### End-to-end tests

[e2e](../tests/e2e/) holds Playwright coverage for built Electron, including opening media, playback, job runs, shortcuts, and recovery. Its harness isolates user data, stubs native dialogs, and simulates file drops.

### Media assets

[assets](../tests/assets/) holds playback inputs covering common codecs, multiple streams and subtitles, mixed audio codecs, and short or corrupt media.

### Captured tool output

[fixtures](../tests/fixtures/) holds [ffprobe JSON](../tests/fixtures/ffprobe/), [SRT cues](../tests/fixtures/srt/), and [FFmpeg progress output](../tests/fixtures/progress/) used by parser and execution tests.

## scripts

Repository scripts for artwork, media assets, captured tool output, and release checks.

- [capture-fixtures.mjs](../scripts/capture-fixtures.mjs) — Capture ffprobe JSON and extracted subtitle fixtures.
- [generate-mixed-audio-asset.sh](../scripts/generate-mixed-audio-asset.sh) — Generate mixed AC-3 and AAC playback input.
- [generate-multitrack-asset.sh](../scripts/generate-multitrack-asset.sh) — Generate the multi-audio and subtitle fixture with cover art.
- [render-app-icon.mjs](../scripts/render-app-icon.mjs) — Render the master artwork to the packaging PNG inside Electron.
- [verify-update-assets.mjs](../scripts/verify-update-assets.mjs) — Verify updater manifests against release binaries.

## resources

Packaging artwork rendered from the master SVG.

- [icon.png](../resources/icon.png) — Rendered packaging icon. Regenerate with npm run icon:render.

## Root configuration

- [GitHub Actions](../.github/workflows/) runs the [Windows and Linux checks](dev.md#github-actions), publishes [tagged releases](versioning.md#github-actions-release-workflow) and [deploys the website](../.github/workflows/website.yml).
- [Package manifest](../package.json), [lockfile](../package-lock.json), and [Node pin](../.nvmrc) define npm commands, dependencies, and the host runtime.
- [Electron Vite](../electron.vite.config.ts) bundles the three processes. [Electron Builder](../electron-builder.yml) packages native distributables.
- [TypeScript](../tsconfig.json) references the [Node](../tsconfig.node.json) and [web](../tsconfig.web.json) projects.
- [ESLint](../eslint.config.mjs), [Prettier](../.prettierrc.mts), [format exclusions](../.prettierignore), and [EditorConfig](../.editorconfig) define checks and formatting.
- [lint-staged](../lint-staged.config.mjs) drives the [Git hooks](../.husky/). [Git ignores](../.gitignore) list output and local files excluded from version control.
- [Vitest](../vitest.config.ts), [Playwright](../playwright.config.ts), and [Storybook](../.storybook/) configure unit, e2e, and component tooling.
- [VS Code](../.vscode/) and the [Claude launcher](../.claude/) provide local tool settings.
- [Coding standards](../CODING_STANDARDS.md) cover detailed code style. [Claude](../CLAUDE.md) and [Gemini](../GEMINI.md) point to the shared agent guide.
- [License](../LICENSE) and [third-party notices](../THIRD-PARTY-NOTICES.txt) provide terms and attributions.
