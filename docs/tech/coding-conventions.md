# Coding conventions

- Keep ternary expressions out of JSX. Assign conditional values or elements
  to named constants before rendering and reference those constants in JSX.

- **[CODING_STANDARDS.md](../../CODING_STANDARDS.md)** holds directives more granular than
  fit here (e.g. `type` vs `interface`) and grows over time — check it too when editing
  code, and add to it when a new directive comes up.
- TypeScript strict everywhere; two tsconfig projects: `tsconfig.node.json`
  (main/preload/shared/configs/tests) and `tsconfig.web.json` (renderer/shared).
- No default-exported anonymous helpers; shared types live in `src/shared`.
- Path aliases: `@main/*` → `src/main/*`, `@renderer/*` → `src/renderer/*`, and
  `@shared/*` → `src/shared/*`. Always use the path alias (`@shared/types`) instead of
  climbing directories (`../../shared/types`) unless the imported file is part of the
  same logical code than the file where it's being imported from — use the alias. This
  applies to test files too. "Same logical code" means the same component/topic folder:
  a story imports the component it shows via `./index` (never its own alias path), an
  `index.ts` re-exports from `./private/…`, and private files import their siblings
  relatively. Anything reaching into a DIFFERENT component or tree goes through the
  alias. Each alias is declared once per tool that resolves it —
  keep them in sync:
  - `@renderer`: `electron.vite.config.ts` (renderer section), `tsconfig.web.json`,
    `.storybook/main.ts` (viteFinal). Deliberately NOT in `tsconfig.node.json` — the
    node project (main/preload/tests) must never import renderer code; put
    environment-agnostic helpers in `src/shared` instead.
  - `@shared`: both tsconfigs, all three `electron.vite.config.ts` sections, and
    `.storybook/main.ts`.
  - `@main`: `tsconfig.node.json` and `electron.vite.config.ts` (main/preload sections).
  - `vitest.config.ts` maintains NO alias copy: it reads `tsconfig.node.json`'s `paths`
    via the `vite-tsconfig-paths` plugin, scoped to that project on purpose — so tests
    resolve exactly what the node project resolves, nothing more.
- Owner-provided code guidelines are in force and `eslint.config.mjs` keeps growing —
  don't fight it with inline disables. Git hooks now enforce them on every commit
  (see [Git hooks](development.md#git-hooks-husky--lint-staged)), so a red typecheck or lint blocks the commit rather than the review.
- The structural eslint rules are ACTIVE. `no-restricted-imports` forbids:
  - importing another component's `private/` folder (everywhere);
  - `@headlessui/*` outside `src/renderer/components/ui` — every headless-ui primitive
    gets wrapped in a `ui` component before the rest of the app touches it;
  - `@storybook/*`/`storybook` outside `*.stories.tsx` (and `.storybook/`), and
    `@playwright/*`/`playwright` outside `tests/e2e/` (specs AND their helpers,
    e.g. `launch.ts`/`drop.ts`) and `playwright.config.ts` — both guard against
    IDE auto-import accidents;
  - `electron`/`@electron/*` inside `src/main/jobs/**`, `src/main/binaries/**`,
    `src/main/audio-proxies/**`, `src/main/ffmpeg/**` and `src/main/logs/**` —
    main's electron-free layers (see [media services](media-pipeline.md))
    hold the logic worth unit-testing, and vitest can only load them while
    nothing in them imports Electron; wire Electron in `src/main/api` instead
    (`src/main/settings` imports `electron-store`, which needs Electron at
    runtime, so it stays outside these layers and is INJECTED into them).

  `no-console` is an error everywhere under `src/`: app code logs through the
  application logger (`log` — `src/main/logs` in main, `state/logs.ts` in the
  renderer), whose transports decide where an entry goes. Main's console
  transport file is exempted in the config; the renderer logger's two
  `console` lines are disabled inline with their reason.

  Flat-config note: rule entries REPLACE (never merge) for a matching file, so the
  config builds each scope's full pattern list via the `restrictedImports()` helper —
  extend the helper's call sites, don't add a bare `no-restricted-imports` block.

  `boundaries/dependencies` enforces two kinds of boundaries (element names
  mirror the folder paths):
  - Renderer layer direction: `ui` (element `renderer/components/ui`) → nothing
    domain-y; `shared` (element `renderer/components/shared`) → not
    screens/state/api; `state` (element `renderer/state`) → state,
    `src/renderer/shared`, `src/shared`, and `renderer/api` (state is the ONLY
    caller of the typed API wrappers); `screens` (element `renderer/screens`)
    → every renderer element EXCEPT `renderer/api` — API data reaches screens
    through state hooks.
    The `renderer/shared` element (`src/renderer/shared`) is importable by
    every renderer part but holds only cross-part code (renderer-only types
    and utilities). The domain DATA types live in `src/shared` (`media/`,
    `jobs/`) — `ui` consuming a data shape (file-info's `FileDescriptor` from
    `@shared/media`) stays app-agnostic by convention: no jobs/stream domain
    logic there.
  - Process boundaries: `src/shared` (`shared` element) may import only itself —
    never process-specific code; `main`/`preload` may import only themselves plus
    `src/shared`, never the renderer. (Alias-based violations like `@renderer` from main
    are additionally unresolvable in `tsconfig.node.json`, so they die at typecheck;
    the eslint rule catches the relative-path route.)

  If a new import is rejected, restructure — don't disable the rule.

- **Temporary files: ONE `take-media-tool` folder in the OS temp folder, and whoever
  writes there cleans up.** Nothing of Take's — the app's or the test suites' — goes loose
  in the OS temp folder: it all lives under `<temp>/take-media-tool/`
  (`TEMP_FOLDER_NAME`, `@shared/constants` — a fixed token, never derived from
  `productName`; not plain `take`, too generic a word in a folder every program
  shares — owner decision 2026-10-05), one subfolder per owner:
  - `audio-proxies/` — the app's ([proxy lifecycle](media-pipeline.md#cache-and-audio-proxies)): one folder per
    launch, deleted at quit, older launches' leftovers swept at startup.
  - `unit/` — vitest: each run gets `unit/<pid>/` from `tests/unit/global-setup.ts`
    (handed to the tests through `provide`/`inject`), deleted when the run ends;
    a killed run's folder goes at the next run (its pid is gone). Tests create
    directories ONLY through `createTempDir`/`tempRoot`
    (`tests/unit/helpers/temp-dir.ts`), never `mkdtemp(tmpdir())`.
  - `e2e/` — Playwright: `createTempDir` (`tests/e2e/temp-dir.ts`) for user-data
    dirs, dropped files and asset copies; `tests/e2e/global-setup.ts` empties the
    folder when a run STARTS (a just-closed Electron can still hold its profile on
    Windows, and the last run stays inspectable) — so at most one run's worth
    (~60 MB) remains.

  History: until 2026-10-05 every test `mkdtemp`'d straight into the OS temp
  folder and nothing deleted them — ~530 `take-*` entries, 413 MB, by the time
  the owner noticed.

- **Structured data over preformatted strings.** Components accept the fields the
  rendered text is _formatted from_ (`duration: Seconds`, `sampleRate: Hertz`), never a
  prebuilt display string — a raw string could be formed differently by different call
  sites even for the same data. Rule of thumb: most display data comes from parsed
  ffmpeg/ffprobe output, and **every parseable atom of that output is its own typed
  field**, not part of a combined string. This holds all the way into the rendering
  component: `ui/detail-line` takes a typed `MediaDetails` object (never a list of
  prejoined strings) and owns the field→formatter mapping, the canonical field order,
  and the `·` joining — so the same data can never render differently in two places.
  The formatters themselves are pure functions in `@shared/utils/format`, one file
  per data kind (`formatMediaDuration(duration: Seconds | undefined): string`, `''`
  for `undefined`) — add new formatters there, never inline in a component. When
  rendering/formatting code would be repeated across components, extract it into a
  smaller shared component like that instead of duplicating it.
- Design tokens live in `src/renderer/assets/main.css` (`@theme` + `.dark` override).
  Components use only semantic utilities (`bg-panel`, `text-ink-soft`, `border-line`,
  `bg-accent`, …) — never raw palette colors — so light/dark theming is automatic.
- Colocate a `<name>.stories.tsx`; add/update the
  story whenever a component's API changes. The directory indexes show where current stories exist. Browse with `npm run storybook`.
- TSDoc is mandatory on every exported function/component and on every prop/field of
  exported types (`@param` for all params, `@returns` unless void, `@example` when
  usage isn't obvious) — full rules in
  [CODING_STANDARDS.md](../../CODING_STANDARDS.md#comments--tsdoc).

Follow the [repository guide](../../AGENTS.md) for documentation changes.
