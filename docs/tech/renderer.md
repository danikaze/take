# Renderer architecture

See [State management](state-management.md) for Jotai domains, navigation, and the playback clock.

## UI architecture (renderer)

The renderer root provides one window-scoped React DnD HTML5 manager for
Streams and Settings reordering. Keep the provider above the screens so a
native file drag can outlive a panel without creating a second backend.
Storybook provides the same context through its preview decorator.

The app shell wraps the active screen in a React error boundary. A screen
crash or uncaught renderer error replaces the main content with a recovery
view and keeps the top bar, nav rail, and status bar mounted. Recover screen
and every navigation action, including reselecting the active screen, clear
the error and mount the requested screen from the existing renderer stores.
Screen-local state resets on remount. Errors go to the application log, and
an initial settings load failure logs the error and allows startup with the
settings defaults.

Workspace, Jobs, Settings, and Logs use the full available width and share
the Workspace inset and gap through `screen-body`. Use `Card` for panel
borders, radius, and theme surfaces. About keeps its centered card.

Static UI text is nonselectable by default. Inputs and editable text keep
native selection. The cue table opts in only for its subtitle text cells.
Copyable diagnostics opt in explicitly: binary versions and paths, job
commands and errors, log entries and FFmpeg output, and About build details.

### Component layers

Screens compose shared components and UI primitives. Screens and the shell connect views to state through domain hooks. Screen-private components stay with their screen until another screen needs them.

[Shared components](../README.md#renderer-components) render app data through props and emit callbacks. They can use shared domain types and compose UI primitives. Renderer state and API wrappers are outside their import boundary. UI primitives provide generic controls, layout, and display behavior. Keep feature logic in the calling layer. Primitives that render structured data own consistent formatting. Name icons for their role so artwork can change independently.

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

### Run cards and job rows

A run card owns command, progress, and run-level controls. Job rows use a factory to render the body and actions appropriate to their job type. Bulk discard removes planned jobs and replans once in main. See [Jobs and output](../specs/jobs.md) for user-facing behavior.

## Preview integration

Preview and Timeline selector options derive from the edited Streams rows and exclude staged removals. Selection uses original container indices for embedded tracks and job IDs for additions. Native audio still maps selection against the original probe order.

Timeline cue snapping captures stationary edges from both visible tracks on pointer-down. It searches for the closest valid target within the configured threshold, using a 1 ms gap between opposing edges in the same track and exact alignment across tracks. A move applies a single offset to the selection. A resize only considers and updates the grabbed edge.

Linked resizing captures the pair on pointer-down and intersects both edges’ allowable shifts. Cross-track snapping uses only the grabbed edge. The cue edit overlay applies the resulting shared shift to both facing edges in a single update.

In Cues over waveform, selected cues reference the main SVG waveform path. Lane measurements align the white waveform layer to the main waveform, and each cue clips it at its borders.

Electron enables Blink `AudioVideoTracks`. Chromium lists only supported codecs, so select by position among decodable streams both on selection and loadedmetadata. The missing DOM type is represented structurally. Proxy audio follows video through play, pause, seek and stalls, catching up on load and reseeking beyond 0.15s drift. Proxy progress has a separate atom. Text-only cue edits preserve Timeline order and placement. The cue table and Timeline read the same active-track selection and selection anchor from subtitle editing state. Group drags capture cue indices and their timings at pointer-down to apply a common offset throughout the gesture. Stable identities and structural sharing keep neighboring memoized cue rows and blocks mounted.
