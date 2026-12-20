# Architecture decision records

## Self-contained packaged builds

**Current.** Use a `.portable` marker beside the executable so the same Windows build can ship through an installer and as an unpacked ZIP. Resolve the marker relative to the executable so launching from a shortcut or a different working directory selects the same profile. Redirect storage before Electron initializes Chromium. See [packaging](../dev.md#packaging).

## Runtime FFmpeg pairing

**Current.** Resolve one FFmpeg and ffprobe pair from system tools or a managed download. An earlier design put them in installer extraResources. Runtime resolution avoids distributing FFmpeg and preserves user choice. Full-codec GPL builds run in separate processes. Structured probing needed ffprobe as soon as the real media API landed, which made an FFmpeg-only first stage unnecessary. Binary versions belong in Settings because they can change at runtime. See [FFmpeg resolution](media-pipeline.md#boundaries-and-binary-resolution).

## Typed and limited Electron boundary

**Current.** Keep services Electron-free and inject runtime dependencies through adapters so Vitest can load them directly. Allowlist typed IPC methods and namespaced events. Send self-contained snapshots to support hydration and idempotent merging. Use result unions for expected query failures because Electron preserves only the message of a thrown error. See [IPC](ipc.md).

## Application-owned streaming protocol

**Current.** Replaced preview blob URLs with take-media after opening by OS path. A file: media source would allow broader disk access and fail from the dev HTTP origin. net.fetch(file:) returned a full 200 in the range test, so main implements explicit filesystem range streaming. The custom scheme serves only the accepted media and proxies. See [streaming](media-pipeline.md#open-stream-and-query).

## Main-owned settings and build compatibility

**Current.** Move preferences from localStorage to main's electron-store for persistence across app restarts and access from main. Sanitize data instead of relying on the store schema, which could throw on boot. Main hydrates preferences before first paint. Bundle electron-store through externalizeDeps.exclude because a default import of the externalized ESM package from generated CommonJS broke at runtime. Use the same exclusion or a dynamic import for other ESM-only runtime dependencies in main. See [settings](architecture.md#settings).

## Native desktop navigation and playback clock

**Current.** Jotai navigation can be written from native events and code outside React. A router would assume URL history or hash routes the desktop app does not need. Preserve static context for injectable app constants without a runtime re-render fan-out. Store playback as a clock anchor and interpolate locally rather than broadcasting animation ticks to unrelated panels. See [renderer state](state-management.md).

## Serial runs with multiple outputs

**Current.** Main owns queue state. Serial admission avoids dependency and concurrency complexity. Runs became first-class when same-source structural changes and extraction could share one FFmpeg pass and avoid competing remux outputs. Grouping couples all outputs' failure and completion and makes consent a run-level concern. The original one-card-per-job display was superseded by run groups. See [queue internals](jobs.md).

## Pending workspace history

**Current.** The renderer records pending job changes together with cue-overlay revisions in one chronological history. The job manager compares expected pending inputs before restoring a group and replans once after applying it. Restoration preserves job IDs because track positions and metadata refer to them. For the same reason, keeping edits after save preserves workspace IDs and gives the finished run separate snapshots with remapped track references. Saved revisions have no planned run. Comparing subsequent edits with those revisions allows undo to clear pending work, and clearing history leaves the workspace intact. Admitted and completed jobs remain under the run lifecycle. See [renderer state](state-management.md).

## Native preview and audio fallback

**Current.** Enable Blink AudioVideoTracks to switch native tracks without encoding. Chromium omits unsupported tracks, so convert only selected unsupported audio and sync it to the video. Prefer low-cost Opus and fall back to AAC. Use per-launch copies for playback and persist completed cache entries. The Windows pending-delete issue requires releasing streams and asynchronously waiting before shutdown. See [media services](media-pipeline.md#cache-and-audio-proxies).

## Packaged demos and build metadata

**Current.** Gate the demo on app.isPackaged. Vite DEV was false in baked e2e bundles and hid their demo. Keep a static preload bridge for build labels, and use a fixed take: IPC prefix independent of the app title. Keep one icon master. See [identity](build-info.md).

## Static website and shared manual

**Accepted.** Keep Astro and MDX in an independent npm project. Render one set of feature guides to static HTML for the website and offline Help. Relative guide links and a mirrored asset base let Electron serve packaged content without a backend or duplicate authoring. Separate layouts keep promotion out of the manual. See [website architecture](website.md).

## Immutable documentation by release series

**Accepted.** Track major/minor snapshots and append-only shared assets in `pages/dist/` so older guides retain their appearance without retrieving old builds. A standalone Latest copy keeps bookmarks current. Patch releases reuse the series and update global downloads. A shared manifest lets frozen pages discover later guides independently of binary updater metadata. See [generation and ownership](website.md#generation-and-ownership).

## React DevTools

**Deferred.** The extension loaded but Components and Profiler never rendered. React DevTools 7 uses Manifest V3 and depends on chrome.scripting.registerContentScripts, unavailable in the Electron versions tried. Devtron uses static content scripts and was unaffected. Revisit when Electron supplies the scripting API or React DevTools ships a compatible build. The standalone react-devtools host with a dev-only renderer script was the proposed fallback. [Electron scripting issue](https://github.com/electron/electron/issues/37876), [Electron compatibility issue](https://github.com/electron/electron/issues/36545), [React issue](https://github.com/facebook/react/issues/25843).
