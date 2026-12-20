# State management

Organize Jotai atoms by domain in [renderer state](../../src/renderer/state/). Screens and the shell use each domain's hooks for queries and actions. Keep atom implementations and cross-domain helpers private.

State is the only caller of renderer IPC wrappers. Fetch-on-read atoms can cache shared results. Actions return structured results to their owning domain. For pushed state, subscribe before hydrating and reconcile initial and incoming data. Start shared subscriptions with the shell and scope screen-local subscriptions to their consumer. Settings hydrate before first paint. FFmpeg discovery runs in the background so binary probing does not delay rendering. Apply media results only to the current load. See [IPC patterns](ipc.md) and [media services](media-pipeline.md).

- **Minimal writable state; everything else derives.** Source-of-truth atoms
  are only: the pristine loaded media (nothing writes into it after load),
  the job list, the cue-edit overlay, the per-key settings, and irreducible
  UI state (selection, filter, search, layout, playback position/volume,
  timeline zoom). Streams-panel rows, staged marks, edited cues, overlay
  text, badge counts, … are derived atoms (memoized selectors, no storage).
- **Stream edits derive from the job mirror.** There is no
  separate "staged changes" store: staging a removal/addition asks main to
  create a pending remove/add-stream job (`stageJob`), which arrives back
  through the mirror, and the workspace DERIVES the panel's
  staged marks from workspace jobs. Saved revisions remain editable without
  contributing to pending counts or discard confirmation. Completion without retention clears
  matching embedded cue revisions. A one-shot open request follows job
  updates and uses the normal replacement confirmation.
- **Unapplied cue edits are an overlay, not a mutated copy (decided).**
  `cueEditsAtom` holds, per stream, a global offset, per-cue text overrides,
  and per-cue time shifts (kept RELATIVE to pristine ⊕ offset, so a later
  offset nudge still moves time-edited cues with the rest of the stream);
  the edited cue list derives as pristine ⊕ overlay, so the diff IS the
  state.
- [Workspace undo and redo](../../src/renderer/state/private/workspace-history.ts)
  share a bounded chronological history of pending job
  changes and cue-overlay revisions. The renderer serializes staging, discards,
  and history restoration before run admission. Timeline drags, contiguous
  stream drags, and focused cue text edits each share a history entry across
  their updates.
- **Playback position is a clock anchor, not a ticking number (decided).**
  `state/workspace.ts` anchors a `PlaybackClock`
  (`src/renderer/shared/playback`): a position plus a `performance.now()`
  stamp while playing, replaced only on play/pause/seek — nothing ticks or
  polls. Everything that shows time (the transport's timecode and seek bar,
  the timeline strip, the subtitle overlay's active cues) interpolates the
  clock per animation frame via `usePlaybackPosition`, called in the
  SMALLEST component that renders the moving value — so cue boundaries are
  frame-exact. End of media is a one-shot timer at the known remaining time
  (rescheduled on every re-anchor); firing it pauses, which re-anchors the
  clock and thereby stops the rAF loops. The video follows the clock and reports duration and drift through its media events.
- Why jotai over React context: job progress events arrive over IPC several times per
  second; context would re-render every consumer under the provider, while per-job atoms
  (`atomFamily(jobId)` derived from the list) re-render only the affected card. IPC event
  listeners write to atoms through the jotai store from outside React.
- **The app uses jotai's default store — never add a `<Provider>`.** The jobs mirror
  (`state/private/jobs-sync.ts` — the IPC listeners) and the playback ticker
  write atoms via `getDefaultStore()` from outside React; a Provider would split them from the components' store.
- **Vite HMR resets/desyncs a running dev app whenever a `state/` module is
  edited** — verified: touching `state/workspace.ts` under `npm run dev` made
  the loaded file vanish (the hot-updated module creates NEW atom objects;
  whatever subscribed to the old ones is now looking at a different store
  slice). Fast Refresh keeps component state, not module-level atoms. So
  after editing anything in `state/` (or a module that owns atoms), RESTART
  the dev app before judging UI behavior — a half-swapped session can show
  layouts/values that no clean start reproduces. The e2e suite always runs a
  fresh build, which is the reference when dev and e2e disagree.
- The shell mounts one shortcut manager that invokes the existing Workspace actions and suspends dispatch while a settings cell captures input. Defaults and captured shortcuts use the same CommandOrCtrl bit. Older macOS bindings using Meta remain valid. Shift-modified printable bindings record a physical key code and use Chromium's keyboard map for labels with the captured character as fallback. See [shortcut behavior](../specs/settings.md#shortcuts).
- The cue clipboard lives in renderer session state outside the media reset. It stores snapshots with relative times, and paste uses the subtitle editor's cue-list edit path to stage the inserted cues together.
- Renderer settings use per-key views over a write-through cache. Main owns persistence and keeps main-only settings out of the renderer contract. The shell applies theme to the document root and keeps CSS color-scheme and system theme changes in sync. See [settings persistence](architecture.md#settings).
- React context is not used for app state (only where a library mandates a
  provider) — one deliberate exception: `AppConstantsProvider`
  (`renderer/shared/app-constants`) injects the STATIC app constants. That
  carve-out doesn't touch this rule's rationale (constants never change at
  runtime, so there is no re-render fan-out) and buys injectability: Storybook
  supplies toolbar-driven values, tests their own. Anything that changes while
  the app runs stays in jotai.
- Navigation uses a writable atom so native events and React can update the same screen state. Its discriminated union carries screen-specific parameters, such as the Settings section to open. See the [navigation decision](adr.md#native-desktop-navigation-and-playback-clock).
- Import boundaries apply to type-only imports. Keep domain data in shared cross-process types. When a props-only component needs a view-state union, keep its structural contract local and cross-reference it from the state side.
