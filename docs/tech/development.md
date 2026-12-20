# Development workflow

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

| Command                                           | What it does                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------ |
| `npm run dev`                                     | Dev mode with HMR (Vite dev server + Electron)                                 |
| `npm run typecheck`                               | Typechecks node (main/preload/shared/tests) and web (renderer) projects        |
| `npm run lint`                                    | eslint over the whole repo                                                     |
| `npm run format:all` / `format:check`             | prettier `--write` / `--check` over the whole repo (see `.prettierignore`)     |
| `npm run format -- <paths>`                       | prettier `--write` on specific paths (what the pre-commit hook calls)          |
| `npm test`                                        | vitest unit tests (`tests/unit`)                                               |
| `npm run test:e2e`                                | Playwright Electron e2e (`tests/e2e`) — **requires `npm run build` first**     |
| `npm run storybook`                               | Storybook dev server (port 6006) — browse/test `components/ui`                 |
| `npm run build-storybook`                         | Static Storybook build → `storybook-static/` (gitignored)                      |
| `npm run build`                                   | typecheck + `electron-vite build` → `out/`                                     |
| `npm run build:mac` / `build:win` / `build:linux` | build + package distributables → `dist/`                                       |
| `npm run icon:render`                             | Re-render `resources/icon.png` from `app-icon.svg` (runs inside Electron)      |
| `npm run fixtures:capture`                        | Re-capture `tests/fixtures/ffprobe/*.json` from `tests/assets` (local ffprobe) |
| `npm run assets:multitrack`                       | Regenerate `tests/assets/sample-multitrack.mkv` (local ffmpeg)                 |
| `npm run assets:mixed-audio`                      | Regenerate `tests/assets/sample-mixed-audio.mkv` (local ffmpeg)                |

Packaging note: each platform build should run on its native OS (or CI matrix). Cross-building
Windows from macOS/Linux is unreliable (signing, native deps). Per-platform builds also mean
each distributable only bundles the binaries that platform actually uses.

## Git hooks (husky + lint-staged)

Hooks live in `.husky/` and are installed by the `prepare` script on every `npm install`
(`core.hooksPath` → `.husky/_`). No manual setup step for a fresh clone.

| Hook         | Runs                                              | Why                                             |
| ------------ | ------------------------------------------------- | ----------------------------------------------- |
| `pre-commit` | `npx lint-staged` → prettier, `typecheck`, `lint` | Nothing broken, unlinted, or unformatted lands  |
| `pre-push`   | `npm test` (vitest)                               | Unit tests green before code leaves the machine |

The nearest lint-staged config owns each file. [Website rules](../../pages/lint-staged.config.mjs)
use website Prettier for staged sources and run Astro checks for source and configuration changes.
They skip generated snapshots. Install the [website dependencies](../../pages/README.md) before editing the site.

The hook passes `--concurrent false` so the application lint-staged groups run in order:
**prettier first** (`npm run format -- <staged files>` — lint-staged appends the paths
and re-stages the result), then the checks validate the formatted content. Repo-wide
formatting is scoped by `.prettierignore` (build outputs, `package-lock.json`, and
`docs/ui-wireframe.html` — the approved UX reference stays byte-identical). Heads-up:
the config is `.prettierrc.mts`, and a TypeScript config only loads on a Node with type
stripping (≥ 22.18 / 23.6) — so prettier, and therefore **every commit**, fails from a
shell on an older Node with `Unknown file extension ".mts"`. The fix is `nvm use` (the
`.nvmrc` version qualifies), not touching the hook.

Unlike prettier, `lint-staged.config.mjs` deliberately runs the checks as
**whole-project** npm scripts rather than per-file commands: `tsc` can only typecheck a
project (a staged file can break a module that isn't staged), and `npm run lint` is
`eslint .`. Their task is a function that ignores the matched file list, so each script
runs exactly once per commit however many files are staged. The check glob
(`*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`, `tsconfig*.json`, `package.json`)
only decides _whether_ they run. Changes confined to docs, assets, or the
[website](../../pages/README.md) skip the application checks. Because
lint-staged stashes unstaged changes first, the checks see exactly what is being committed.

The e2e suite is intentionally in neither hook: it requires `npm run build` first and is
far too slow for a hook — it belongs in CI (see [future plans](../specs/TODO.md)).

Escape hatches for genuine emergencies (WIP commits on a private branch, etc.):
`git commit --no-verify` / `git push --no-verify`, or `HUSKY=0` to disable hooks for a
whole session. Don't make a habit of it, and never use it to land red code on a shared
branch.

## Test fixtures

The samples in [tests/assets](../README.md#media-assets) are generated with local FFmpeg. They include `sample-h264.mp4`/`.mkv` (the two primary containers), `sample-h265.mp4` (HEVC — inconsistent browser
support elsewhere), `sample-vp9.webm`/`sample-av1.webm` (the codecs
YouTube actually ships), and
`sample-multitrack.mkv`: the h264 clip with TWO synthesized audio
tracks tagged `eng` (default: a 440 Hz beep 1 s on / 0.5 s off) and
`jpn` (a quieter 660 Hz beep 0.5 s on / 1 s off — different patterns,
so the waveform visibly follows the selected track and the silences
prove the peaks are real), THREE `subrip` tracks (`eng`
default, `jpn`, a forced `eng`) and a PNG cover attachment — which
Matroska exposes as an `attached_pic` VIDEO stream, the parser maps
it back to an attachment. Reproducible: `npm run assets:multitrack`
(`scripts/generate-multitrack-asset.sh`, local ffmpeg). Every asset's
ffprobe JSON is captured into `tests/fixtures/ffprobe/` by
`npm run fixtures:capture`, next to handcrafted cases. Reused by `tests/e2e/video-playback.spec.ts`
(one full transport-control run on the h264 fixture, plus one
decode-only smoke test per fixture — dropping each and polling the
element's `duration`/`videoWidth`, since a codec it can't decode simply
never leaves `NaN`/`0`) AND by `PanelVideo`'s `WithVideoElement`
Storybook story (a fixture-switching real `<video>` element, driven the
same way `WorkspacePreview` drives the app's — see 3.10), via
`.storybook/main.ts`'s `staticDirs: ['../tests/assets']`. Empirically,
THIS Electron build (43.x) decodes all five — HEVC included, likely via
the OS decoder — so nothing here is skipped/soft-checked; re-probe if
that ever changes (e.g. an Electron upgrade).

See the [test index](../README.md#tests-and-fixtures) for fixture, unit, and e2e navigation.
