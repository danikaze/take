# AGENTS.md — electron-sub-app

Single source of truth for ALL coding agents (Claude, Codex, Gemini, Cursor, …) and humans
working on this repository. `CLAUDE.md` and `GEMINI.md` only point here. **Update this file
whenever specs, conventions, or architecture change** — it must always reflect reality.

## What this project is

A cross-platform Electron desktop app that manipulates media files (video/audio/subtitle
streams) through `ffmpeg` and `ffprobe`, which will be bundled with the app and invoked from
the main process.

Initial feature scope:

- Load a media file (`.mp4`, `.mkv`, …) and list its streams (via `ffprobe`).
- Add or remove streams (e.g. extra subtitle tracks).
- Extract streams into separate files (e.g. `ffmpeg -map`).

The design must keep **actions pluggable**: future actions include merging two subtitle
sources into one bilingual track (both languages visible at once, plain-text stacking per
cue like subtitletools.com's merge — SRT output is fine, no ASS positioning needed), and
subtitle synchronization (global delay, per-line time/duration edits).

## Roadmap / current status

1. ✅ Boilerplate hello-world (done)
2. ✅ Code guidelines: owner-provided lint rules + git hooks via **husky** and
   **lint-staged** (pre-commit: typecheck + lint · pre-push: unit tests) — see
   "Git hooks" below.
3. 🔄 Mock UI (in progress). The UX blueprint is **approved**: `docs/ui-wireframe.html`
   (interactive wireframe, v4) — treat it as the reference for screens, panels, and flows.
   - 3.1 ✅ Storybook installed (`npm run storybook`) — the `components/ui` library is
     browsable/testable there; theme toolbar switches light/dark.
   - 3.2 ✅ `components/ui` implemented (20 components + `ui/icons` set), each with
     colocated stories.
   - 3.3 🔄 `components/shared` in progress: the app-shell bars are done
     (`app-top-bar`, `app-nav-bar`, `app-status-bar`, both file-displaying bars
     rendering through `ui/file-info`), and jotai is installed with the navigation
     atom (`state/navigation.ts` — see "State management" below).
   - Next: the rest of `components/shared` (panels, stream list, job cards), then
     the screens + wiring the shell in `app.tsx`.
4. ⏳ Bundle `ffmpeg`/`ffprobe` binaries per platform (extraResources), invoked from main
5. ⏳ Real application API (jobs) callable from the renderer
6. ⏳ Implement real actions

## Stack

- **Electron** + **electron-vite** (dev/build) + **electron-builder** (packaging)
- **React 19** + **TypeScript** (strict) + **Tailwind CSS 4** + **@headlessui/react**
- **npm** as package manager (Node version pinned via `.nvmrc` and `engines` — kept in
  sync with Electron's bundled Node, see "Updating dependencies" below)
- **eslint** (flat config) — enforced on pre-commit (see "Git hooks")
- **vitest** for unit tests, **@playwright/test** (`_electron`) for e2e
- **husky** + **lint-staged** for git hooks

## Updating dependencies

**When bumping the `electron` version, also check its bundled Node.js version and update
`.nvmrc`, `engines.node` (package.json), and `@types/node` to match.** Find the bundled
version either on the [Electron releases page](https://releases.electronjs.org) or
empirically:

```sh
ELECTRON_RUN_AS_NODE=1 ./node_modules/.bin/electron -e "console.log(process.versions.node)"
```

Why this matters despite Electron shipping its own Node: there are two distinct Node
runtimes involved, and it's easy to conflate them.

- **Electron's bundled Node** — embedded in the downloaded Electron binary, runs
  `src/main/**`/`src/preload/**` once the app is built and launched. Not affected by nvm,
  `.nvmrc`, or `engines` at all — it's whatever version that Electron release ships.
- **Host Node** (what nvm/`.nvmrc`/`engines.node` actually control) — runs `npm install`,
  `electron-vite`/`vite`/`tsc`/`eslint`, and critically **vitest unit tests**, which execute
  `src/main`/`src/shared` source directly under the host Node, not Electron's embedded one.

So `.nvmrc` isn't redundant with Electron's embedded runtime — it governs a different
process. Pinning it (and `engines.node`) to the _same_ version Electron bundles is a
deliberate choice to close the gap between "unit tests passed under host Node" and "the
shipped app runs under Electron's Node": without that alignment, a Node-version-specific
bug could pass unit tests yet only surface once the app actually runs (e2e tests, which
launch the real Electron binary, would still catch it — but not until then). `@types/node`
should track the same major for the same reason: it's the type surface main/preload code
is actually validated against.

## Commands

| Command                                           | What it does                                                               |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| `npm run dev`                                     | Dev mode with HMR (Vite dev server + Electron)                             |
| `npm run typecheck`                               | Typechecks node (main/preload/shared/tests) and web (renderer) projects    |
| `npm run lint`                                    | eslint over the whole repo                                                 |
| `npm test`                                        | vitest unit tests (`tests/unit`)                                           |
| `npm run test:e2e`                                | Playwright Electron e2e (`tests/e2e`) — **requires `npm run build` first** |
| `npm run storybook`                               | Storybook dev server (port 6006) — browse/test `components/ui`             |
| `npm run build-storybook`                         | Static Storybook build → `storybook-static/` (gitignored)                  |
| `npm run build`                                   | typecheck + `electron-vite build` → `out/`                                 |
| `npm run build:mac` / `build:win` / `build:linux` | build + package distributables → `dist/`                                   |

Packaging note: each platform build should run on its native OS (or CI matrix). Cross-building
Windows from macOS/Linux is unreliable (signing, native deps). Per-platform builds also mean
each distributable only bundles the binaries that platform actually uses.

## Git hooks (husky + lint-staged)

Hooks live in `.husky/` and are installed by the `prepare` script on every `npm install`
(`core.hooksPath` → `.husky/_`). No manual setup step for a fresh clone.

| Hook         | Runs                                     | Why                                             |
| ------------ | ---------------------------------------- | ----------------------------------------------- |
| `pre-commit` | `npx lint-staged` → `typecheck` + `lint` | Nothing broken or unlinted enters history       |
| `pre-push`   | `npm test` (vitest)                      | Unit tests green before code leaves the machine |

`lint-staged.config.mjs` deliberately runs the **whole-project** npm scripts rather than
per-file commands: `tsc` can only typecheck a project (a staged file can break a module
that isn't staged), and `npm run lint` is `eslint .`. The task is a function that ignores
the matched file list, so each script runs exactly once per commit however many files are
staged. The glob (`*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`, `tsconfig*.json`, `package.json`)
only decides _whether_ they run — doc- or asset-only commits skip both checks. Because
lint-staged stashes unstaged changes first, the checks see exactly what is being committed.

The e2e suite is intentionally in neither hook: it requires `npm run build` first and is
far too slow for a hook — it belongs in CI (still a TODO, no remote yet).

Escape hatches for genuine emergencies (WIP commits on a private branch, etc.):
`git commit --no-verify` / `git push --no-verify`, or `HUSKY=0` to disable hooks for a
whole session. Don't make a habit of it, and never use it to land red code on a shared
branch.

## Project structure

```
src/
  main/       Electron main process (Node). index.ts = entry, api.ts = API implementations
  preload/    Preload script — bridges the allowlisted API via contextBridge, nothing else
  renderer/   React web app (browser context, NO Node access)
    api.ts        Typed wrappers components call (never touch IPC directly)
    components/   ui/ · shared/ · screens/ — see "UI architecture" below
    state/        jotai atoms + the custom hooks wrapping them
  shared/     Code shared by both sides. api.ts = THE API contract (types + allowlist)
tests/
  unit/       vitest — pure logic (bridge mapping, later: ffmpeg command building)
  e2e/        Playwright Electron — drives the built app in out/
.husky/       Git hooks (pre-commit, pre-push); `_/` is husky's own, self-ignored
out/          electron-vite build output (gitignored)
dist/         electron-builder distributables (gitignored)
```

## IPC / application API pattern (IMPORTANT)

Security invariants — never weaken these in `BrowserWindow.webPreferences`:
`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer never sees
`ipcRenderer`; only the typed, allowlisted bridge (`window.appApi`). The renderer's CSP lives
in `src/renderer/index.html`.

The API is **typed end-to-end at compile time**. React components call plain async functions
(`const info = await getAppInfo()`) with no knowledge of IPC.

### Adding a new API method (follow exactly)

1. **`src/shared/api.ts`** — add the method signature to the `AppApi` type (+ any
   payload types) and add its name to `API_METHOD_NAMES`. A compile-time guard fails the
   typecheck if you forget the allowlist entry.
2. **`src/main/api.ts`** — implement it in the `handlers: AppApi` object (missing/mistyped
   implementation = compile error). Registration is automatic (loops over the allowlist).
3. **`src/renderer/api.ts`** — add the one-line typed re-export:
   `export const myMethod: AppApi['myMethod'] = (...) => bridge().myMethod(...)`.
4. The preload needs **no changes** — it builds the bridge from the allowlist.
5. Add/extend unit tests in `tests/unit` when the method carries logic worth testing.

Treat IPC arguments as untrusted at runtime (validate in main-process handlers once real
file-system/ffmpeg operations land).

### Debugging IPC traffic

`@electron/devtron` (devDependency) adds a "Devtron" tab to DevTools that logs every
`ipcMain`/`ipcRenderer` message (channel, direction, args). It's installed in
`src/main/index.ts` — gated on `!app.isPackaged` so it never ships in packaged builds — and
must run before any window/session is created, or early IPC events are missed. `npm run dev`
also auto-opens DevTools for this reason. On the very first launch of a fresh user-data dir,
expect a one-time `Failed to start Devtron service-worker ... trying again` warning in the
terminal — this is Devtron's own documented first-run workaround, not an error; it resolves
itself once the extension's service worker registers.

## UI architecture (renderer)

### Component layers — strict dependency direction `screens → shared → ui`

```
src/renderer/components/
  ui/        Generic building blocks. App-agnostic: MUST NOT import domain types,
             state, or the app API. Could in principle be extracted as a design system.
             e.g. button, checkbox, radio-button, select (headless-ui Listbox), input,
             textarea, tooltip, modal, card, tag, code, execution-log, progress-bar,
             badge, stepper, filter-chip, volume-bar, time-bar, empty-state, spinner,
             file-info (file name + details formatted from a structured FileDescriptor
             — THE way files are labeled anywhere in the app; extend the descriptor,
             never pass preformatted detail strings)
    icons/   One component per icon, named SEMANTICALLY by role, never by glyph:
             WorkspaceIcon, JobsIcon (not StopwatchIcon), SettingsIcon, VideoStreamIcon,
             AudioStreamIcon, SubtitleStreamIcon, AddIcon, ExtractIcon, RemoveIcon,
             PlayIcon, … The rendering (emoji, heroicons, custom SVG) can change freely
             without renaming — the component name is the stable interface.
  shared/    Domain-aware but PURE presentational components: props in, events out.
             MUST NOT import state (jotai) or the app API — that keeps them trivially
             testable and reusable across screens. e.g. panel-video, panel-subtitle,
             panel-streams, stream-list-item, timeline, cue-table, job-card (+ per-type
             cards, see factory below), settings-group, app-top-bar, app-nav-bar,
             app-status-bar
  screens/   One component per screen: workspace-screen, jobs-screen, settings-screen.
             Stateful/logical: they consume state hooks and the app API, and compose
             shared components. Screen-only child components live in the screen's
             private/ folder; promote them to shared/ the moment a second screen needs
             them.
```

### Component anatomy (every component, all layers)

- Each component lives in its own kebab-case folder.
- `index.ts` is the ONLY public surface: it re-exports the component, its `Props` type,
  and any deliberately public constants. Nothing else.
- Every internal file (helpers, sub-components, internal types/constants) goes in the
  component's `private/` subfolder. Importing from another component's `private/` is
  forbidden — enforced by an eslint rule (step 2), conceptually like `protected` in Java.
- Component names and exports in PascalCase; folders/files kebab-case.
- **Colocation (decided):** stories live at the component folder's root as
  `<name>.stories.tsx` — never in a parallel `__stories__/` tree. The component folder is
  the grouping unit (`index.ts` + story + `private/`), so everything about a component
  moves/renames together. Stories are never part of the app bundle (nothing in the app
  import graph reaches them; only Storybook's glob does). When component-level tests
  arrive, colocate them the same way (`<name>.test.tsx`); the top-level `tests/unit/`
  stays for cross-cutting logic (IPC bridge, ffmpeg command building, …).

### Job cards — factory pattern

`JobCard` is a factory/dispatcher: it renders the shared shell (title, status tag, ffmpeg
command, collapsible log) and switches on `job.type` to a per-type body component
(`extract-stream-job`, `add-stream-job`, `remove-stream-job`, `merge-subtitles-job`, …),
each declaring its own per-status actions (pending: Run/Discard · running: Cancel · done:
type-specific, e.g. Show in folder, Open in editor · failed: Retry + error excerpt).

### State management — jotai (decided)

- Atoms live in `src/renderer/state/`, grouped per domain (jobs, workspace/streams,
  subtitle-editing, settings). Components never import atoms directly: each domain
  exposes custom hooks (`useJobs()`, `useJob(id)`, `useStreams()`, `useSetting(key)`, …).
- Only `screens/` (and their `private/` children) may use those hooks; `shared/` and `ui/`
  are props-only (see layers above).
- Why jotai over React context: job progress events arrive over IPC several times per
  second; context would re-render every consumer under the provider, while per-job atoms
  (`atomFamily(jobId)`) re-render only the affected card. IPC event listeners write to
  atoms through the jotai store from outside React.
- React context is not used for app state (only where a library mandates a provider).
- **Navigation is an atom, not a router (decided).** No react-router: a packaged Electron
  app has no meaningful URL (deep links, history chrome and `file://`-vs-`HashRouter`
  friction all argue against it), and an atom is writable from outside React (native
  menu items, IPC) exactly like the job atoms. `state/navigation.ts` holds the
  `ActiveScreen` state: a base `{ screen: ScreenName }` that each screen's variant
  extends with its own parameters (the desktop analogue of `searchParams`), forming a
  discriminated union over `screen`. All variants are currently just the base; extend
  the variant when a screen needs parameters (e.g. `highlightJobId` for Jobs). Screens
  and the shell consume it via `useNavigation()` only.
- The boundaries rule blocks `shared/` → `state/` even for type-only imports (verified),
  so a `shared` component that needs a state-layer type declares its own structurally
  identical copy with a cross-reference comment (e.g. `AppNavBarScreen` mirrors
  `ScreenName`); structural typing joins them at the shell/screens layer. Don't relax
  the rule for this — the duplication is the cheaper coupling.

## Product principles (apply to all future actions)

- **Jobs, not calls.** Every ffmpeg operation is an async job with an `id`, `status`, and
  `progress`, started via the API and reported back to the UI (progress events, cancellation,
  queueing). Everything is async; the UI renders job state.
- **Jobs are pending by default.** Every action — including extract — is created as a
  `pending` job (first ffmpeg reads of a file can be slow); the user runs jobs one by one
  or in batch ("Run all"). A setting flips the default ("add as pending" vs "run
  immediately"). At run time the queue runner compiles compatible structural jobs
  (add/remove stream, metadata edits on the same source) into ONE `-c copy` remux command
  producing one new file; independent jobs (extract, export) run as their own commands,
  bounded by the "max parallel jobs" setting.
- **Never re-encode unless explicitly requested.** Stream operations default to remux
  (`-c copy`) so they are fast and lossless.
- **Never overwrite the source.** Outputs default to a new file next to the source.
- **Actions are pluggable.** Each action declares its inputs (streams/files and accepted
  formats); new actions must not require reworking the app shell.

## Conventions

- **[CODING_STANDARDS.md](./CODING_STANDARDS.md)** holds directives more granular than
  fit here (e.g. `type` vs `interface`) and grows over time — check it too when editing
  code, and add to it when a new directive comes up.
- TypeScript strict everywhere; two tsconfig projects: `tsconfig.node.json`
  (main/preload/shared/configs/tests) and `tsconfig.web.json` (renderer/shared).
- No default-exported anonymous helpers; shared types live in `src/shared`.
- Renderer alias `@renderer/*` → `src/renderer/*` (declared in both
  `electron.vite.config.ts` and `tsconfig.web.json` — keep them in sync).
- Owner-provided code guidelines are in force and `eslint.config.mjs` keeps growing —
  don't fight it with inline disables. Git hooks now enforce them on every commit
  (see "Git hooks"), so a red typecheck or lint blocks the commit rather than the review.
- Both UI-architecture eslint rules are ACTIVE: `no-restricted-imports` forbids importing
  another component's `private/` folder, and `boundaries/dependencies` enforces the layer
  direction (`ui` → nothing domain-y; `shared` → not screens/state/api; `lib` → nothing).
  If a new import is rejected, restructure — don't disable the rule.
- Design tokens live in `src/renderer/assets/main.css` (`@theme` + `.dark` override).
  Components use only semantic utilities (`bg-panel`, `text-ink-soft`, `border-line`,
  `bg-accent`, …) — never raw palette colors — so light/dark theming is automatic.
- Every `components/ui` component has a colocated `<name>.stories.tsx`; add/update the
  story whenever a component's API changes. Browse with `npm run storybook`.
- TSDoc is mandatory on every exported function/component and on every prop/field of
  exported types (`@param` for all params, `@returns` unless void, `@example` when
  usage isn't obvious) — full rules in
  [CODING_STANDARDS.md](./CODING_STANDARDS.md#comments--tsdoc).
- Deliverables/decisions that change how the repo works get reflected HERE, same commit.

## Known TODOs / deferred decisions

- App icons + macOS entitlements (`build/` buildResources dir) — before first real release.
- ffmpeg build variant (GPL full-codec vs LGPL) and per-platform binary sourcing — step 4.
- CI workflow (lint + typecheck + test on push) — once a remote exists.
- Runtime validation of IPC payloads (e.g. zod) — before real file operations.
