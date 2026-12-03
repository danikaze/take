# AGENTS.md — electron-sub-app

Single source of truth for ALL coding agents (Claude, Codex, Gemini, Cursor, …) and humans
working on this repository. `CLAUDE.md` and `GEMINI.md` only point here. **Update this file
whenever specs, conventions, or architecture change** — it must always reflect reality.

## What this project is

A cross-platform Electron desktop app that manipulates media files (video/audio/subtitle
streams) through `ffmpeg` and `ffprobe`, which the app RESOLVES at runtime — a system
install, an app-managed download, or a user-picked binary; never bundled, see roadmap
step 4 — and invokes from the main process.

The app is called **Take** — a film take, and 竹 (_take_, bamboo): a segmented stalk, the
way a timeline is cut into cues. Its icon is a clapperboard whose clapstick is a bamboo
culm. The name lives in ONE place (`productName`) and the icon has ONE master artwork —
see "App identity & build info".

Initial feature scope:

- Load a media file (`.mp4`, `.mkv`, …) and list its streams (via `ffprobe`).
- Add or remove streams (e.g. extra subtitle tracks).
- Extract streams into separate files (e.g. `ffmpeg -map`).

The design must keep **actions pluggable**. Subtitle merging (6.4) interleaves
independently timed SRT cues in one track. Future actions include subtitle
synchronization (global delay, per-line time and duration edits).

## Roadmap / current status

1. ✅ Boilerplate hello-world (done)
2. ✅ Code guidelines: owner-provided lint rules + git hooks via **husky** and
   **lint-staged** (pre-commit: prettier + typecheck + lint · pre-push: unit
   tests) — see "Git hooks" below.
3. ✅ Mock UI (done). The UX blueprint is **approved**: `docs/ui-wireframe.html`
   (interactive wireframe, v4) — treat it as the reference for screens, panels, and flows.
   - 3.1 ✅ Storybook installed (`npm run storybook`) — the `components/ui` library is
     browsable/testable there; theme toolbar switches light/dark.
   - 3.2 ✅ `components/ui` implemented (20 components + `ui/icons` set), each with
     colocated stories.
   - 3.3 ✅ `components/shared` complete: app-shell bars (`app-top-bar`,
     `app-nav-bar`, `app-status-bar`), the streams panel (`stream-list-item` +
     `panel-streams`, with a compact type-filter dropdown that shows All or
     the active type icon when closed and full labels when open, equal-height
     header controls so selection actions can appear without shifting the
     list, and a 48px
     minimum row height that fits the action buttons and both text lines as
     selection changes and details load). Each stream row has an Info button
     that opens a dialog without changing selection. The header shows the stream
     type icon. Video shows stream length, stream data rate, and container total
     bitrate when available. Audio and subtitle rows show the full codec name
     when reported. Settings → Streams → Show stream size controls whether
     Info hides sizes (Never), offers Calculate size (On click, the default),
     measures on dialog open, or starts measuring as soon as a file opens
     (Always). A single ffprobe scan measures all
     embedded streams. The dialog shows running packet byte totals while the
     scan reads interleaved tracks, excluding shared container overhead.
     Attached files use their payload size. Completed totals persist across
     app sessions in Settings → Advanced → Cache folder (defaults to
     `userData/.cache`, shown as `<userData>/.cache`). Choosing the user-data
     folder itself shows `<userData>`, and paths inside it use that prefix.
     The folder picker opens at the resolved cache location. The cache path's
     folder button opens the default or custom cache folder in the system file manager.
     The managed `take-media` subfolder stores versioned
     results, including converted preview audio, under the SHA-256 hex digest of device ID, inode, size, and
     modification time in nanoseconds. Ordinary same-volume renames reuse
     the same entry. There is no central index. The cache expires unused
     results after 7 days by default and evicts least recently used sources
     to stay within 2048 MB and 10 sources. The limits are configurable and
     setting any limit to zero disables caching. Staged files show their
     source file size when available. Audio and subtitle rows
     can stage edits to their language tag and description
     through the same structural job as reordering. The language selector reuses
     Settings' flag and search picker and writes three-letter tags. For stream
     metadata edits, it lists Clear language tag, removable recent languages
     in most-recent-first order, and Multiple languages (`mul`) before the
     alphabetical options. Selecting a language updates the recent list
     immediately, and the list persists across app sessions. Manual
     language edits override filename inference for added audio and subtitles.
     Recognized dot-separated language tokens, including a whole filename stem
     such as `ja.srt`, infer three-letter tags for staging and output.
     Manual title edits override Organize's generated titles. Edits are tied to
     the source index or, for pending additions, the add job ID. Probed streams
     retain their original ffprobe stream object
     for an expandable metadata view. The ffprobe container and stream listing
     persists as `media-info-v1.json` in the same cache. Reopening unchanged
     media maps the cached listing against the current path without running ffprobe.
     The probe cache stores no subtitle cue content or cue counts.
     Staged additions use the metadata already
     available to their rows. The Streams row shows a rectangular
     `country-flag-icons` flag with a light outline when the language tag resolves
     to a country. `LanguageFlag` uses a single flag for explicit locale
     regions or configured bare-language defaults, including Russian (`ru` or
     `rus` → `RU`). Bare Arabic, English,
     Spanish, Portuguese, French, German, Dutch, and Chinese use diagonal
     pairs (SA/EG, US/GB, ES/MX, PT/BR, FR/CA, DE/AT, NL/BE, and CN/TW).
     Other ambiguous
     and unknown tags remain text-only. For `mul`, recognized language
     names in a `+`-separated stream title display their usual flags in
     title order. The Subtitles header uses the same flags before the
     selected stream number. Both Preview track selectors and the Timeline's
     waveform track label and options show the same flags. The Preview
     video canvas stays black in both themes. The Preview
     selectors shorten closed track labels with an ellipsis when space
     is tight. The preview (`panel-video`: track selects, overlay,
     transport), the subtitle editing set (`cue-table` — rows carry full-list
     indices so sorting by start time keeps selection and actions attached
     to their cues. Filters preserve chronological numbering — `timeline`, `panel-subtitle`;
     the details strip `subtitle-details` edits the selected cue's text AND
     times — start/end via `ui/timecode-input`, duration in seconds moving the end
     (owner-requested deviation: the wireframe derived it); the timeline is
     synchronized with cue insertions and removals. Hover or keyboard-focus a
     cue row to reveal Add cue after and Remove cue. A new cue starts at the
     preceding cue's end and is selected for editing. The Subtitles header
     offers Add cue at the playhead for any editable track, including after
     staging a zero-byte SRT.
     Cue edits stage automatically and update one pending job per source track.
     Embedded edits replace the original track in the edited output. Edits to
     pending additions update their existing job. Preview, Timeline and
     Subtitles keep displaying the current cues throughout staging. Streams
     shows “edited” beside the cue count. A square Revert button confirms and
     restores original cues. Reaching the original cues manually has the same
     effect: the cue-edit job disappears, or the underlying addition remains.
     Removal takes precedence over replacement. Remuxing resolves cue edits,
     stream metadata and reordering by original source index or addition ID.
     Cue projections retain unchanged objects and keep renderer keys through
     edits, so memoized cue rows and Timeline blocks remain mounted when a
     neighbor changes. Text-only edits reuse cue ordering and Timeline placement.
     The Preview overlay subscribes to cue drafts independently of the player
     and transport.
     The timeline is
     wheel/trackpad-pannable — panning only moves the visible window, never
     playback, detaching the window from the playhead follow until the
     header's Center button reattaches it (pan state is component-local; the
     playhead may leave the view), and ⌘/Ctrl+scroll (or a pinch, which
     Chromium reports as ctrl+wheel) zooms continuously instead, anchored
     like the zoom buttons (playhead while following, window center while
     panned) through the state's `zoomBy(factor)` (the buttons are
     `zoomBy(0.5)`/`zoomBy(2)`) — its blocks drag-edit cues per the
     wireframe (body = move preserving duration, edge handles = start/end
     preserving the other bound; 10 ms snap, 200 ms minimum). The Timeline's cue move mode buttons
     follow the cue navigation buttons on the left, separated by a vertical
     divider. They choose one cue, all cues, or cues starting at or before/after the grabbed
     cue, including equal starts. Group body drags shift only the grabbed
     track by one shared delta. Edge drags always resize one cue. Cue bars retain
     their full duration at the current zoom and the viewport clips offscreen
     portions, including their resize handles. Dragging also
     selects, so the table and details strip track it live. The strip fills the
     panel's height: ruler on top, then waveform and cue lane arranged per
     the "Timeline layout" SETTING (`timelineLayout`): 50/50 split
     (default), taller cues over a compact waveform, or cue blocks overlaid
     on a full-height waveform (unselected blocks go translucent there) —
     cue text wrapping across lines (pre-line, so a cue's own line breaks
     render; owner-tuned to the same roomy size/padding in every mode), the
     playhead spanning the full strip (pointer-transparent). Plain-clicking
     a stream row selects it alone, and Ctrl-click toggles selectable rows
     in click order, including staged tracks. The first two selected text
     subtitles are shown in the Timeline. With two displayed,
     the Timeline cue area has equal upper and lower lanes on the same time
     axis with a 4px gap. The second track uses blue cue bars and a matching
     blue Streams selection. Both embedded tracks support moving and resizing
     cues from the Timeline. The Subtitles panel starts on the first track
     and follows the selected Timeline cue to its track without reordering
     the lanes. Its selected cue row uses the matching track color. Selecting
     a Timeline bar reveals its row in the cue list, scrolling only as needed
     and clearing the search if it hides that cue.
     Previous and next cue buttons beside the Timeline title seek to the
     nearest earlier or later cue start across both visible tracks, select
     its row, and resume following the playhead. Each button is disabled
     when there is no cue start in its direction.
     Clicking the Timeline background clears the cue selection
     while keeping that track open. A selected cue appears above overlapping
     cues in its lane. Within each track, overlapping cues occupy equal
     rows with the same 4px gap used between tracks, so an overlap between
     two cues puts one in each half of the track. Larger overlap groups use
     more rows. Isolated cues fill their
     track height. Ctrl-clicking the first stream row again
     promotes the second. With two or more selected streams the Streams
     header offers bulk extraction, staging one job per selected stream
     when all are embedded streams that support extraction. Ctrl-clicking
     either Extract button starts the jobs from that click through the
     normal serial queue, leaving other pending jobs untouched. Extract jobs
     get numbered output names when their defaults are reserved by active jobs.
     The timeline's
     waveform strip draws REAL peaks since 5.6's third slice (2026-09-26;
     `--color-wave` token) — the demo's are synthesized fixtures
     (`MOCK_WAVEFORMS`). Completed embedded and staged audio waveforms use the
     shared media cache as `waveform-v1-stream-<index>-<mono|stereo>.bin`.
     The binary contains raw unsigned byte peaks at 100 buckets per second,
     with left and right interleaved for stereo. A cache hit skips decoding.
     The Audio select it shares with the preview
     also switches the track the `<video>` element PLAYS (2026-09-26):
     Chromium's demuxer can switch audio tracks for plain `src` playback,
     but the `HTMLMediaElement.audioTracks` API driving it is an
     EXPERIMENTAL Blink feature, so main enables `AudioVideoTracks` on the
     window (`enableBlinkFeatures` — the only way to hear a non-default
     track without transcoding), and `WorkspacePreview` enables the entry
     at the selected stream's position among the audio streams Chromium
     DECODES, in container order (the list's order too — Chromium leaves
     the others out of `audioTracks` altogether, verified 2026-10-05: two
     AC-3 tracks list as 0; those play through the audio proxy, see 5.6's
     fourth slice), on selection and at `loadedmetadata`;
     lib.dom lacks the type, so the component declares a structural one for the audio picked in the header's
     waveform select — shared with the preview's Audio select, label-only
     when the file has a single audio stream; the sync ACTION is still to
     come),
     `job-card` (factory shell + per-type bodies in its `private/`), and
     `settings-group` + `settings-row`.
   - 3.4 ✅ Domain data types (`FileDescriptor`, `StreamDescriptor`,
     `SubtitleCue`, `Job`) hoisted out of the components that first defined
     them into `src/renderer/shared` (`media/`, `jobs/`) — the mock-UI
     stand-ins for the ffprobe/jobs contract types arriving in step 5 (moved
     to `src/shared/media` and `src/shared/jobs` in 5.7) — and
     the `state/` domains implemented with mock data (`workspace`,
     `subtitle-editing`, `jobs`, `settings`, next to the earlier
     `navigation`) — see "State management" below.
   - 3.5 ✅ App shell + placeholder screens: `src/renderer/screens/`
     scaffolded (workspace, jobs, settings, about — placeholder content only) and
     `app.tsx` replaced the hello-world screen with the shell — top bar
     (file chip with the filename, details, and close button vertically centered,
     `Open media…` → demo load), nav rail (navigation atom +
     jobs badge), status bar (file summary + jobs status via the new
     `formatJobsStatus` formatter) around the active screen. The status bar
     shows the active run's percentage beside the running job count once
     FFmpeg reports it. The e2e test
     now smoke-tests the shell + navigation and drives the IPC round-trip
     directly through `window.appApi` (no UI calls the API until step 5).
     The status bar has a fixed height and keeps its contents on a single
     line. The top and status bars use the same `ui/path` component as the
     FFmpeg binary paths, Advanced cache folder, and Jobs source labels.
     Paths stay on one line. CSS gives the suffix priority, with the
     ellipsis before the rest of the path. Absolute paths preserve their
     root. Relative paths split after the first directory separator. Square bordered
     buttons copy the full absolute path and open its folder or its file's
     containing folder. FFmpeg paths always appear below the binary name and
     version. FFmpeg's binary lists fit the available Settings
     column width so even long installation paths can shorten. The bars
     display the filename and reveal the full
     path on hover. For real media, both bars open the containing folder
     through `media.showFolder`, using the current file path held by main.
   - 3.6 ✅ About screen: identity + version + commit/build info (since the
     `appConstants` split: entirely synchronous from `useAppConstants()` —
     the ffmpeg row it carried until step 4 was DROPPED once the binaries
     became runtime-resolved, owner decision 2026-09; see "App identity &
     build info" below), links
     from `ABOUT_LINKS` (`@shared/constants`; the Take repository, issues,
     and releases on GitHub), and local
     License (MIT) and Third-party licenses
     actions. The `app.openLicense` IPC opens them in the OS viewer. Packaged
     builds copy both documents outside ASAR via `extraResources` and locate
     them via `process.resourcesPath`. Update `THIRD-PARTY-NOTICES.txt` when
     shipped dependencies or their notices change. Copy info / Check for
     updates deferred. Along the
     way: the API gained **namespaces** (`app.getInfo`) and `src/main/api/`
     its one-file-per-namespace layout (see "IPC / application API pattern").
   - 3.7 ✅ Settings screen: section index on the left (scroll-to shortcuts,
     NOT tabs — a scroll spy marks the active index entry with an accent left border
     and the matching card title with a text-width accent bottom border; no highlight while
     everything fits on screen) with a text filter below it, the IMPLEMENTED
     settings on the right. Each section uses a separate panel-colored card
     without an internal heading divider. The index and filter share a
     narrow card on the left. The Settings title and shell bars stay fixed.
     Section links scroll the settings column, and the index can scroll
     within its card on short windows. Each screen-private section component
     (`private/settings-<section>.tsx`) exports its manifest (id +
     nav label + DISPLAYED row texts + hidden `alsoMatches` topic synonyms +
     View, contract in `settings-section.ts`) that the screen's `SECTIONS`
     table assembles. The filter matches row texts and synonyms:
     non-matching sections leave the index and body, a matching section
     shows only its matching rows (all rows when the section's label or an
     `alsoMatches` term matched) — theme (light/dark/system
     radios, live via `useThemeClass`; `system` follows the OS through a
     `prefers-color-scheme` listener), jump spans, overlapping-cue warning,
     timeline layout (see 3.3's timeline notes), max parallel jobs (row
     REMOVED in 5.3 together with its Advanced section — the queue is serial;
     the key stays; the section RETURNED with step 4's resolver core, holding
     the ffmpeg/ffprobe status), and the
     Workspace's default layout (3.17) — all through `useSetting` (persisted
     on disk via `electron-store` since 3.17, see "State management").
     Wireframe rows without a real feature behind them
     stay out until that feature lands; the shortcut notes moved from inline
     `Kbd` labels behind a `ui/tooltip-icon` (owner-requested deviation from
     the wireframe's inline labels). Both nav landmarks (rail + section
     index) carry `aria-label`s; the e2e scopes the rail by name and asserts
     all three theme modes drive the `dark` class (system via emulated
     `prefers-color-scheme`).
     The Streams section persists **Preferred language order** as an ordered
     list of language codes (empty by default). Its searchable Add language
     picker offers the 178 ISO 639-1 base languages with configured flags, using
     built-in English names and excluding already-added entries. Existing
     preferences drop unflagged entries while preserving the remaining order.
     Saved rows use the Streams drag handle with
     keyboard reordering, and have a Remove icon button. Searching Settings
     for Organize finds this section. The Purge streams row has Audio streams
     and Subtitle streams checkboxes, both off by default. Its tooltip
     explains that Organize should stage streams outside the preferred
     languages for removal and keep streams with unknown languages.
     The Streams panel's Organize button is disabled without a preferred
     language and explains how to enable it in Settings. On probed media it
     sorts audio and subtitle tracks in their existing type positions, then
     places merged subtitles
     after preferred languages and before unlisted languages. When tracks
     share a language tag, existing canonical titles come first, followed by
     unnamed tracks and custom titles. Other ties stay in order. Name streams
     defaults to Don't change. Add name when missing fills blank titles with
     the canonical language name and corrects titles that differ only by
     case. Remove name when canonical clears matching titles, ignoring case.
     The Remove streams setting holds single-line title matches of up to 256
     characters. Organize checks existing titles for these substrings,
     ignoring case, before other edits and stages matches for removal even
     when the language is preferred. Purge options stage
     separate removal jobs and keep merged subtitles and unknown languages.
     Pending additions participate in Organize, with positions tied to the
     add job ID for both the Streams panel and the edited output. While media
     is probing or its stream list changes, the panel reconciles saved order
     with live streams and appends tracks without a live placement. Purging an
     unmatched pending addition discards its add job. Embedded streams
     already staged for removal are skipped. Ctrl-click starts the edited
     output through the same structural job group as manual stream edits.
   - 3.8 ✅ Jobs screen (HISTORY — since 5.12 commit 2, 2026-09-26, the
     screen lists RUN cards with their jobs as rows: `shared/run-card` +
     `shared/job-row`, one `private/run-list-item.tsx` per run; see 5.12
     and B): the queue as `JobCard`s (newest first; one
     state-subscribed row component per id — `private/job-list-item.tsx` —
     so progress ticks re-render only the affected card), per-status actions
     wired to the jobs domain (Run now/Discard/Cancel/Retry), "Run all"
     gated on strictly-pending jobs (`useHasPendingJobs` — queued jobs are
     already set to run), and the wireframe's guidance empty state until the
     first job arrives. `JobCard` now renders a per-status action only when
     its callback prop is provided — so "Show in folder" / "Open in editor"
     stay off the cards until the real jobs API can implement them (step 5),
     the same stays-out-until-implemented policy as Settings/About.
     Owner-requested addition over the wireframe: finished (done/failed)
     cards get a "Dismiss" button, and the header a "Clear finished" batch
     button (`useHasDoneJobs` + `dismissDoneJobs`) that sweeps ONLY `done`
     jobs — a failed job still needs a decision (Retry or per-card Dismiss),
     so it survives the sweep. Dismissal is plain list housekeeping backed
     by `discardJob`, while the "Discard" verb (danger variant) stays
     reserved for pending/queued cards where it cancels a staged intent. The
     e2e clears the done mock job (asserting the failed one survives), then
     drives the failed job through Retry → running → done and dismisses it
     down to the empty state.
     Since 3.18 every card also names its SOURCE file (`ui/file-info` in
     the card's shell), because finished jobs outlive the file they came
     from.
   - 3.9 ✅ Workspace screen (finishes step 3): the drop-zone empty state
     (the WHOLE area clicks/drops — click loads the demo file, drop loads
     the real dropped file if any, see 3.10 — and since 3.18 the LOADED
     state accepts drops too; the empty state became the Welcome screen
     in 3.20), the loaded state as a CSS
     grid switched by the toolbar's layout presets
     (`useLayoutPreset`; the All and Video + Subs icons show the Timeline
     as a full-width lower bar; auto-placement + a spanning timeline row, no named
     areas). The toolbar's primary Run jobs button starts all planned runs
     through the Jobs screen's Run all action while staying in Workspace.
     It appears only when there are planned runs.
     Panel gaps are resize handles: drag sideways between columns
     or vertically above the Timeline, or focus a handle and use the arrow
     keys. The grid enforces the panel width minimums and 200px/120px minimums
     for the upper row and Timeline. Selecting a preset applies its default
     shares and visibility. Preview, Streams, Subtitles, and Timeline
     toggles independently show or hide panels without changing saved
     shares. Visible columns divide the available width proportionally,
     with the last column taking the remainder. A lone row fills the
     available height. Panels added outside the active preset start with
     proportions from All and their affected axis resizes are temporary.
     In "Restore the last layout" mode, completed resizes update
     `layout`, which contains only enabled panels with normalized
     `[width, height]` shares. The preset a
     file OPENS in comes from the "Default layout"
     setting (see 3.17). There is one screen-private wiring component per panel
     (`workspace-preview/-streams/-subtitles/-timeline`) so each subscribes
     only to its own state slice — playback ticks re-render the preview and
     timeline, never the grid. Actions live alongside their inputs in the
     relevant panels. `StreamListItem`/`PanelStreams` gate row actions on
     their callback props (the JobCard policy) — "Edit metadata" stays
     hidden until metadata editing exists — and `state/workspace.ts`'s
     `StreamFilter` was corrected to a TRUE mirror of `panel-streams`'
     (attachments have no chip; `all` is the only view revealing them). The
     e2e covers drop-zone load → subtitle-select auto-layout-switch → preset
     swap → "+ Add" staging (status bar) → close-file cleanup.
   - 3.10 ✅ **Real `<video>` element, tested ahead of ffmpeg (step 4).**
     Dropping a real file onto the Workspace's empty state (not clicking it,
     which loaded the demo file then — the OS picker since 5.9, the demo
     behind its own dev-only entry) backs an actual `<video>` element with
     the file's real bytes via a revocable `URL.createObjectURL`
     (`loadRealMedia` in `state/workspace.ts` — history: since 5.9 the file
     opens by OS path as `loadMediaPath`, and main streams it through the
     `take-media://` protocol; the blob URL is gone) — entirely
     browser-native, no
     ffmpeg/ffprobe involved, and deliberately no real streams/subtitles
     either yet (`streams`/`cuesByStream` stay empty; the Streams panel just
     shows its normal empty state). The existing playback-clock architecture
     (see "Playback position is a clock anchor" below) needed no redesign
     for this: play/pause/seek/frame-step/volume already only touch the
     clock/volume atoms on user action, so `WorkspacePreview` just commands
     the element from those same atoms — an effect keyed on the clock
     REFERENCE (not a tick) calls `video.play()`/`.pause()`/sets
     `.currentTime` — and feeds two facts back: the element's real duration
     (`loadedmetadata` → `reportVideoMetadata`, since no ffprobe ran) and
     drift correction from `timeupdate` (`syncVideoPosition`). The
     commanding effect tolerates drift only while PLAYING; a paused seek
     always applies exactly, because frame-stepping moves by less than the
     playing-tolerance (a 25fps step is 40ms) and a tolerant check would
     silently swallow it. Required loosening the renderer's CSP
     (`src/renderer/index.html`): `media-src` had no entry, so it fell back
     to `default-src 'self'` and silently blocked `blob:` video — the
     symptom was `loadedmetadata` never firing, not a CSP console error
     jumping out; fixed by adding `media-src 'self' blob:` (since 5.9:
     `media-src 'self' take-media:` — the protocol replaced the blob URL).
   - 3.11 ✅ **Real-file container/codec fixtures, committed** (`tests/assets/`
     — generated with local ffmpeg, itself NOT an app dependency; see roadmap
     4 for why the app never bundles it): `sample-h264.mp4`/`.mkv` (the app's
     two named containers), `sample-h265.mp4` (HEVC — inconsistent browser
     support elsewhere), `sample-vp9.webm`/`sample-av1.webm` (the codecs
     YouTube actually ships), and — with 5.6's probe (2026-09-25) —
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
   - 3.12 ✅ **Drop-zone file-type gate.** A dropped file that isn't a
     recognized video container (image, archive, document, …) is REJECTED
     (with a video LOADED, subtitle and audio files are the exception since
     6.1: they're added as streams)
     right in the workspace screen's drop handling (`useFileDrop` since
     3.18 — one hook shared by the empty-state zone and the loaded
     workspace; originally inside `WorkspaceDropZone`), before it ever
     reaches the loader —
     the workspace never flips into a "loaded" state for a file it can't
     play. The check is a client-side extension allowlist
     (`isVideoFileName`/`VIDEO_FILE_EXTENSIONS`, `@shared/utils/video-file`,
     unit-tested) — NOT authoritative (no ffprobe yet, roadmap step 4), just
     a pre-filter for the obviously-wrong cases; a wrongly-extensioned or
     undecodable file still only surfaces however the `<video>` element
     itself reports it (unhandled today — see Known TODOs if that needs a
     message too). Rejection shows the existing `ui/dialog` component
     (`useDialog`) naming the file — its first real usage outside its own
     story; the Known TODOs' unapplied-changes confirmation reuse the same component. Covered by
     `tests/e2e/video-playback.spec.ts`'s "rejecting non-video drops" suite.
   - 3.13 ✅ **`loadDemoMedia` gated to non-packaged runs — via `AppInfo`,
     NOT a build-time flag.** First attempt used `import.meta.env.DEV`
     (Vite's build-mode literal): clean in principle (inlined `false`/`true`
     per process, confirmed by inspecting `out/`), but WRONG for this app —
     `DEV` is `false` for ANY `vite build` output, which is exactly what
     `tests/e2e/*.spec.ts` launches (`electron .` against `out/`, per its own
     doc). Gating on it silently broke `app.spec.ts`'s entire second half
     (Streams/Subtitles/Timeline/Jobs-adjacent coverage all hinge on the
     demo file loading) — caught by actually running the e2e suite after
     the change, not by reasoning alone. Fixed by gating on
     `AppInfo.isPackaged` (`app.isPackaged`, a NEW field — see
     `src/shared/api/app.ts`) instead: main-process-only like every
     `AppInfo` field, so it needs the existing async `appApi.app.getInfo()`
     round trip (`readAppInfo()`, a new export of `state/app-info.ts` for
     non-component state code — `loadDemoMedia` awaits it, sharing the SAME
     cached fetch `useAppInfo()` does, no extra IPC call). Verified against
     three distinct runs: `false` for an unpacked `out/` launch (dev AND
     e2e), `true` for a real `electron-builder --dir` package — confirmed
     empirically, not just by API docs.
     **Trade-off, stated plainly:** unlike the build-time-flag attempt,
     `app.isPackaged` can't be known until the app actually runs, so Rollup
     can never prove the guarded code unreachable — `loadDemoMedia`'s body
     (mock data, the fixture's dynamic import AND the fixture asset itself)
     ships in every build, packaged installs included; only RUNNING it is
     blocked. Accepted deliberately: e2e coverage of the built app is worth
     far more than excluding ~86KB of inert data a real user's code path
     never reaches. If that trade ever needs revisiting, the fix is a
     separate concern from this one — don't re-reach for a build-time flag
     without re-checking it against `npm run build && npm run test:e2e`
     first.
   - 3.14 ✅ **The Jobs screen's mock seed jobs got the SAME gate.**
     `jobsAtom` (`state/jobs.ts`) used to initialize straight to `MOCK_JOBS`
     — a plain `atom(initialValue)` can't itself be async, so unlike
     `loadDemoMedia` (a function, gated at its own top) this needed
     restructuring: the atom now starts `[]`, and a module-level
     fire-and-forget `readAppInfo().then(...)` seeds `MOCK_JOBS` in ONLY
     when `!isPackaged` — same call, same rationale as 3.13 (SUPERSEDED in
     5.3: the seeds now live in main and reach the renderer through the jobs
     mirror; the gate is main's `app.isPackaged`, same fact — and GONE
     2026-09-26: 5.12 commit 3 deleted the seeds outright, since real runs
     on the demo path would only fail). The list is
     briefly empty on boot until that (fast, cached) check resolves; nothing
     downstream cared, e2e included (Playwright's assertions already poll/
     retry rather than checking instantly). Verified the same three ways as
     3.13 (dev, unpacked e2e build, a real `electron-builder --dir`
     package) — packaged shows the genuine "Nothing here yet" empty state,
     zero mock cards.
     **First-pass audit of everywhere else mock/debug data lives** (kept
     here, CORRECTED by 3.15 right below — the `stageAddStream` call was
     wrong): the fake job runner (`state/private/fake-job-runner.ts`, which
     simulates `pending→running→done` progress instead of real ffmpeg) is
     deliberately left UNGATED — it only ever runs against jobs already IN
     the queue, and once 3.15 closes the one remaining way to put a FAKE job
     there for a real user, the runner has nothing reachable left to fake-
     complete. It's a stand-in for a feature that doesn't exist yet at all
     (a real jobs backend, step 5) — gating it wouldn't make jobs actually
     run, and would only turn Run/Retry into a silent no-op for whatever
     legitimate jobs step 4/5 eventually lets a real user stage. Revisit
     once the real backend lands (the mock runner gets deleted outright,
     not gated) — DONE in 5.3: deleted along with the renderer-side seeds and
     factories; the seeds moved to main behind the same gate.
   - 3.15 ✅ **The mock `stageAddStream`/"+ Add" was gated too** (history,
     replaced by the native picker in 6.2).
     Asked "is there anywhere else?" a second time, traced every exported
     workspace/subtitle-editing action instead of pattern-matching on "looks
     like a seed," and found one real gap: `stageAddStream` (the Streams
     panel's "+ Add" button) stages `MOCK_EXTERNAL_SUBTITLE` — a FABRICATED
     file — and unlike `stageRemoveStream`/`extractStream`/
     cue staging and `exportCues` (all naturally unreachable for a real
     file, since `loadMediaPath` — `loadRealMedia` then — leaves
     `streams`/`cuesByStream` empty until ffprobe exists), "+ Add" is wired
     UNCONDITIONALLY — reachable the moment ANY file loads, mock or real. A real user could hit it, get a
     job for a file that was never theirs, and — if the fake runner weren't
     itself about to lose its only remaining input — watch it "complete."
     Fixed with the SAME `AppInfo.isPackaged` gate at the action itself
     (`state/workspace.ts`, defense in depth) AND by hiding the button
     (`WorkspaceStreams` passes `onAddStream` only once `isPackaged` is
     CONFIRMED `false`) — which needed `panel-streams.tsx` fixed too: its
     "+ Add" button rendered unconditionally regardless of whether
     `onAddStream` was passed, unlike the row actions
     (`onEditStream`/`onExtractStream`/`onRemoveStream`), which already
     hide correctly when omitted. Verified the same three ways as
     3.13/3.14 — packaged, the button is simply absent (checked with a REAL
     video file loaded, the exact scenario that made this reachable).
   - 3.16 ✅ **Undecodable-real-file `onError` — the Known TODO this section
     used to carry.** `WorkspacePreview`'s `<video>` now has an `onError`
     handler (real files only — never wired for the demo fixture, a
     committed, already-decode-tested asset) that shows a `ui/dialog`
     naming the file (`ui/code`, same copy style as the drop zone's
     "Unsupported file" — see 3.12), then CLOSES the file back to the empty
     state on dismissal, since nothing plays — regardless of HOW it's
     dismissed (OK, the X, Escape, backdrop). First built via the raw
     `Dialog` component, since `useDialog` had no hook for that "regardless
     of how" requirement (its `close` only ever did `setOpen(false)`).
     Rather than leave that one-off, `useDialog`/`UseDialogOptions`
     (`ui/dialog`) gained a genuinely reusable `onClose?: () => void`
     option — a side effect its `close` now always runs alongside
     `setOpen(false)`, so it fires for EVERY dismissal path, not just a
     named action's own `onClick` — and `WorkspacePreview` went back to the
     hook (`useDialog({ onClose: closeFile, ... })`). The two dialogs still
     on the Known TODOs list (unapplied-changes
     confirmation) can reuse this too if they turn out to need it. New
     fixture: `tests/assets/corrupted.mp4` (a truncated `sample-h264.mp4` —
     a real container header, no playable data — passes the extension gate
     but not real decode), covered by `tests/e2e/video-playback.spec.ts`'s
     "undecodable-but-correctly-extensioned file" suite (dialog appears
     naming the file; both the OK button and the dialog's own close button
     correctly close the file, not just the dialog) — unchanged by the
     `useDialog` refactor, re-run and still green.
   - 3.17 ✅ **Settings on disk via `electron-store` + the "Default layout"
     setting.** Pulled the decided "Settings backing" migration (formerly a
     Known TODO slated for step 4) forward, because the new setting's
     "Restore the last layout" choice needs a remembered value that survives
     restarts — and localStorage had every drawback that TODO listed. Shape,
     exactly as decided: main OWNS the store — `settings.json` in
     `app.getPath('userData')`, written atomically — behind a `settings` API
     namespace (`getAll` + `set`; contract `src/shared/api/settings.ts`,
     handlers `src/main/api/settings.ts`), and the renderer's
     `state/settings.ts` is a write-through cache: ONE `settingsAtom` holding
     the whole object, per-key derived views behind the UNCHANGED
     `useSetting`/`readSetting`/`useThemeClass` surface (plus `writeSetting`
     for non-React state code), each write updating the cache synchronously
     and persisting in the background (a failed write logs, and the
     in-memory value stands for the session). `loadSettings()` seeds the
     cache and `main.tsx` AWAITS it (top-level `await`) before the first
     render — that one IPC round trip replaces `atomWithStorage`'s
     `getOnInit`, so the stored theme is in place for the first paint, no
     light-then-dark flash. Nothing migrates the old `localStorage` entries:
     the app has never shipped, so they were dev-only.
     **Validation is ours, not the store's.** The contract carries a runtime
     guard per key (`isSettingValue`, unit-tested — the `AppSettings` types
     plus the product bounds: `MIN_JUMP_SPAN`, which the Playback inputs now
     import for their `min`, and a whole number of parallel jobs): `set`
     rejects an unknown key or invalid value (IPC arguments are untrusted),
     and `getAll` runs `sanitizeSettings` over the file — missing/invalid
     values fall back to their default, unknown keys are dropped — healing
     the file when anything changed, so a hand-edited or outdated
     `settings.json` degrades to defaults instead of breaking the UI.
     `electron-store`'s own ajv `schema` option was deliberately NOT used:
     it THROWS at construction for an invalid file (a dead app on startup)
     where we want defaults; `clearInvalidConfig` covers the one case it
     does handle gracefully (unparseable JSON → start over).
     **Bundling — the old TODO's premise was wrong.** electron-vite does NOT
     bundle main's `dependencies`: `build.externalizeDeps` (default `true`)
     externalizes every package.json dependency, and main is emitted as
     CommonJS — so the bundle did `require('electron-store')`, an ESM-only
     package, and Node's `require(esm)` handed back a module namespace that
     broke the default import at runtime (`Store is not a constructor`:
     every e2e test red, the app never rendering, since `loadSettings()`
     gates the first render — caught by running the suite, not by
     typecheck/lint, which were green). Fixed in `electron.vite.config.ts`:
     the main section's `build.externalizeDeps.exclude` lists
     `electron-store`, so it and its ESM-only dependency tree (`conf`, …)
     are bundled into `out/main` like a devDependency would be, and the
     import stays a plain synchronous `import Store from 'electron-store'`.
     RULE: an ESM-only runtime dependency of main goes on that `exclude`
     list (or is loaded via dynamic `import()`) — never a bare default
     import of an externalized package.
     **The setting** (`defaultLayout`, Settings → Appearance, a `Select`):
     `Restore the last layout` | `All` | `Video + Subs` | `Video + Streams`
     — the preset labels come from `LAYOUT_PRESET_LABELS`
     (`@shared/constants`), shared with the toolbar so both name a preset
     identically. Default `streams` (the previous hardcoded behavior). Named
     "Default" rather than "Initial" because it governs NEW media only: the
     session restore decided in Known TODOs ("On start") takes precedence
     over it.
     `layout` is a second persisted key, REMEMBERED STATE rather than a
     preference (no settings row): `setLayoutPreset` (`state/workspace.ts`)
     writes it on every layout change — the toolbar buttons AND the
     select-a-subtitle auto-switch, since "last" means the last one SHOWING —
     while `resetWorkspace` seeds the layout on EVERY file load from
     `defaultWorkspaceLayout()` (`last` → `layout`, else the fixed preset)
     WITHOUT writing it back (a seed isn't a choice). So a fixed preset
     re-applies on each file open, within a session too (the natural
     generalization of the old `'streams'` reset), while `last` simply keeps
     whatever was showing — across restarts included. The contract defines
     preset names, panel keys, and preset values. Older stored preset names
     and saved proportions are migrated into the single layout object.
     **Tests.** Settings now persist across e2e RUNS too (and `npm run dev`
     shares the same default user-data dir), so every `electron.launch`
     passes `--user-data-dir=<fresh temp dir>` (`tests/e2e/launch.ts`, in
     `<temp>/take-media-tool/e2e/` since 2026-10-05 — see Conventions,
     Temporary files" —
     verified empirically that Electron honors the switch for
     `app.getPath('userData')`); the new `app.spec.ts` test relaunches the
     SAME dir to prove theme + default layout survive a restart, that a
     toolbar switch is remembered as the last layout across that restart,
     and that `settings.json` on disk holds exactly those values.
     `tests/unit/settings.test.ts` covers the guards and the sanitizer.
   - 3.18 ✅ **Drop anywhere + the "discard unsaved changes?" confirmation
     (closes the Known TODO that carried it).** The Workspace accepts a
     dropped file in BOTH states — consistent with the top bar's
     `Open media…`, which was always available: the loaded state keeps its
     panels rendered, takes the drop over the whole screen, and shows a
     "Drop to open" overlay aligned with the grid's outer panel edges below
     the layout toolbar while a FILE drag hovers it (only drags carrying
     files count; the highlight follows an enter/leave depth counter, since
     every child fires its own pair). One hook gates both states —
     `useFileDrop` (`screens/workspace-screen/private/`), owning the
     extension gate + the "Unsupported file" dialog that used to live inside
     `WorkspaceDropZone` (now presentational) — and every accepted file,
     like the button, goes through ONE state entry point: `openMedia(path?)`
     in `state/workspace.ts` (path-based since 5.9 — a drop's `File` is
     resolved to its OS path by `openDroppedFile` first, the OS picker's pick
     arrives through `pickAndOpenMedia`, and the dev-only demo has its own
     `openDemoMedia()`/`open-demo` request); `closeFile()` is its
     counterpart. Both route through
     `requestMedia`: performed at once when nothing can be lost, otherwise
     parked in `pendingMediaRequestAtom` (a `MediaRequest`, `open` | `close`)
     for the app shell to render as the ONE `DiscardChangesDialog`
     (`components/shared`, props-only, with a story) via
     `usePendingMediaRequest()` — so a future `⌘/Ctrl+O` arriving over IPC
     gets the confirmation for free. "Unsaved changes" = staged stream
     changes (pending/queued add/remove jobs for the file) OR unapplied cue
     edits on ANY stream (`hasAnyCueEditsAtom`, deliberately broader than
     the editor's own edited-stream check). Confirming = unload + proceed:
     `resetWorkspace` now discards the file's staged jobs itself
     (`discardStagedJobs`), so every path — open over, close, reopen the
     SAME file (a deliberate "start over") — behaves identically; running
     jobs finish as history and finished ones are never swept (the user
     clears them). Cancel — or Escape/backdrop/X — changes nothing. Order
     of checks: extension gate first, so an unsupported drop never asks
     about discarding. `loadDemoMedia`/`loadMediaPath` are module-private
     now — nothing can bypass the flow (before, `Open media…` over a loaded
     file silently replaced it and orphaned its staged jobs in the queue).
     **Run cards name their source file** (since 5.12 commit 2 the RUN
     card's header renders `ui/file-info` for `run.source`; before,
     `JobCard`'s shell did for `job.source` — uniformly, never the per-type
     bodies)
     precisely because finished jobs outlive the file they came from.
     **Stray drops no longer navigate.** Chromium loads a dropped file AS
     the page when nothing handles the drop — before, that was prevented
     only inside the empty-state button. The shell now swallows unhandled
     `dragover`/`drop` at the document level (skipping events the Workspace
     already `preventDefault`ed; "not allowed" cursor elsewhere), and main
     denies `will-navigate` to any other URL as the backstop (same-URL
     passes, for a dev-server full reload). The playback-error dialog
     (3.16) still calls `closeFile` — a real file can't have unsaved
     changes yet, so it closes at once; revisit if ffprobe-backed real
     files (step 5) make edits possible there. **Accepted consequence
     (owner decision):** decodability is only discovered by the preview's
     `<video>` AFTER the swap, so dropping an undecodable file over a loaded
     one unloads the loaded one too — but never its unsaved work, since the
     confirmation ran first, and with nothing unsaved the loss is a re-drop
     away. Deliberately NOT pre-probing the new file before the swap (a
     detached `preload="metadata"` `<video>` with a timeout could, and
     ffprobe later); the extension gate stays in `useFileDrop`, the runtime
     check stays in the preview. **Tests:** the e2e drop
     helpers moved to `tests/e2e/drop.ts` (the target may be any element
     INSIDE a drop target, since events bubble; fires `dragenter` then
     `drop` like a real drag), and the eslint Playwright allowance widened
     from `*.spec.ts` to `tests/e2e/**`; the new `app.spec.ts` test walks
     close-cancel, an unsupported drop, the highlight, drop-confirm (both
     files named; staged job gone; the finished card still naming
     `sample.mkv`), an unconfirmed replacement, and close-confirm.
   - 3.19 ✅ **Named: the app is "Take" (竹) and has an icon.** `productName`
     went from the placeholder "Media Tool App" to `Take` (package name
     `take`, appId `com.danikaze.take`; the Windows/Linux executable names
     now default from it — `Take.exe`, `take`), and the `▚` placeholder glyph
     gave way to the real mark: a clapperboard whose clapstick is a bamboo
     culm — a film take, and 竹 is a segmented stalk the way a timeline is
     cut into cues. ONE master SVG, three cuts (the About tile, the top bar's
     `AppLogoIcon`, the OS icon rendered by `npm run icon:render`) — the
     asset pipeline is in "App identity & build info". Renaming again stays a
     one-key change plus the e2e literal (the `take:` IPC channel prefix is
     deliberately NOT part of it — see roadmap 5.2). Dev-only side effect of the package
     rename: `app.getPath('userData')` derives from it in dev, so persisted
     dev settings start fresh once (`…/Application Support/take`). The UI
     accent then followed the icon: the blue `--color-accent` family became
     the bamboo green (tokens only — no component changed).
   - 3.20 ✅ **Welcome and recent files.** The Workspace nav entry shows
     Welcome when there is no open file. Its heading pairs the full-color
     app icon with `productName`. It accepts video drops and offers the
     native file picker and the dev-only demo entry. Main remembers
     successfully opened media paths in `settings.json`, newest first, with reopening moving the
     path to the top. `media.listRecent` checks each remembered path when
     Welcome opens and when the window regains focus. Available entries
     reopen through the usual workspace action. Missing files stay in the
     list with dimmed, struck-through text and a disabled row. Entries are
     numbered from 1 in a separate column, with paths aligned under filenames.
     The recent files list scrolls within Welcome, with its heading and open area fixed.
     Settings →
     Files & output → Recent files defaults to 10. It accepts whole numbers
     starting at zero, saves on Enter or blur, and prunes the saved history
     to the new limit. Zero disables history.
     The same section's **On startup** dropdown defaults to **Resume open
     file** and also offers **Welcome screen**. Main records the open media
     path in `resumeFilePath`, independently of recent-file history, and
     clears it when the file is closed. Quitting with a file open preserves
     it. The renderer calls `media.restoreOnStartup` before its first render
     and probes a restored file in the background. Starting on Welcome
     clears the resume path. When the saved file has disappeared, main logs
     at info level and clears the path, and startup shows Welcome without a
     dialog.
     When binary resolution reports missing ffmpeg or ffprobe, Welcome replaces
     its drop area with a warning naming the unavailable tools and a button
     that opens the FFmpeg installer. Welcome ignores file drops in that state.
4. ⏳ ffmpeg availability & invocation (design DECIDED — replaces the earlier
   "bundle via extraResources" idea: binaries are RESOLVED at runtime, never
   shipped in the installers, so the app never distributes ffmpeg — GPL
   conveyance stays with the builder/user, and GPL full-codec builds are fine
   since we spawn a separate process, never link). Take selects a complete
   pair from either the system or its own download. System detection and
   manual path selection only read and probe local binaries. The managed
   installer queries providers live and changes files only under Take's
   user-data directory.
   - 4.1 ✅ **Settings → FFmpeg** shows separately detected system versions,
     any manually picked system paths, and Take's managed versions. The
     source dropdown selects the pair the app uses. An incomplete pair is
     unavailable. **Detect again** refreshes system availability. System
     installs are auto-detected best-effort
     by `detectSystem` (`src/main/binaries`): the platform's known install
     directories (macOS `/opt/homebrew/bin`, `/usr/local/bin`,
     `/opt/local/bin`; Linux `/usr/bin`, `/usr/local/bin`, `/snap/bin`;
     Windows the winget/scoop/Chocolatey shim folders plus `where.exe` —
     Windows GUI apps DO see the user PATH), then, for a binary still not
     found on macOS/Linux, the LOGIN shell's own `command -v` (`$SHELL -lc`,
     5 s timeout: a GUI app inherits launchd's minimal PATH, and `-l`
     sources `.zprofile`/`.bash_profile`, where Homebrew's `shellenv` lives;
     `.zshrc`-only PATH additions are deliberately missed — interactive
     files may prompt or hang without a TTY — the picker covers those).
     Every candidate is PROBED, so a result is a binary that runs and
     identifies itself as the one asked for (a directory's `ffprobe` never
     passes as `ffmpeg`); candidates come back WITH their versions, best
     location first, and a found path is kept as found
     (`/opt/homebrew/bin/ffmpeg`, a symlink — never its Cellar realpath,
     which changes on every brew upgrade). Auto-detection prefers a pair
     from the same directory when available. **Use existing tools** opens
     a native file picker for each binary and saves both after validation
     as an explicit system selection. **Use detected system tools** removes
     that override when a complete detected pair is available.
   - 4.2 ✅ **Managed download** goes to `app.getPath('userData')/bin/…`,
     alongside `settings.json`, under a platform and architecture subfolder.
     `FfmpegInstallDialog` is a floating modal with a horizontal indicator
     of four numbered circles. The panel keeps the same size across steps,
     fits within the window, and scrolls the step content above the fixed
     action row. It renders a separate component per step:
     1. **Fetching data.** Show “Retrieving latest versions” with a spinner.
        Query Gyan and BtbN on Windows, BtbN and Martin Riedl on Linux, and
        Martin Riedl on macOS. Match the running app's OS and architecture.
     2. **Version selection.** Show the provider, build flavor, and version
        for each compatible result, and indicate provider lookup failures.
        Main logs each provider lookup and the versions it returned. Failed
        lookups and rejected metadata include request URLs, HTTP status
        codes, and network causes when available.
        Gyan's stable redirect resolves the current tag, independent of
        nightly releases in the same GitHub repository. BtbN supplies stable
        release branch builds (ZIP on Windows, tar.xz on Linux). Martin Riedl
        supplies separate ZIPs for the matching release versions.
        Preselect the newest stable release by numeric version, preferring
        Gyan on a tie. Make the source URL and expected SHA-256 available
        before the user confirms **Download and install**. A newer build
        can be installed as soon as it is available from the provider. If
        Take supplies a list of tested builds, label only exact matches
        **Verified by Take** and keep those builds selectable for recovery.
        With a working managed pair, show the installed build banner above
        the catalog and group downloads into newer, same, and older releases.
        Compare the numeric release and ignore provider suffixes. Preselect
        a newer release when available. Reinstalling or choosing an older
        release requires selecting it explicitly.
     3. **Download.** Report combined bytes downloaded against the total when
        all archive sizes are known, and show indeterminate progress otherwise.
        Main logs archive download starts, final byte counts or failures,
        checksum verification, extraction, executable validation, and
        registration or cancellation.
        Keep verification, extraction, and installation in this step.
        Verify each archive against the expected SHA-256 from the provider's
        release metadata, or Take's recorded hash for a Take-verified build,
        before extraction. Set execute permissions on macOS and Linux. Stage
        and probe both executables from the same build, then save the
        managed paths together. **Install and use** in setup selects the
        managed pair after successful validation. **Install…** or **Check
        for updates…** in Settings preserves the source choice. Cancellation
        and installation errors preserve the prior configuration.
     4. **Result.** Keep the dialog open on success until the user clicks
        **Done**. On failure, show the error and offer **Retry** for the same
        build or **Back** to version selection.
        If a failure suggests an incompatibility with the managed build, offer
        a Take-verified build when available, or an earlier stable release
        listed by the provider. The user chooses whether to switch.
        **Automatically check for FFmpeg updates** offers Never, On startup,
        Every 7 days (default), and Monthly. Take checks in the background
        for an installed managed pair. Weekly checks use elapsed time, and
        monthly checks use the local calendar. Successful manual and automatic
        lookups store the timestamp and newest known compatible release in
        `ffmpegUpdateCheck`. A failed lookup leaves that record intact.
        An available update is shown in Settings and in the status bar while
        the managed pair is active. Both controls open the installer for
        review and confirmation.
   - 4.3 ✅ **FFmpeg configuration.** Main owns `ffmpegConfiguration` in
     `AppSettings`. It stores the source choice, both managed paths,
     any explicit system paths, and the identity of the last usable
     selected system pair (paths and probed versions). The old
     `ffmpegPath`/`ffprobePath` fields are migration inputs. Main probes
     binaries with `-version` and keeps the active pair and both
     installation statuses in its resolver snapshot.
   - 4.4 **Scope: ONE set from day one** (REVISED 2026-09 from "`ffmpeg`
     first" — decision (3) above: `BINARY_NAMES = ['ffmpeg', 'ffprobe']`,
     and every type, setting, status entry and detection result is per
     binary; structured stream probing needs ffprobe as soon as the real
     media API lands, so there was nothing to gain by staging it).
   - 4.5 ✅ (first slice) **`ffmpeg` API namespace** (`src/shared/api/ffmpeg.ts`,
     `src/main/api/ffmpeg.ts`): `getStatus()` — the per-binary snapshot
     `{ source: 'configured' | 'detected' | 'none', path?, version?, error? }`
     (`FfmpegStatus`), awaiting the launch resolution so it is never a
     placeholder; `getResolution()` — the active pair, source preference,
     managed pair, configured system pair, detected system pair, and the
     startup notice flag; `selectSource()` — validates the chosen pair
     before saving the preference; `detectSystem()` — re-detects and re-resolves (so "Detect
     again" is the one refresh action), returning the candidates;
     `setPaths(paths)` — probe-validated with a RESULT UNION
     (`SetPathsResult`, 5.6's rule): every non-empty path is probed first
     (`BinaryError.kind` ∈ `missing` | `not-executable` | `not-ffmpeg` |
     `wrong-binary` — the other binary of the pair — | `timeout`), NOTHING
     is stored unless all pass, `''` returns a binary to auto-detection, a
     non-absolute path throws (contract violation). The push event
     `ffmpeg.statusChanged` — the first outside `jobs` — carries the FULL
     snapshot. The resolver is created in `registerAppApi()` so resolution
     starts before the first IPC call. `AppInfo.ffmpegVersion` — the field
     the original design derived from this resolution — was REMOVED instead
     (owner decision 2026-09): the About screen's build block lists what
     THIS build ships, a runtime-resolved, user-changeable binary isn't
     that, and a fetch-once `getInfo` field would have gone stale the moment
     the user configured a path; Settings → FFmpeg is the binaries' one
     home, and `AppInfo` keeps only `isPackaged`.
     The installer adds `listBuilds`, `installBuild`, `cancelInstall`,
     and `chooseExisting`. Main retains the download metadata and the
     renderer selects by build ID. `ffmpeg.installProgress` carries a
     snapshot of the phase and aggregate byte counts. The run card offers
     to choose an earlier release for likely managed-build incompatibilities.
     A Take-curated list remains optional and has no entries yet.
   - 4.6 ✅ **Startup and setup.** Take waits for FFmpeg resolution before
     attempting to resume media. A system pair that changed since last
     use is logged at info level and brings up Welcome with the new
     versions, preserving the file to resume and remembering the newly
     detected pair for the next launch. When a previously working manual
     system pair is missing and a detected pair exists, Take uses the
     detected system pair and follows the same startup flow. An
     unavailable selected pair opens Welcome and the setup dialog.
     Media work requires a complete selected pair. Setup offers available
     pairs independently of the live download catalog. Welcome and the
     status-bar warning can reopen setup, and Streams links to
     Settings → FFmpeg if tools become unavailable with a file open.
   - 4.7 ✅ **Prerequisite already landed (3.17): settings live on disk** in
     main's `electron-store` file, so the configured ffmpeg path becomes just
     another `AppSettings` key that main reads directly — no renderer round
     trip.
5. ⏳ **Real application API — ffmpeg library, job service, `jobs`/`media`/`dialogs`
   namespaces (design DECIDED 2026-09; implement in the order of 5.11).** Main OWNS
   the jobs; the renderer mirrors them. The mock domains graduate to real backing
   with their hook surfaces unchanged (see "State management").
   - 5.1 **Four layers in main, dependency direction strictly `api/` → `jobs/` →
     `binaries/` → `ffmpeg/`** (`binaries/` joined with step 4's resolver
     core — see its own bullet below A).
     - **A. `src/main/ffmpeg/` — the typed ffmpeg/ffprobe library.** `index.ts`
       exports ONE function per feature the app needs (never a general ffmpeg
       surface), each with CONCRETE input/result types — no generics here,
       nothing in this layer is parameterized by "which operation". Queries:
       `probeMedia`, `readSubtitleStream`, `probeBinaryVersion` —
       `(binaries, input, { signal }) → Promise<Result>` (✅ `probeBinaryVersion(path, { signal })`
       landed with step 4's resolver core: runs `-version`, reads the
       `ffmpeg version X`/`ffprobe version X` banner off stdout AND stderr
       (older builds printed it there) — `parseVersionBanner` is pure — and
       returns a `BinaryVersionResult` union: the binary's NAME and version,
       or a `BinaryError` mapped from the runner's kinds (`binary-missing` →
       `missing`, `spawn` → `not-executable`, `exit`/no banner →
       `not-ffmpeg`, `timeout` → `timeout`); a cancellation rethrows; 5 s
       `PROBE_TIMEOUT`). THE operation (✅ 2026-09-25, runner commit 1 of
       5.12): `executeRun(binaries, plan, { signal, onProgress, onLog }) →
Promise<ExecuteRunResult>` over a `RunPlan` (`run-plan.ts` — ONE
       ffmpeg invocation as data: the `source` with its `duration` for the
       percentage and its probe-listed `streamCount` for an edited output's
       added-stream tags, the extra `inputs`, the `outputs` — `extract`
       (one source stream, `codec` `copy` | `srt`) and `edited` (the source
       minus `removedStreams` and data streams, plus `addedStreams` with
       `language`/`title` tags and an optional text encoder per mapped addition)
       — and the `overwrite` consent, `-y` vs `-n`, global as ffmpeg's flag
       is). Layer B's compiler (5.12) produces the plan; nothing in the
       function is parameterized by "which job", so the one-function-per-
       feature rule holds at the level of the output kinds. Result union:
       `{ outputs: JobOutput[] }` (each output stat-ed after the run) or a
       `JobError`; an abort throws `cancelled` after the cleanup. Two
       guards the exit code doesn't give — VERIFIED on ffmpeg 9.0.1: `-n`
       on an existing output prints "already exists. Exiting." and exits 0,
       leaving the other outputs unwritten — so the operation refuses an
       existing output ITSELF when the plan carries no consent
       (`output-exists`, a new `JobErrorKind`) and, after a zero exit,
       fails when an output is missing (`exit` with code 0). Partial-output
       cleanup (5.8) is decided by BEFORE/AFTER snapshots (size + mtime),
       not by consent: a failed or cancelled run deletes the outputs it
       created or rewrote (`-y` truncates), and leaves an existing file it
       never opened — a refused `-n` output, a failure before opening —
       untouched. An output naming the source or an input THROWS (a plan
       the compiler must never produce: `-y` would truncate the file being
       read). Progress: `-progress pipe:1` on stdout, parsed per block;
       percent = `out_time` over `source.duration` (100 on `progress=end`
       whatever the last out time — a subtitle track ends before the
       media), no percent without a duration (indeterminate bar). Log:
       every stderr line through `onLog`, progress never among them
       (`-nostats` drops the redraw line). `RUN_PLUMBING_ARGS`
       (`-hide_banner -nostats -loglevel info -progress pipe:1`) are
       prepended at spawn and kept OUT of the displayed command.
       `private/` holds the UNTYPED runner (`spawn-binary.ts` ✅:
       `spawnBinary(binary, args, { signal, timeout, onStdout, onStderr })` —
       `spawn` with an args ARRAY, never `exec`/a shell string (file names
       with spaces/`$`, `maxBuffer`, and no streaming); `windowsHide: true`;
       stdin piped for the graceful `q`, so NO `-nostdin` — under the
       `gracefulStop` option an abort writes `q\n` and only SIGKILLs a child
       still alive after that grace (`CANCEL_GRACE_TIMEOUT`, 3 s; the
       queries keep the immediate kill); resolves on exit 0 and otherwise
       rejects an `FfmpegError`; lines through `readline` over utf8-decoded
       streams — multibyte-safe across chunks, splitting on a bare `\r` too,
       which `-stats` uses to redraw — with the stderr tail bounded to
       `STDERR_TAIL_LINES`; the `close` promise is hand-rolled because
       `events.once(child, 'close')` would reject on the spawn `error` event
       it needs to classify. Exported from `index.ts` ONLY so
       `tests/unit/ffmpeg` can drive it with a fake binary — the layer's one
       non-feature export, nothing outside the folder calls it), the pure parsers (`parse-progress.ts` ✅:
       `createProgressParser()` folds `-progress pipe:1` key=value lines
       into one `ProgressBlock` per `progress=continue|end` line —
       `outTime` from `out_time_us`, else `out_time_ms` (MICROSECONDS too,
       misnamed in every ffmpeg), else the `out_time` clock; `totalSize`;
       `speed` (`N/A` and the negative garbage before the first packet drop
       to `undefined`) — and `parse-probe.ts` for
       `ffprobe -print_format json -show_format -show_streams`: fraction frame
       rates like `24000/1001`, tags, dispositions), the pure arg builder
       `build-run-args.ts` ✅ (`buildRunArgs(plan)` → the ESSENTIAL args:
       the consent flag, `-i` source then the extra inputs, then each
       output's positional block — an extract is `-map 0:N` + `-c copy` or
       `-c:s srt` + path; an edited output is `-map 0 -map -0:d`, a `-map
-0:N` per removal, a `-map k:j` per added stream, `-c copy` with
       `-c:<output index>` overrides for new text subtitles, then the added
       streams' `-metadata:s:<output index>`
       tags, the index being kept streams + position — all VERIFIED against
       the real ffmpeg, including that a negative data map on a file without
       data streams is accepted), `format-command.ts` ✅ (`formatCommand(args)`
       → `ffmpeg` by NAME + the args, POSIX-quoted only where a space or a
       shell character needs it — display only, never executed, never
       shell-parsed) and `ffmpeg-error.ts` ✅ (the typed error the runner throws:
       `kind` ∈ `binary-missing` — spawn `ENOENT` arrives as the child's `error`
       EVENT, not an exit code — | `spawn` (`EACCES`: a non-executable file or
       a directory) | `exit` (non-zero code + stderr tail) | `cancelled` |
       `timeout`). RULES: no `electron` import, no ids, no settings reads, no
       knowledge of jobs; the binary paths ALWAYS arrive as a parameter
       (`{ ffmpeg, ffprobe }`), so every function is stateless. stderr is decoded
       through a `StringDecoder`/`readline` (chunks split lines AND multibyte
       characters). Cancellation: `child.kill()` is `TerminateProcess` on
       Windows (no signals), so the cross-platform graceful stop is writing
       `q\n` to stdin with a `SIGKILL` fallback after a timeout; VERIFIED:
       ffmpeg finishes the trailers and exits 0 after a `q`, so the abort
       flag decides the outcome — `cancelled`, never `exit`, whatever the
       code. Unit-tested
       under vitest: the parsers/builders against committed fixture output
       (`tests/fixtures/` — ffprobe JSON of the `tests/assets` files, captured
       `-progress` blocks), the runner against `process.execPath -e "…"` as a
       fake binary that prints, sleeps and exits with a chosen code (✅
       `tests/unit/ffmpeg/`: the runner's every outcome — exit codes and the
       tail, ENOENT/EACCES, timeout, abort, a multibyte character split
       across two writes, a bare `\r`, the graceful `q` and its kill
       fallback — and the probe against
       `process.execPath` (`node -version` is a bad option: exit 9 →
       `not-ffmpeg`) plus `#!/bin/sh` fakes from
       `tests/unit/helpers/fake-binary.ts`, skipped on Windows; the progress
       parser against `tests/fixtures/progress/sample-multitrack.mkv.progress`
       — ONE real capture of an extraction under `-re`, committed by hand
       and NOT re-captured by `fixtures:capture`, since speeds and sizes
       change on every run — and `executeRun` against `createFakeFfmpeg`
       fakes that echo their args, replay that stream, write whatever
       argument sits under the output directory and exit as told: done
       with sizes and percentages, no percentage without a duration, the
       `-n` refusal before spawning, consent, the stderr-tail excerpt with
       the partial deleted, an untouched existing file kept, exit 0
       without the output, and a cooperative fake that waits for the `q`).
     - **`src/main/binaries/` — the binary resolver (stateful, `electron`-free;
       landed 2026-09 with step 4's resolver core).** `createBinaryResolver({
readPaths, writePaths, probe?, detect? })` → `current()` (awaits the
       in-flight resolution, so the answer is never the placeholder),
       `resolve()` (a pass is QUEUED after any in-flight one, so a call made
       right after a settings write always sees the write), `detect()` (one
       detection pass, then a resolve WITH it — never two detections),
       `setPaths()` (probe first, write only when every path passed, then
       resolve) and `on('changed')`, which fires only when the snapshot
       actually differs. Plus `detectSystem` with its pure
       `systemBinaryDirectories(platform, env)`/`parseShellLookup` (see
       roadmap 4.1 a). Settings access is INJECTED by `src/main/api/ffmpeg.ts`
       (main's `src/main/settings` module) — and so will the managed folder
       be — which is what keeps it `electron`-free; B will ask it for the
       paths right before each run (4.3's re-probe-before-each-job). Unit
       tests: `tests/unit/binaries/` — table-driven fake probes and
       detection for the resolver (configured / rotted / wrong-binary /
       auto / none / no-write-on-failure / the mid-flight queue), and
       `detectSystem` against a temp dir of fake binaries with an injected
       probe (directory order, dedupe, non-executables skipped, the other
       binary's banner dropped).
     - **B. `src/main/jobs/` — the job service (stateful, `electron`-free).** Owns
       the job list + state machine (`pending → queued → running → done|failed`;
       cancel → `pending`), id generation (`crypto.randomUUID()` — ids must stay
       unique across restarts for the `session.json` restore, so never a
       counter; no nanoid needed), the registry of RUNS (one `AbortController`
       each — `cancel(id)` is `controller.abort()`; cancelling an id that just
       finished is a no-op), admission against `maxParallelJobs` (read from
       main's store directly — `src/main/settings`, split out of
       `api/settings.ts` with step 4's resolver core), promotion of queued jobs, the compile
       step (5.4), the fan-out of a run's progress onto its jobs' snapshots
       (coalesced to a few updates/second; a BOUNDED log tail per job — a
       two-hour remux prints thousands of lines), the planning check (5.5), the
       quit drain (5.8), later the `session.json` persistence. Asks the binary
       resolver for the paths right before each run (4.3's
       re-probe-before-each-job, for free). Notifies through a tiny in-process
       emitter — `changed(job)` / `removed(id)` (`createEmitter`,
       `@shared/utils/emitter` — hoisted out of `jobs/private` when the
       binary resolver needed the same thing). Separate from A because A is
       stateless functions over a binary and B is stateful bookkeeping;
       separate from C because `api/*.ts` import `electron` (vitest can't load
       them) and THIS is where the logic worth testing lives (admission,
       promotion, compilation, cancel races, the planning check). Also home of
       the output-name derivation the renderer's `job-factories.ts` used to
       mock (deleted in 5.3).
       ✅ **Landed 2026-09 in its FIRST shape** (`createJobManager` in
       `src/main/jobs`; `private/` = `job-manager.ts`, `output-path.ts`, a
       tiny typed `emitter.ts`; 18 unit tests in `tests/unit/jobs/`): the
       list and its transitions ONLY — `list`/`create`/`run`/`runAll`/
       `cancel`/`discard`/`dismissDone`/`on('changed' | 'removed')` — plus an
       `initialJobs` option (a restored `queued`/`running` job comes back
       `pending`) and an injectable `newId`. Owner decisions that trimmed it:
       NO executor or process yet (HISTORY — see the execution wiring
       below) — a job set to run stayed `running` until cancelled, nothing
       reached `done`/`failed` by itself, `command` stayed unset;
       the queue is SERIAL — one run at a time, `maxParallelJobs` ignored —
       because parallelism brings dependencies between jobs and is a later
       improvement (so the "Max parallel jobs" settings row hides in the
       mirror step, its key kept). The 5.4 grouping IS enforced already
       (twenty pure lines, and the mirror's cancel behavior must not change
       later): a run's group is the job plus its WAITING (pending/failed)
       structural siblings on the same source `path`; siblings already
       queued/running keep their own run. Still deferred: the planning
       check (5.5) and the conflict result union. Wired to the renderer in
       5.3 (adapter `src/main/api/jobs.ts`, mirror `state/jobs.ts`).
       ✅ **Execution wiring landed 2026-09-26 (5.12 commit 3, pulled AHEAD
       of commit 2 by owner decision — a working runner first, the grouping
       on top).** `createJobManager` takes a REQUIRED `binaries` resolver
       (asked right before EACH run — 4.3's re-probe-before-each-job;
       `undefined` fails the run with `binary-missing` and
       `NO_FFMPEG_EXCERPT`, never spawning), an injectable `execute` (layer
       A's `executeRun` by default; the tests inject a controllable fake
       that hangs until settled, so "stays running until cancelled" is now
       the fake's behavior) and `now`. A run that becomes `running` (Run
       now, or a promotion) is REGISTERED — `activeRuns`: one
       `AbortController` plus its settle promise per run id — and
       executed: `planRun` (`private/plan-run.ts`, pure, the compiler's
       seed: every structural job on the source folds into ONE `edited`
       output — a removal per remove-stream job, an added input per
       add-stream job, with language inferred when available and text
       encoding selected for the output container — and every extract job is an output of
       its own, `srt` for a text subtitle, `copy` otherwise, a bitmap
       subtitle THROWS; no consent yet) → `buildRunArgs` → the jobs get
       their `command` (`formatCommand`) → `execute` with the signal.
       Fan-out is COALESCED (`createRunUpdates`: the latest progress and
       the last `LOG_TAIL_LINES` = 200 log lines, applied together every
       `RUN_UPDATE_INTERVAL` = 250 ms and flushed once more before the
       final patch). Completion patches ONLY the jobs still `running`
       under that run id (`patchRun`): `done` with each job's `result` (its
       output path + the size the operation stat-ed) and `elapsed`, or
       `failed` with the `JobError` — a plan that can't be built, a crash
       of the operation and the operation's own failures all land here —
       then `promote()`. `cancel` aborts the controller before its
       transitions (the operation's graceful `q`, the partial outputs
       deleted), and the run's late settle finds no `running` job under
       its id, so the cancel → re-run race is a no-op by construction (a
       re-run is a NEW run id). `hasActiveRuns()` + `drain()` are the quit
       drain (5.8): the adapter's `registerJobsQuitDrain` (installed by
       `registerAppApi`) holds the first `before-quit` while runs execute —
       windows hidden at once, every run aborted, their CANCELLATION
       awaited (milliseconds) — then quits again behind a flag; every
       `before-quit` DURING the drain is held too, since the audio proxies
       hold quit for their cleanup as well (5.6's fourth slice) and
       whichever finishes first re-issues the quit under the other. The adapter
       also refuses a job whose source (or added file) path isn't absolute,
       and seeds NOTHING any more: `mock-jobs.ts`/`MOCK_JOBS` are deleted
       (a run on the demo path would only fail, and the seeded e2e flows
       went with them). `FileDescriptor.streamCount` is new (the probe
       fills it: `streams.length`, data streams excluded) — what an edited
       output's added-stream tags index by (`RunSource.streamCount`); the
       demo's mock file has none. Unit tests (`tests/unit/jobs/`): the plan
       builder, and the manager's execution — the command and plan a run
       gets, coalescing under fake timers, the bounded tail,
       `binary-missing`, an unplannable run, the operation's failure with
       the log kept, a structural run's shared command and per-job result,
       promotion after completion, cancel → abort → late settle → re-run,
       a crash → failed, the drain. e2e `tests/e2e/jobs-run.spec.ts`
       (skips without ffmpeg): an extraction and a removal on a temp COPY
       of the multitrack asset (outputs land next to the source), Run now
       → done with the command, the elapsed time, ffmpeg's log and the SRT
       on disk, Run all → the edited copy on disk, Clear finished, and the
       `output-exists` refusal with Retry/Dismiss, the file untouched.
       ✅ **Runs and the compiler landed 2026-09-26 (5.12 commit 2).** The
       manager OWNS two lists — `list()` jobs and `runs()` — and every job
       carries a REQUIRED `runId`: `create` appends the job with an empty
       one and `replan()` assigns it, so a job's first `changed` snapshot
       already names its run (the run's `runChanged` goes out first).
       `replan()` runs after every change to the pending set:
       `compileRuns` (`private/compile-runs.ts`, pure — rules (1) and (2)
       collapse to one group per source until an isolating output kind
       exists, the hook for rule (3)) groups the pending jobs, each group
       becomes a `planned` run with a preview `command`
       (`formatCommand(buildRunArgs(planRun(jobs)))`, absent when the plan
       throws). The preview uses POSIX line continuations, with each input
       and output on its own line, consecutive maps kept together, and
       other options wrapped without splitting a flag from its value. The planner KEEPS
       the id of the previous planned run it overlaps
       most (a group only grows or shrinks in place; new groups get new
       ids; emptied planned runs emit `runRemoved`); runs are emitted only
       when the snapshot differs (`samePlannedRun`). The run-centric API:
       `run(runId)` admits a planned run (`admit`: `running`, or `queued`
       in `queuedRunOrder`) or, on a FAILED run, returns its jobs to
       pending, re-plans (whatever waits on the source joins) and admits
       the result; `runOnly(jobId)` splits `runOnlyGroup(job, members)`
       (`@shared/jobs` — the jobs sharing the job's OUTPUT, rule (1)) into
       a NEW run admitted at once and re-plans the remainder, or is a
       plain `run` when the group is the whole run; `runAll` admits every
       planned run oldest first; `cancel(runId)` aborts the attempt,
       returns the run to `planned` (command/progress/log cleared) and its
       jobs to `pending`, promotes, then re-plans (the compiler merges them
       back); `discard(jobId)` cancels an executing run first, removes the
       job, drops a run left empty, and re-plans; `dismiss(runId)` removes
       a finished run WITH its jobs; `dismissDone` dismisses every done
       run. Executions are ATTEMPTS (`RunAttempt`: run id, controller,
       settle promise, a `cancelled` flag): a run id can execute more than
       once — cancel, then Run now again keeps the planned run's id — so
       every patch an attempt makes checks it is still the CURRENT attempt
       of its run and not cancelled (`isLive`), which is what makes a
       superseded attempt's late settle a no-op; `attempts` (all,
       superseded included) is what the drain awaits. The process-side
       fields moved off `Job` onto `Run` (`command`, `progress`, `error`,
       `log`, `elapsed`; `JobProgress`/`JobError` renamed `RunProgress`/
       `RunError`), and `initialJobs` restores finished jobs into runs by
       their run id (no command or log survives) and re-plans the rest.
       Contract: `jobs.runs`, `jobs.run(runId)`, `jobs.runOnly(jobId)`,
       `jobs.cancel(runId)`, `jobs.dismiss(runId)` + the events
       `jobs.runChanged`/`jobs.runRemoved` (full snapshots, like the job
       ones). Renderer: `runsAtom` next to `jobsAtom`, both mirrored by
       `jobs-sync.ts` and hydrated together (`Promise.all([list, runs])`,
       the same add-only merge); hooks `useRunIds`/`useRun`/`useRunJobs`/
       `useHasPlannedRuns`/`useHasDoneRuns`; actions `runNow`/`runOnly`/
       `cancelRun`/`retryRun`/`discardJob`/`dismissRun`/`runAllJobs`/
       `dismissDoneRuns`. The Jobs screen lists RUN cards
       (`shared/run-card`: the status tag — `planned` reads `pending`, the
       shell's word — the SOURCE through `ui/file-info`, elapsed when
       done, Run now/Cancel/Retry/Dismiss, the command, the progress bar
       while running, the error excerpt when failed, the collapsible log)
       holding JOB rows (`shared/job-row`, the former `job-card`: headline,
       per-type body, "Run only this" — shown only while
       `canRunOnly(job, members)`, i.e. the run holds another output — and
       Discard; Show in folder / Open in editor still unwired), one
       state-subscribed `private/run-list-item.tsx` per run. Unit tests
       (`tests/unit/jobs/`): the grouping, planning (the preview command,
       stable ids as jobs join and leave, an unplannable group),
       run/runOnly/runAll/cancel/discard/dismiss/dismissDone, restore, and
       the execution suite over the fake executor (asserting on runs, with
       the cancel → re-run → superseded-settle case). e2e
       (`jobs-run.spec.ts`): the merged planned card previews BOTH outputs
       in one command and offers "Run only this" on each row; the extract
       runs alone through it, the removal's card loses the extract from its
       preview and its single row loses the button; Run all, Clear
       finished, the `output-exists` refusal with Retry/Dismiss.
       **`create` is IDEMPOTENT for structural jobs**
       (owner decision after the 5.3 review): a remove-stream job is keyed by
       source path + stream index, an add-stream job by source path + the
       added file's path, and while a job with that key is active
       (pending/queued/running) `create` returns IT and emits nothing — done
       and failed jobs don't block a new staging, extract jobs are never
       deduplicated. Why in main and not a disabled button: the renderer
       stages by reading a MIRROR that lags one IPC hop, so two fast clicks
       used to create two remove jobs (the synchronous mock never could), and
       only the list's owner can guarantee "one staged change per stream"
       for every caller — "+ Add" twice now stages one row too. This is also
       embedded subtitle cue edits also reuse a job keyed by source and stream index.
       **Review pass after 5.3:** `promote` used to pick the oldest QUEUED job
       by creation order — wrong when a job created earlier is run later than
       one created after it; a `queuedRunOrder` list now records the actual
       queuing order (`run` pushes, `promote` shifts, `cancel` removes), with
       a test. The staging key is a `JSON.stringify` tuple (a `:` inside a
       real path can't be misread as a separator) and its `switch` ends in a
       `satisfies never` default, so a new `JobType` without a case fails to
       typecheck instead of silently never deduplicating. The active statuses
       are ONE shared list, `ACTIVE_JOB_STATUSES` (`@shared/jobs`), used by
       the manager's dedupe, the renderer's staged marks and the badge count,
       so they can't drift apart. An untagged stream's default extract name
       falls back to `<type><index>` (`sample.audio1.mka`) rather than the
       bare type, so two untagged streams of one type never share a path.
     - **C. `src/main/api/jobs.ts` + `api/media.ts` + `api/dialogs.ts` — the IPC
       adapters**, as thin as `api/settings.ts`: validate the untrusted
       arguments (input paths exist, the output directory is writable — the
       zod question in "Known TODOs" stays open for the richer payloads), call
       B (jobs) or A directly (queries never enter the queue), return
       serializable data; plus the outbound side — ONE subscription to B's
       emitter forwarding each event to the window(s) (5.2).
   - 5.2 ✅ **Main→renderer push: one channel per event, typed names — the
     SAME rule as methods.** A method call travels on
     `take:<namespace>.<method>` (`invoke`/`handle`); a push event travels on
     `take:<namespace>.<event>` (`webContents.send`/`ipcRenderer.on`).
     `apiChannel`/`apiEventChannel` in `src/shared/api/index.ts` are the ONE
     place the naming rule lives, and Devtron shows the event name per
     message. Each namespace declares its events next to its methods
     (`JobsApiEvents = { 'jobs.changed': Job; 'jobs.removed': { id } }`; 4.2's
     download progress becomes `'ffmpeg.downloadProgress'` the same way) with an
     `<NAMESPACE>_EVENT_NAMES` tuple; `index.ts` composes `AppApiEvents` +
     `API_EVENT_NAMES` with the same `satisfies` + compile-time guards as the
     methods. The preload exposes `appApi.events.on(name, listener) →
unsubscribe`: an allowlist check (`isApiEventName`, throws on anything
     else — the page can't subscribe to arbitrary channels) and one
     `ipcRenderer.on` for THAT event's channel, wrapped so the
     `IpcRendererEvent` (it carries `sender`) never reaches the page, with
     the matching `removeListener` as the unsubscribe; `ipcRenderer` itself
     stays unexposed. `window.appApi` is typed `AppBridge` (= `AppApi` +
     `events`). Main emits through `emitApiEvent(name, payload)`
     (`src/main/api/events.ts`, to every non-destroyed window); the renderer
     subscribes through ONE generic wrapper, `onApiEvent(name, listener)`
     (`renderer/api/private/events.ts`) — no per-namespace event wrappers.
     Events carry FULL snapshots (a whole `Job`), never deltas: idempotent
     and order-tolerant (Electron IPC to one renderer is ordered across
     channels), so boot is "subscribe, THEN `jobs.list()`"; hydration then
     only ADDS the jobs the mirror doesn't know yet and skips ids a
     `jobs.removed` already dropped, so neither arrival order can clobber
     the other (see 5.3's review pass). Callbacks never cross IPC —
     `onProgress`/`onLog` exist only between A and B. Unit-tested in
     `tests/unit/api.test.ts` (per-event channel, unsubscribe, allowlist
     rejection, and that no event channel collides with a method channel —
     `handle` and `send` are separate mechanisms even on the same string).
     History (owner review, 2026-09): the first cut multiplexed every event
     over a single `app-api:event` channel with an in-preload dispatcher
     reading the name out of the payload — inconsistent with the per-method
     channels and opaque in Devtron — and the prefix was `app-api:`; both
     were replaced by this. `API_CHANNEL_PREFIX` (`take:`) is a fixed
     protocol token, deliberately NOT derived from `productName`: channel
     names are internal wiring that must not change with branding (and
     `src/shared` can't read electron-builder.yml). See "Adding an API event"
     under the IPC pattern.
   - 5.3 ✅ **Ownership: main owns the jobs, jotai mirrors them.** `state/jobs.ts`
     keeps `jobsAtom` — the renderer-side source of truth, because React has to
     render from memory — and EVERY hook unchanged; the action functions become
     one-line IPC calls (`runJob(id)` → `jobs.run(id)`); the fake runner
     (`state/private/fake-job-runner.ts`), the seeds (`mock-jobs.ts`) and the
     renderer-side factories (`job-factories.ts`) are DELETED outright (as 3.14
     promised), replaced by `state/private/jobs-sync.ts`, which subscribes to
     `jobs.changed`/`jobs.removed` and writes the atom via `getDefaultStore()`
     (the shape the mock runner already had); a `loadJobs()` (subscribe, then
     hydrate from `jobs.list()`) is awaited in `main.tsx` next to
     `loadSettings()`. Staged marks keep deriving from pending jobs — staging
     now round-trips through `jobs.create(spec)` (main returns the created job),
     one IPC hop before the mark appears. Why main: admission must live where
     the processes are, a renderer reload must not orphan children, quit must
     be able to drain them, and the decided `session.json` restore needs the
     pending queue on the main side.
     LANDED as designed, with these specifics: `stageJob(type, spec)` replaced
     `enqueueJob` (`state/jobs.ts`) — the workspace/subtitle-editing staging
     actions call it with a `JobSpecs` entry and main derives the output
     path; `stagedStreamFromFile` moved to `state/private/staged-stream.ts`
     (the only survivor of `job-factories.ts`); `startJobsSync` upserts full
     snapshots (a new id goes on top, a known id is replaced in place so
     unchanged cards keep their references) and drops
     removed ids from the per-id atom family; `main.tsx` awaits
     `Promise.all([loadSettings(), loadJobs()])`. The mock seeds lived in
     `src/main/jobs/private/mock-jobs.ts` (exported as `MOCK_JOBS`), fed to
     the manager as `initialJobs` when `!app.isPackaged` in
     `src/main/api/jobs.ts` — the 3.13/3.14 gate — until 5.12 commit 3
     deleted them (2026-09-26); the manager lists oldest first and the
     mirror reverses (newest-first UI). The `jobs` handlers
     validate every argument (`isJobType`/`isJobSpec` in `@shared/jobs`,
     `isFileDescriptor`/`isStreamDescriptor` in `@shared/media`, a non-empty
     string id) and throw on a bad one, like `settings.set`. The "Max
     parallel jobs" row went WITH its whole Advanced section
     (`settings-advanced.tsx` deleted — it was the section's only row; the
     `maxParallelJobs` key stays, documented in the contract). e2e: the Jobs
     flow drove Retry → running → Cancel → pending → Discard → empty on the
     seeds, each status arriving as a push event, until 5.12 commit 3
     replaced it with real runs (`tests/e2e/jobs-run.spec.ts`). Dev
     consequence, as intended: a renderer reload (HMR, DevTools reload)
     re-hydrates from main, so the jobs survive it.
     **Review pass after 5.3:** `loadJobs` hydration MERGES into the mirror —
     it adds only ids the mirror doesn't know and skips ids a `jobs.removed`
     dropped since subscribing — so the list response can never clobber a
     newer event whatever the arrival order (under Electron's ordered
     delivery the plain replace was already correct; this is belt and
     braces, costing exact ordering only inside the boot race window), and a
     failed hydration is logged in `main.tsx` instead of blanking the app
     (settings, which the first paint depends on, still gate it). Staging
     races: a `stageJob` round trip can outlive the file it was staged for
     (close/open during the hop — `discardStagedJobs` ran before the job
     existed), so every staging action routes main's answer through
     `discardIfOrphaned` (`state/workspace.ts`), which discards a job whose
     source is no longer loaded; `stageRemoveStream` also keeps an in-flight
     set per stream index (with main's idempotent `create` the second click
     was already a no-op, so this is redundant hardening).
     Subtitle cue staging keeps the edited overlay visible even if a job
     request fails. (A dropped `File`'s
     per-drop-unique stand-in path, `<uuid>/<name>`, is history: 5.9
     resolves the real one.)
     Housekeeping: `retryJob` is an alias of `runJob`; `isOneOf`
     (`@shared/utils/one-of`) is the one string-literal guard behind setting
     enums, job types and event names; `isVideoFileName` rejects a bare
     `.mkv` like `fileExtension` does.
   - 5.4 **Jobs versus runs (decided: one card per change; the service maps
     jobs to runs — REVISED in 5.12, decided 2026-09-25 and landed
     2026-09-26: runs are first-class snapshots and the extracts on a
     source join its run).** A JOB is what the user sees and acts on (a card: Run,
     Discard, Retry). A RUN is what has a process, a command line, a log,
     progress, an exit code and a cancel. Extract/export: one job = one run.
     Structural jobs (stream additions, removals, metadata and cue edits) on the SAME source compile into ONE `-c copy` remux run with ONE
     output (the compile rule under "Jobs are pending by default") — two
     separate processes would each write `<stem>.edited.<ext>`, and the second
     output would not even contain the first change. Jobs never learn how
     they execute; the UI just sees N cards updating in lockstep. Rules the
     service enforces: (1) the grouping key is the source file; (2) Run now on
     one structural card starts the WHOLE group, and Retry on one failed card
     recompiles the group with its siblings; (3) Cancel on one card cancels the
     RUN — every job in it returns to `pending`; (4) a run holds ONE
     `maxParallelJobs` slot however many cards it carries; (5) progress,
     command and log fan out identically to every job of the run. The `Job`
     snapshot carries an optional `runId` (unused by the UI today; enables a
     "runs together with 1 other change" hint later).
   - 5.5 **Output policy — the "never overwrite" rule, made precise.** ffmpeg
     output NEVER targets the source path or any input file (main rejects both
     in the dialog handler even when the OS allows the pick). Extract and
     export prompt a NATIVE save dialog AT SCHEDULING
     (`dialogs.chooseOutputPath`, defaulted to the derived name —
     `<stem>.<lang>.<ext>`, or `<stem>.<type><index>.<ext>` for an untagged
     stream — in the media's folder); the chosen path is what the
     card shows. Picking an existing file there triggers the OS's own
     "replace?" confirmation = explicit CONSENT, recorded on the job
     (`overwrite: true` → that run gets `-y`; everything else `-n`). Structural
     runs do NOT prompt per job (a removal is a mark, not a save; the output
     belongs to the run, one per source): the group output defaults to
     `<stem>.edited.<ext>` next to the source and shows on its cards (a "Change
     output" card action can come later). Before ANY run starts — Run now, Run
     all, Retry — B runs a pure PLANNING check over the jobs about to start:
     builds the runs, then flags outputs that already exist without consent
     (yesterday's `sample.edited.mkv`; a `sample.eng.srt` the user downloaded),
     outputs that collide WITHIN the batch (two `eng` subtitle streams, full +
     SDH, → the same `sample.eng.srt`), and any run whose output equals one of
     its inputs. Why before spawning: ffmpeg's default on an existing output is
     an interactive `Overwrite? [y/N]` prompt on stdin, and with stdin piped for
     the graceful `q` the job would hang at 0% forever. Conflicts are RETURNED,
     not shown by main: `jobs.run`/`jobs.runAll` resolve
     `{ ok: true } | { ok: false, conflicts }`, the renderer shows the app's
     `ui/dialog` and re-invokes with resolutions (overwrite these / choose
     another path through the save dialog / cancel). Replacing the source is a
     deferred improvement — see "Known TODOs".
   - 5.6 **Queries are calls, not jobs.** `media.probe(path)` (ffprobe, headers
     only, near-instant → `MediaInfo`), `media.readSubtitles(path, streamIndex)`
     (`ffmpeg -map 0:N -f srt pipe:1` → cues; reads through the WHOLE container,
     so the first read of a large file is disk-bound — ffmpeg has no cache, a
     second run is fast only because the OS page cache holds the file) and the
     `+ Add` file's own read (`fs.readFile` + a parser, no ffmpeg) are plain
     `invoke` methods with an `AbortSignal` in main: no card, no queue, no
     progress. Subtitle reads never block loading: the streams arrive from the
     probe, then each text subtitle stream's cues and `cueCount` fill in
     asynchronously (loading state on the panel), and every outstanding read
     is aborted when the file closes (one `AbortController` per loaded file).
     Bitmap subtitles (`hdmv_pgs_subtitle`, `dvd_subtitle`) have no text: the
     descriptor marks them non-editable. Plan for encoding detection on `.srt`
     files (many are not UTF-8). Expected failures cross `invoke` as RESULT
     UNIONS (`{ ok: true, value } | { ok: false, error }`): Electron serializes
     a thrown error down to its `message`, losing `kind` and friends; throwing
     stays for contract violations only (as `settings.set` does). Probes get a
     timeout — a hung ffprobe on a malformed file must not hang the open flow.
     **FIRST SLICE ✅ — `media.probe(path)` (landed 2026-09-25).** An `invoke`,
     as decided: the renderer awaits it right after `media.open` and fills
     the Streams panel in (`loadMediaPath` → `applyProbe`, `state/workspace.ts`)
     — `open` stays the instant `fs.stat` step, so the chip shows and playback
     works while the panel spins ("Analyzing streams…"). Result union
     `MediaProbeResult`: `MediaInfo` (`@shared/media` — the described file +
     its streams) or `MediaProbeError.kind` ∈ `cancelled` (closed or replaced
     before/while probing, or a probe for a path that is no longer the open
     file — the renderer ignores it) | `binary-unavailable` (no ffprobe
     resolves) | `not-found` (vanished since opening — `stat` decides, not
     ffprobe's message) | `unreadable` (ffprobe rejected it) | `timeout`
     (30 s, `PROBE_MEDIA_TIMEOUT`). **Cancellation is the open file's
     lifecycle, not a call of its own:** `src/main/api/media.ts` keeps ONE
     `AbortController` per open file — a successful `open` of another path
     aborts the previous file's queries (a failed open leaves the previous
     file served AND probed), `close` drops them — so an orphan ffprobe can't
     outlive its file and the renderer never has to remember to cancel.
     **Staleness in the renderer, two counters, deliberately not path
     equality** (the same path can be reopened as a "start over"):
     `loadGeneration`, bumped by every `resetWorkspace`, captured after a
     load's own reset and re-checked after the probe — a changed value drops
     the answer; `closeGeneration`, bumped when main is told to forget the
     open file (close, demo), captured before `media.open` and re-checked
     after — a changed value abandons the load, since main already forgot
     the file it just accepted; a LATER open is deliberately not counted, so
     two opens in flight both proceed and the later reply wins on both
     sides. `LoadedMedia.probe` is the panel's tri-state (loading / ready /
     failed + error). **Duration has two consumers and two sources:**
     playback (seek bar, timeline extent, the end-of-media timer) follows
     the `<video>` element — `LoadedMedia.playbackDuration`, written by
     `reportVideoMetadata`, is what Chromium will actually do — while the
     DESCRIPTIVE `file.duration` (chip, later job progress) is ffprobe's and
     stands in until the element reports; the demo keeps its fictional
     value by never reporting. **Subtitle editability derives from the
     codec** (owner decision, no `bitmap` field): `subtitleCodecKind` /
     `isEditableSubtitle` (`@shared/media`, ONE table from ffmpeg's subtitle
     decoders — `text` | `bitmap` | `unknown`, only `text` is editable) gate
     the renderer's affordances today and main's cue reads next. The row
     shows ffprobe's `codec_name` through `formatCodec` (`subrip` → `srt`,
     `hdmv_pgs_subtitle` → `pgs`, …); the descriptor keeps the raw name, and
     the demo mocks/seeds use the raw names too. A bitmap subtitle's Extract
     button is DISABLED with a tooltip ("Bitmap subtitles can't be extracted
     yet" — `extractBlocked: 'not-text-subtitle'`, mirrored between
     `stream-list-item` and `state/workspace.ts`), not hidden: they ARE
     extractable as `.sup`/`.idx+.sub`, only not as the `.srt` the derived
     output name assumes — see "Known TODOs"; `selectStream` never switches
     a bitmap row into the editor. When the Subtitles panel is open and an
     unsupported subtitle is selected without a text subtitle, it replaces
     the editor and controls with an explanation that extraction is unavailable.
     Layer A: `probeMedia({ ffprobe }, path,
{ signal })` over `-v error -print_format json -show_format
-show_streams`, `parse-probe.ts` pure (container label = the extension
     when ffprobe's `format_name` list confirms it, else the first name;
     `24000/1001` fractions; case-insensitive tags — Matroska upper-cases
     them; `und` is no language; dispositions → `default`/`forced`/`sdh`/
     `commentary`; `data` streams skipped, indexes kept; `attached_pic` →
     attachment), unit-tested against every captured fixture plus a
     handcrafted PGS/DVD/font/data one. e2e (`tests/e2e/media-probe.spec.ts`):
     the multitrack asset's rows (skipped without ffprobe), the
     ffprobe-unavailable skeleton (any machine), the disabled Extract on the
     demo's PGS row (any machine). Two older assertions that a real file
     lists NO streams went with this. **SECOND SLICE ✅ — `media.readSubtitles(path, streamIndex)` (landed
     2026-09-25).** Layer A's `readSubtitleStream({ ffmpeg }, path, index,
{ signal })` runs `ffmpeg -v error -i <path> -map 0:<index> -f srt
pipe:1` — ffmpeg converts whatever TEXT codec the track has (`subrip`,
     `ass`, `mov_text`, …) to SRT on stdout — and the pure `parseSrt` maps
     it to `SubtitleCue[]` (tolerant of a BOM, CRLF, missing numbers,
     position hints, `.` fractions; a block without a timing line is
     skipped). Same query rules as the probe: the file's `AbortController`
     cancels it, `cancelled` for a path no longer open, the result union
     reuses `MediaQueryError` (`MediaProbeError` was renamed to it — one
     error type for every media query; layer A's counterpart is
     `QueryError` + `classifyQueryFailure`, shared by both queries). A
     bitmap stream makes ffmpeg exit non-zero → `unreadable`; the renderer
     never asks for one (`isEditableSubtitle` gates). 10-minute
     `READ_SUBTITLES_TIMEOUT`: each read demuxes the WHOLE container, and
     the file's controller is the real cancel. **Eager but SERIAL:** right
     after the probe applies, `readSubtitleStreams` (`state/workspace.ts`)
     reads every text stream one after another. Each next request checks the
     current selection and prioritizes unread selected tracks in selection
     order, then falls back to the lowest pending stream index. Parallel
     passes over one
     big file would thrash the disk; after the first pass the OS page cache
     serves the rest — filling `cuesByStream`, the row's `cueCount` and
     `LoadedMedia.subtitleReads` (per-stream loading / ready / failed) under
     the same generation check. Selecting a text stream enters the editor
     even while its read runs; `PanelSubtitle` shows "Reading cues…" or the
     failure copy in place of the table (`loading`/`readError` props,
     `useSubtitleEditing().readState`). **Inline tags: displayed formatted,
     edited raw (owner decision).** Cue text keeps the SRT tags ffmpeg
     emits (`<i>`, `<b>`, `<u>`, `<font color>` — and the `{\…}` blocks an
     ASS conversion leaves); `parseSubtitleMarkup`/`stripSubtitleMarkup`
     (`@shared/utils/subtitle-markup`, unit-tested) turn text into styled
     runs, and `ui/subtitle-text` renders bold, italic, underline, strikeout,
     and primary text color in the cue table, Timeline, and Preview. Preview
     also applies font face and size from ASS overrides or converted SRT
     font tags. The editor strip's textarea shows the raw text so the
     tags can be edited, and search matches the stripped text. Fixtures:
     `tests/fixtures/srt/<asset>.<index>.srt`, what ffmpeg wrote for each
     text track, captured by the same `npm run fixtures:capture` (the
     script grew from `capture-probe-fixtures.mjs` into
     `capture-fixtures.mjs`); the multitrack asset's last English cue is
     `<i>Run!</i>` so the tag path is exercised end to end — the e2e expects
     `3 cues` on the row, the italic cue rendered as `<em>` in the table
     and the raw `<i>Run!</i>` in the textarea. **The timeline spans the FILE** (fixed the same day): the visible window
     is the zoom level CAPPED at the playback duration
     (`effectiveTimelineWindowAtom`, with `zoomBy`'s bounds capped too).
     Both zoom buttons disable at their respective window bounds. Before,
     a fixed 60-second default left a
     6-second file with 54 seconds of dead strip after its end, which the
     24-minute demo had hidden; and the strip's extent now reads the same
     `playbackDurationAtom` as the seek bar, per the two-source duration
     rule. **THIRD SLICE ✅ — `media.readWaveform(path, streamIndex, channels)`
     (landed 2026-09-26): real peaks in the timeline.** Layer A's
     `readWaveform({ ffmpeg }, path, index, { channels, signal, onPeaks })`
     runs `ffmpeg -map 0:N -ac <1|2> -ar 8000 -f s16le pipe:1` and folds
     the raw samples AS THEY ARRIVE (`createPeakFolder`, pure and
     chunk-boundary-safe; the runner gained an `onStdoutData` raw-bytes mode
     for binary output) into max-abs peaks per 10 ms and channel, `0`–`255`
     in ONE interleaved `Uint8Array` (`Waveform` in `@shared/media`:
     `channels`, `peaksPerSecond`, `peaks`) — two hours of stereo is 1.4 MB,
     which structured clone copies in milliseconds, so the result crosses
     IPC in ONE message; the decode itself (tens of seconds for two hours,
     disk permitting) is the cost, and `onPeaks` is the seam for
     progressive delivery later, unused today (owner decision: one message
     now, optimize later). **The renderer drives the channel count:** the
     `waveformChannels` setting (Settings → Subtitles: "Stereo when
     available" | "Mono", default stereo) capped by the track's parsed
     `channels` (new on `AudioStreamDescriptor`; a mono track is never drawn
     as two identical halves). **Only the SELECTED track is read**. The
     cache lookup runs immediately. Cache misses queue decoding behind
     the subtitle reads in the serial read queue
     (`mediaReads`/`enqueueMediaRead`, `state/workspace.ts`) — every read
     walks the whole container, and parallel passes would thrash the disk —
     by `ensureWaveform()`: after the probe, on every track selection, and
     when the setting changes (`WorkspaceTimeline`'s effect); results cache
     on `LoadedMedia.waveforms` per stream index (a read with the other
     channel count re-reads), and the cache dies with the file, since the
     loaded-media object goes on replace/close — nothing is kept in main.
     A track switch mid-read lets that read finish into the cache (main's
     cancellation is per file, not per query). **Drawing** (`ui`-free
     `TimelineWaveform`): 600 fixed bars per window, each the loudest
     bucket it covers — mono mirrored around the middle, stereo left UP /
     right DOWN (owner's layout) — through `fill-wave`, theme-aware; while
     loading, the lane pulses with a small "reading waveform…" note (no
     spinner: the cues are the content), and after a failure it stays flat
     with a "no waveform" note carrying the reason as tooltip. The 4.6
     skeletons for the Subtitles/Timeline panels are thereby covered for the
     no-ffmpeg case at the lane level. Tests: `createPeakFolder` (scaling,
     interleaving, mid-frame chunk splits, the trailing bucket) and
     `readWaveform` over a fake ffmpeg printing hand-built PCM (a loud left
     - silent right channel comes out as `128, 0` pairs); the e2e asserts
       the multitrack asset's pre-selected sine track leaves the loading state
       and draws non-flat bars. Next: the `+ Add` file's
       own read (`fs.readFile` + `parseSrt`, encoding detection) with the
       real picker, and the Subtitles/Timeline skeletons of 4.6.
       **FOURTH SLICE ✅ — the Preview's AUDIO PROXY (landed 2026-10-05, owner
       request: "some videos give no audio").** Chromium decodes only a few
       audio codecs and SKIPS a stream of any other — it never reaches the
       element's `audioTracks` (verified: a film with two AC-3 tracks lists
     0. and the video plays mute, which is common in films (`ac3`, `eac3`,
        `dts`, `truehd`). ONE rule says which: `PREVIEW_AUDIO_CODECS` /
        `isPreviewPlayableAudio` (`@shared/media` — `aac`, `mp3`, `opus`,
        `vorbis`, `flac`, the common `pcm_*`; deliberately conservative: a
        missing codec costs a needless conversion, a wrong one would play
        silent; re-check on an Electron upgrade, like 3.11). Such a track, when
        SELECTED, is converted by ffmpeg into a temporary stereo copy the
        Preview plays: layer A's `transcodeAudioProxy` (`-map 0:N -ac 2`,
        `-progress pipe:1`) writes the first `AUDIO_PROXY_FORMATS` entry the
        build has the encoder for — Opus/WebM at `-compression_level 0`, 128k
        (MEASURED on a two-hour 5.1 AC-3 film: ~15–25 s, 110 MB, mostly
        reading the file), else ffmpeg's native AAC/M4A (`-aac_coder fast`,
        `+faststart`; in every build, about twice as slow — the default coder
        twice slower again) — detected from ffmpeg's "Unknown encoder" on
        stderr; a failed or cancelled conversion deletes what it wrote. Main's
        store is `src/main/audio-proxies` (`createAudioProxies`, stateful,
        `electron`-free, unit-tested over a fake transcode): per-stream cache
        while the file stays open, a request for a conversion in flight JOINS
        it, `cancel()` aborts conversions (ready proxies stay), `clear()`
        cancels and deletes everything (the adapter calls it whenever the open
        file is forgotten), ids are random UUIDs. Playback files live in
        `<OS temp>/take-media-tool/audio-proxies/<launch uuid>/` (`TEMP_FOLDER_NAME`, see
        Conventions, "Temporary files"). Completed conversions also persist
        in the media cache as `audio-proxy-v1-<stream index>.<extension>`.
        The cache shares the configured byte, age, and source limits with
        stream sizes. On a hit, Take copies the proxy into the launch folder
        so eviction cannot interrupt playback. **Quit HOLDS for the deletion**
        (`registerAudioProxies`, like the jobs' drain): the first
        `before-quit` hides the windows, closes the protocol streams still
        serving proxies (`proxyStreams` — Chromium keeps a media request
        open to buffer ahead), then `dispose()` cancels a conversion in
        flight, awaits it (ffmpeg killed, partial deleted) and deletes the
        launch folder with retries, then the quit is re-issued; every
        `before-quit` meanwhile is held too, capped at 3 s. WHY (owner report,
        2026-10-05): the first cut deleted synchronously at `will-quit` and
        hit `ENOTEMPTY` — on Windows an OPEN file deleted is only
        delete-pending and keeps its folder non-empty until its last handle
        closes, and a synchronous delete gives no handle the chance to; a
        quit mid-conversion would even have left the partial behind.
        Measured after the fix: quitting while the proxy plays or while it
        converts takes ~150–180 ms and leaves nothing. Closing a file closes
        its proxy streams and clears its proxies at once (deleting an open
        file works; it goes when its stream closes). The startup `sweep`
        still deletes OTHER launches' folders: an empty one at once, one
        with proxies after 24 h (a crash; never a concurrent instance's live
        files). Contract: `media.prepareAudioProxy(path,
streamIndex)` → `MediaAudioProxyResult` (`{ ok, url }` or the
        `MediaQueryError`, `cancelled` also meaning "turned off") + the event
        `media.audioProxyProgress` (`AudioProxyProgress`: path, stream, the
        `outTime` converted so far — the renderer derives the share from the
        probe's duration; the first `media` event). The proxy is SERVED by the
        same `take-media://` handler under its own host
        (`audioProxyUrl`/`audioProxyUrlId`: `take-media://proxy/<id>`, with
        ranges and the format's MIME type) — a stale id 404s like a closed
        file's URL. **The `convertPreviewAudio` setting** (Settings →
        Playback, "Convert unsupported audio", default ON, a tooltip explaining
        the cost): main FOLLOWS it live (`onSettingChange`) — turning it off
        cancels the conversion in flight, and `prepareAudioProxy` answers
        `cancelled` while it is off; a proxy already converted keeps playing
        (it costs nothing). **Renderer:** `LoadedMedia.audioProxies`
        (`AudioProxyState`: `checking-cache` | `queued` | `converting` |
        `ready` + url | `failed`) and `ensureAudioProxy()` check the cache
        after the probe, on every track selection and when the setting
        changes. The conversion overlay appears only after a cache miss
        queues a conversion in the serial read queue. A track deselected or the
        setting turned off while QUEUED drops out at its turn; one already
        converting finishes into the cache (main's cancellation is per file —
        only the setting cancels it); a failed one retries on the next ensure.
        The progress ticks in its own atom (`audioProxyProgressAtom`, read by
        `useAudioProxy()` — not `usePlayback()`, so nothing else re-renders
        twice a second). **Playback:** `WorkspacePreview` mutes the `<video>`
        whenever the selected track isn't one it decodes (else Chromium would
        play ANOTHER, decodable track under a selection naming this one), maps
        `audioTracks` by position among the DECODABLE streams (it used to count
        all audio streams — wrong for a file mixing both), and renders a
        hidden `<audio>` for a ready proxy that `useProxyAudio` keeps in step
        with the video as master: play/pause/seek/stall (`waiting`) followed,
        re-seeked past 0.15 s of drift, caught up when it loads mid-playback
        (measured on the two-hour film: 60 ms apart, also right after a seek
        to 1:12:00). Until it plays, `PanelVideo`'s new `audioNote`
        (`PanelVideoAudioNote`, `private/audio-note.tsx`, four stories) says
        why over the video: `queued`, `converting` with the percentage,
        `failed` (reason as tooltip), or `off` with a "Settings" button landing
        on Settings → Playback (`onOpenAudioSettings`). Tests: unit —
        `isPreviewPlayableAudio`, the proxy URLs, the setting guard,
        `audioProxyArgs` + `transcodeAudioProxy` (fake ffmpegs: the Opus
        write with progress, the AAC fallback, no encoder at all, the partial
        deleted; POSIX-only like the other fakes) and the store (cache, join,
        failure not cached, cancel, a conversion finishing as it is cancelled
        → deleted, clear, dispose — also mid-conversion — and sweep); e2e `tests/e2e/audio-proxy.spec.ts`
        (skips without ffmpeg) on the new `tests/assets/sample-mixed-audio.mkv`
        (`npm run assets:mixed-audio`: eng AC-3 default + jpn AAC) — the proxy
        plays in step with the muted video, `audioTracks` lists only the AAC
        track, switching to it drops the proxy and unmutes, switching back
        reuses the cache; and with the setting seeded off, the `off` note, its
        Settings button, and turning the setting on converting the track.
   - 5.7 ✅ **Types graduated to `src/shared` — as TOPIC folders, not into the
     API contract files.** `renderer/shared/media` → `src/shared/media/`
     (`FileDescriptor`, `StreamDescriptor` + variants, `SubtitleCue`, …) and
     `renderer/shared/jobs` → `src/shared/jobs/`: data types are consumed by
     the `ui` layer (`ui/file-info`), and importing the API contract from
     there would be the wrong smell even though the boundaries rule allows
     `ui` → `src/shared`. The `jobs`/`media` namespace contract files
     (`src/shared/api/*.ts`: methods + events) arrive with the IPC adapters.
     `FileDescriptor` gained a REQUIRED `path` — the file's identity for main;
     `name` is its last segment — so the mocks carry synthetic paths
     (`/demo/sample.mkv`); a dropped `File`, which exposes no path to the
     renderer, carried a synthetic, per-drop-unique stand-in (not just its
     bare name — two drops of same-named files must not collide as one
     "source" for job dedup/staged marks) until the preload's lookup landed
     with 5.9 and made the path real. `Job` is
     NESTED (owner decision): `JobOf<T>` holds `id`, `type: T`, `status`,
     `input: JobInputs[T]`, `runId` (REQUIRED since 5.12 commit 2 — every
     job sits in a run) and `result?: JobResults[T]` — `command`, `log`,
     `progress`, `error` and `elapsed` moved onto `Run` with 5.12; and
     `Job = { [T in JobType]: JobOf<T> }[JobType]`
     (distributive, so `switch (job.type)` still narrows in the card
     factory); `JobSpecs[T]` = the input minus the derived `outputPath` (what
     `create` takes); `RunProgress` (percent, out time, speed) and `RunError`
     (`kind`, `exitCode?`, `excerpt`; `JobProgress`/`JobError` until 5.12)
     are ONE uniform type each — every ffmpeg
     run reports the same fields, the UI has one `ProgressBar` and one
     `ExecutionLog`; `STRUCTURAL_JOB_TYPES`/`isStructuralJob` name the
     add/remove types that both the 5.4 grouping and the workspace's
     staged-mark derivation key on. Cards show `fileBaseName(input.outputPath)`.
     New `@shared/utils/file-path` (`fileBaseName`, `fileStem`,
     `fileExtension`, `siblingFilePath` — either separator, no `node:path`, so
     the renderer and main derive names identically; unit-tested). The
     staged-mark derivation and `discardStagedJobs` now match jobs to the
     loaded file by `path`, not `name`. Layer A imports these from
     `@shared/media`/`@shared/jobs`, never redeclares them; anything crossing
     IPC lives in `src/shared` — the renderer can't import main. Verified: the
     e2e suite stayed green on the built app (nothing user-visible changed).
   - 5.8 **Quit confirmation and cleanup.** Take uses its in-app dialog to
     confirm discarding unapplied stream and subtitle edits before shutdown.
     Keep Editing leaves the window and jobs running. Closing the last window
     on Windows or Linux uses the same warning. macOS window close keeps the
     app running, so the warning appears on Quit. If the window is already
     closed, Take reopens it to show the confirmation.
     With jobs running, `before-quit` calls `preventDefault`, hides the
     window, and writes `q` to every
     child, `SIGKILL` fallback after a short timeout, delete partial outputs,
     then quit again behind a flag. "Await the children" means await their
     CANCELLATION (milliseconds), never their completion — consistent with the
     session decision that a job running at shutdown comes back as `pending`.
     Partial outputs are also deleted on cancel and on failure (the user gets
     Retry) — never junk next to the source.
   - 5.9 ✅ **The file slice — media opens by OS path** (landed 2026-09 in two
     commits: open by path, then the `dialogs` namespace). Main needs a PATH
     for everything, and a
     dropped `File` has none since Electron 32 removed `File.path`, so:
     - ✅ **Preload path lookup.** `webUtils.getPathForFile(file)` is exposed
       as `window.appFiles.getPathForFile` — a preload-native function next
       to `appConstants` (contract `src/shared/api/app-files.ts`; a `File`
       can't travel the invoke bridge), wrapped by `renderer/api`'s
       `getPathForFile` and called only by `state/workspace.ts`'s
       `openDroppedFile`, which resolves the path and hands it to
       `openMedia(path?)` — THE entry point is path-based now
       (`MediaRequest.open` carries `path`; `undefined` still means the
       demo). A `File` with no file on disk behind it (built in memory by
       script) yields `''` and is reported as unopenable (`no-path`), never
       sent to main.
     - ✅ **`media` namespace** (`src/shared/api/media.ts`,
       `src/main/api/media.ts`): `open(path)` — the `fs.stat`-only query —
       has main check the path is an existing, readable regular file,
       describe it (a `FileDescriptor` with `name`/`size`; `duration` still
       arrives from the `<video>` element, `container`/streams wait for the
       probe, 5.6) and remember it as THE open file; `close()` forgets it.
       Expected failures cross IPC as a RESULT UNION (`MediaOpenResult`,
       `kind` ∈ `not-found` | `not-a-file` | `unreadable`, plus the
       renderer-only `no-path` so ONE union drives the dialog) — the first
       use of 5.6's rule; a non-absolute path throws (contract violation).
       The renderer shows a failure through ONE `OpenMediaErrorDialog` in
       the app shell (`useMediaOpenFailure`), the workspace left as it was.
     - ✅ **`take-media://` protocol replaces the blob URL** — decided over
       `file:` in `media-src`: the dev renderer runs on an `http://localhost`
       origin, from which Chromium refuses local files, and `file:` would let
       the page play anything on disk. `registerMediaScheme()` runs BEFORE
       `app.whenReady()` (`standard` + `stream` privileges, nothing else — no
       `supportFetchAPI`, no `bypassCSP`); `registerMediaProtocol()` (with
       `registerAppApi`) serves ONLY the open path — any other URL, a stale
       one of a since-closed file included, gets a 404. It streams the file
       itself (`fs.createReadStream` → `Readable.toWeb`), honoring the
       request's `Range` header with 206/`Content-Range`/`Accept-Ranges`
       (`parseByteRange`, `@shared/utils/byte-range`, unit-tested; 416 when
       unsatisfiable) and a `Content-Type` from the extension
       (`videoMimeType`, `@shared/utils/video-file`): Chromium's media loader
       seeks only through partial responses, and `net.fetch` on the file's
       `file:` URL — the docs' shortcut, tried first — answered a ranged
       request with a 200 of the whole file (caught by the e2e's CDP
       assertion, which stays as the guard). The URL shape lives in the
       contract (`mediaUrl`/`mediaUrlPath`, unit-tested): the whole OS path
       is ONE percent-encoded segment under a fixed host
       (`take-media://file/%2Fmedia%2Fsample.mkv`), so `..` can never form a
       segment and canonicalization can't rewrite it. The CSP becomes
       `media-src 'self' take-media:` (`blob:` and `URL.createObjectURL` are
       gone). Ordering rule: `loadMediaPath` awaits `media.open` BEFORE
       `resetWorkspace` sets
       the `<video>` `src`, so the first range request never races main's
       knowledge of the file; closing, and loading the demo, call
       `media.close`.
     - ✅ **e2e drops are real files now.** The drop helpers
       (`tests/e2e/drop.ts`) drop `File`s BACKED BY A REAL PATH — a hidden
       `<input type=file>` filled through Playwright's `setInputFiles` (the
       browser attaches the path), its `files` moved into a script-made
       `DataTransfer` — so the synthetic in-memory `File`s are gone and every
       drop test exercises the preload lookup, `media.open` and the protocol
       for real (`dropBytes` writes its bytes to a temp file first; the
       playback spec asserts the `take-media://` `src` and, over CDP, the
       206).
     - ✅ **`dialogs` namespace, `openMedia` first** (`src/shared/api/dialogs.ts`,
       `src/main/api/dialogs.ts`): `dialog.showOpenDialog` parented to the
       focused window (a modal sheet), one file, filtered to
       `VIDEO_FILE_EXTENSIONS`; resolves to the picked path or `undefined` on
       cancel. The top bar's `Open media…` AND the drop zone's click call
       `pickAndOpenMedia()` (`state/workspace.ts`), which feeds the pick into
       `openMedia(path)` like every other entry point (3.18) — so the pick
       comes BEFORE the discard-unsaved-changes question (the OS dialog is
       modal; the question then names the picked file), a cancel changes
       nothing, and a request while a dialog is up is ignored.
       `chooseInputFile` landed with `+ Add` in 6.2. `chooseOutputPath`
       remains planned in 5.5. **The demo
       moved to a dev-only entry:** `MediaRequest` gained an `open-demo`
       variant (no more `path: undefined`), `openDemoMedia()` requests it,
       and the empty state shows a "Load demo file" button UNDER the drop
       zone (`WorkspaceDemoEntry` — a sibling, since the zone is itself a
       `<button>`) only once `useAppInfo()` confirms `isPackaged === false`;
       `loadDemoMedia`'s own gate stays as
       defense in depth. e2e: Playwright can't drive a native dialog, so
       `tests/e2e/dialogs.ts`'s `stubOpenDialog(app, path | undefined)`
       replaces `dialog.showOpenDialog` on the main process's `dialog`
       module through `app.evaluate` (the handler looks the function up at
       call time); the flows cover a pick over unsaved work (asks, naming
       the pick), a cancelled pick (nothing changes) and a clean replace.
   - 5.10 ✅ **Binary path before step 4 exists.** Layer A needs a binary path from
     day one; 4.1/4.2's detection and download come later. The bridge is
     landing the SHAPE of 4.3 first — per-binary path settings that main reads
     and probes (`probeBinaryVersion`), no picker/download UI yet — so
     development points at the local install. LANDED inside step 4's
     resolver core (4.1 a + 4.3 + 4.5 + 4.6's first slice, 2026-09): the two
     steps met as planned, and with system detection as the fallback,
     development needs no configuration at all.
   - 5.11 **Order of implementation (revised 2026-09 — the job manager first,
     then the mirror, so main controls the jobs before any process exists):**
     (1) ✅ the shared types (5.7); (2) ✅ layer B in its first shape (see B
     above); (3) ✅ layer C + the event plumbing (5.2) + the renderer mirror
     (5.3) — deleting the mock runner/seeds/factories, moving the mock seed
     jobs into main behind the same `isPackaged` gate (they back the e2e's
     Clear finished/Dismiss/Retry coverage until real jobs exist), removing
     the "Max parallel jobs" row with its Advanced section (serial queue), and
     trimming the e2e Jobs
     flows to the transitions that exist (no completion yet); (4) the file
     slice (5.9) ✅: `getPathForFile` in the preload, the `take-media://`
     protocol replacing the blob URL and the `fs.stat`-only `media` query
     (`open`/`close`) — landed together, since the protocol may serve only
     what `media.open` accepted — then `dialogs.openMedia` with the demo's
     dev-only entry; (5) ✅ the 4.3 path
     settings (5.10) — landed as step 4's resolver core, with
     `probeBinaryVersion` and the spawn runner as layer A's first pieces; (6) the rest of layer A — `probeMedia` + `parse-probe.ts` +
     `tests/fixtures/ffprobe` ✅ (5.6's first slice, 2026-09-25), the cue
     reads ✅, the waveform ✅, and the operation ✅ (`executeRun` over a
     `RunPlan`, 2026-09-25 — runner commit 1 of 5.12) — with its unit
     tests + `tests/fixtures`; its wiring into B ✅ (progress, completion,
     cancel, the drain — 5.12 commit 3, 2026-09-26; the compiler is commit
     2, the planning check after that); (7) e2e against real jobs on the
     `tests/assets` fixtures, skipping the ffmpeg-dependent specs when no
     binary is configured on the machine (ffmpeg is not an app dependency)
     — ✅ started 2026-09-26 with `tests/e2e/jobs-run.spec.ts` (5.12 commit
     3); the seeded Jobs flow of `app.spec.ts` went with the seeds.
     Already in that spirit: `tests/e2e/ffmpeg.spec.ts` asserts only what
     holds on ANY machine — it branches on the status main actually
     resolved (jobs summary vs. the 4.6 warning; `system install` vs. `not
found` rows) and drives `setPaths` with paths that are missing/not
     executable everywhere — and skips its persistence test when nothing
     was detected. Heads-up: the shell specs' jobs-summary assertions
     (`no background jobs`, `1 job pending` in `app.spec.ts`) presuppose a
     resolvable ffmpeg, because without one the status bar shows the
     warning instead; they join this skip rule when the real-jobs specs do.
   - 5.12 **Runs as the unit, jobs inside them — the compiler and the merge
     rules (DECIDED 2026-09-25; lands in three commits, in order).** ffmpeg
     takes any number of inputs and outputs in ONE invocation, each output
     with its own `-map` list and codec options, so everything that reads
     the same source can be one pass — the structural changes AND the
     extracts (extracting the very track being removed included); decoding,
     when any, happens once per input stream. Hence:
     - **The model.** A RUN is a first-class snapshot (`Run`: id, source,
       job ids, lifecycle `planned | queued | running | done | failed`,
       command, progress, error, elapsed, a bounded log tail) and a JOB
       keeps identity, type, input, status and result — exactly 5.4's own
       definition of a run, now typed. The mirror gains `runChanged`/
       `runRemoved` next to the job events and `jobs.runs` next to
       `jobs.list`.
     - **The compiler** (layer B, pure): pending jobs → one `RunPlan` per
       group, one output per distinct output path (structural jobs and the
       subtitle edits share the edited output; each extract is its own).
       Rules, in order: (1) jobs sharing an OUTPUT always share a run;
       (2) jobs sharing only a SOURCE share a run by default; (3) an output
       flagged as isolating (re-encodes, when they exist) never shares a
       run with other outputs — a slow encode must not hold a quick sidecar
       extract; (4) different sources are different runs (parallelism
       across sources stays deferred). Main recompiles on every change and
       emits the PLANNED runs as snapshots — the Jobs screen previews the
       grouping with the real command, from the same code that executes;
       planned ids stay stable as jobs join or leave a group (a new group
       inherits the id of the old one it overlaps most) and carry through
       queued/running/done.
     - **Actions.** "Run now" on a planned group admits the whole group.
       "Run only this" on a card appears only when its group has outputs
       beyond the card's own: it splits the job into its own planned run
       and admits it (a structural card still carries its output's
       siblings — rule 1 is forced). A cancelled run returns its jobs to
       pending and the compiler merges them back. Run all admits every
       planned run, oldest first.
     - **Jobs screen.** One group per run: header (source, command, status,
       progress bar, group actions Run now / Cancel / Retry / Dismiss), the
       job cards inside (per-type body; Run only this / Discard / Show in
       folder / Open in editor), the group's collapsible log at the bottom.
       The card factory stays for the bodies.
     - **What merging costs, accepted:** failure is all-or-nothing (one
       unopenable output aborts the invocation at init; a disk-full mid-run
       kills every output — every job in the run fails with the same error,
       the cleanup removes what the run touched); consent is global (`-y`
       iff some output carries consent, else `-n` — sound only because the
       planning check guarantees no unconsented existing output at spawn,
       and layer A refuses one regardless); all outputs finish together;
       the edited output defaults to the source container. Settings →
       Files & output → Output format can select MKV or MP4 and updates
       planned edited copies without changing extraction paths or admitted
       runs. Cross-container remuxes retain existing audio and video codecs.
       Subtitle conversions are applied by mapped output index when needed,
       including `mov_text` to SRT for MKV. MP4 rejects retained bitmap
       subtitle tracks and offers guidance to remove them or choose MKV.
       New text tracks
       use `mov_text` in MP4. MKV copies subtitle codecs and uses
       `-max_interleave_delta 0` on the edited output to let FFmpeg wait
       for packets from sparse streams when interleaving.
     - **Commits:** (1) ✅ layer A primitives — `RunPlan`, the progress
       parser, `buildRunArgs`, `formatCommand`, the runner's `gracefulStop`,
       `executeRun`, fixtures and tests (2026-09-25); (3) ✅ execution
       wiring (2026-09-26, pulled AHEAD of (2) by owner decision — see B
       above) — the registry (one `AbortController` per run), `planRun` as
       the compiler's seed under today's grouping, progress fan-out
       coalesced to a few updates a second, completion, cancel → abort, the
       5.8 drain, adapter validation, the real-jobs e2e on the multitrack
       asset under item (7)'s skip rule; the mock seeds went here (a
       spawned run on the demo path would fail instantly and break the
       seeded flows); (2) ✅ runs and the compiler (2026-09-26 — see B
       above) — the `Run` type and events, `compileRuns` + `planRun` as the
       compiler with the merge rules and stable planned ids, "Run only
       this", the manager's run-centric API, the mirror, the Jobs screen
       of run cards and job rows, stories and the e2e. The planning check and the consent dialog (5.5) stay
       deferred, safely: layer A's `output-exists` refusal makes an
       existing output a clean failure, never a hang.
6. ⏳ Implement real actions. Subtitle cue edits stage a structural job in the
   source’s run and write a new file while replace-the-source mode is deferred.
   - 6.1 ✅ **Drop a subtitle or audio file onto a loaded video = add stream**
     (owner request, 2026-10-05) — the first real add-stream staging.
     `useFileDrop` takes `{ onOpen, onAddStream? }` and routes by extension:
     a video (`isVideoFileName`) still opens through `openDroppedFile`; a
     subtitle or audio file (`addedStreamType`, `@shared/utils/stream-file`:
     `SUBTITLE_FILE_EXTENSIONS` = text formats only — `srt`/`ass`/`ssa`/`vtt`,
     no bitmap `.sup`/VobSub an MP4 can't carry — and
     `AUDIO_FILE_EXTENSIONS`; unit-tested, never overlapping the video list)
     goes to `addDroppedStream` — but ONLY while a file is loaded (the screen
     passes `onAddStream` then): with nothing loaded it is rejected by the
     same "Unsupported file" dialog as any other non-video file. With a
     video loaded, the rejection copy names both routes (open a video, add a
     subtitle/audio file), and the "Drop to open" overlay gained a second
     line saying subtitle and audio files are added as streams (the drag's
     file names aren't readable before the drop, so the overlay can't tell
     which will happen). `addDroppedStream` (`state/workspace.ts`) resolves
     the OS path like `openDroppedFile` (the shared `droppedFilePath`, same
     `no-path` failure) and stages a pending add-stream job for a
     `FileDescriptor` built from the `File` (path, name, extension as
     `container`, size) — through `stageAddition`, shared with the mock
     "+ Add": no confirmation (nothing is opened or replaced), main's dedup
     makes re-dropping the same file a no-op, and the staged row is derived
     like every staged change. **It waits for the probe**
     (`settledMedia`, keyed on `loadGeneration`, so a replaced file's answer
     is never taken): the edited copy places added streams after the
     source's own and so needs the PROBED source's `streamCount` — a job
     staged with the pre-probe descriptor could never be planned. After a
     FAILED probe the streams are unknown, so nothing is staged (`warn`;
     the Streams panel already shows why). `stagedStreamFromFile` now
     synthesizes an AUDIO row for an audio file (codec = extension,
     language guessed from the name like subtitles). Known limit, not
     pre-checked: the edited copy keeps the source container with
     `-c copy`, so an audio codec the container can't hold (a WAV's PCM
     into an MP4) fails at run time, with ffmpeg's log on the run card. One
     file per drop, as before (several dropped → only the first is used).
     e2e: `jobs-run.spec.ts` picks a `.srt` via 6.2 and drops an `.m4a` onto the loaded
     multitrack copy (no dialog, staged rows #7/#8, one planned run mapping
     both extra inputs), discards the audio, runs the subtitle add for real
     and reopens the edited copy — a fourth subtitle track with the picked
     file's cues; `video-playback.spec.ts` rejects a `.srt` and an `.mp3`
     on the empty state; `app.spec.ts` asserts the loaded-state copy and
     the overlay's hint.
   - 6.2 ✅ **Pick a subtitle or audio file with Streams → `+ Add`.** Main's
     `dialogs.chooseInputFile` opens a single-file picker filtered to the
     same extensions as stream drops. `stageAddStream` stages the selected
     path through `stageAddition`, waits for the source probe when needed,
     and ignores cancellation and picks for a workspace that has since
     changed. The button is available in packaged builds while a video is
     loaded and its probe has not failed. The demo subtitle file was removed.
     Selecting a staged subtitle opens its cues in the Subtitles panel and
     Timeline before the run. `media.readStagedSubtitles` resolves the active
     job's external file and uses the shared text-cue reader. The preview is
     editable and exportable as described in 6.5.
     The Preview subtitle selector offers staged tracks by title alongside
     embedded tracks. It renders their current cue edits before remuxing.
     Preview uses ASS `\an1` through `\an9` overrides to position cue text.
     Overlapping cues at the same position stack in cue order. Cues without
     an alignment override appear at the bottom center.
     Preview follows a staged subtitle by job ID and turns the overlay off if
     that addition leaves the queue.
     Staged audio is offered in the Preview and Timeline audio selectors.
     Selecting its Streams row also opens the Timeline if hidden. The Timeline
     reads peaks from the external file. Preview uses a synchronized audio proxy
     while "Convert unsupported audio" is enabled, muting the video's embedded
     audio for that selection. Removing the staged job restores the last selected
     embedded track. External reads and selection are keyed by job ID so a change
     in the staged row's displayed stream number cannot switch the audio source.
   - 6.3 ✅ **Duplicate subtitle warnings.** The Streams list compares parsed
     text subtitle cue timings and text across embedded tracks and staged
     external files. The first match in container order, followed by staging
     order, stays unmarked. Later matches have a light red row background
     and a red info icon naming the first
     stream in its tooltip. Empty or unreadable cue lists cannot match. Staged
     files are read on addition and the cue viewer shares those results.
   - **Stream reordering.** Hover a sortable row to reveal its left-aligned
     six-dot grip in place of the stream number. Drag it vertically to
     preview the new row order before dropping, or focus it and press
     Up/Down. Drops stay within each type and
     preserve the source's sequence of stream types, including mixed files.
     Dragging a selected stream moves its selected same-type peers together.
     Embedded video, audio, and subtitle tracks and pending additions can
     move. Attachments, staged removals, and additions already queued or
     running stay in place. Successive moves update one pending reorder job
     per source. The Streams panel and FFmpeg use the same order, with
     pending additions placed by job ID among the embedded streams in the
     edited copy.
   - 6.4 ✅ **Merge selected subtitles.** The Streams header shows Merge when
     two or more selected rows are all subtitles and disables it until every
     selected track has finished loading its cues. The staged add-stream job
     carries an in-memory cue snapshot from readable text tracks, including
     current embedded cue edits. Cues retain their text and independent times,
     sorted by start time with ties in selection order. Merged tracks use the
     language tag `mul` and a title joining the source language names with
     `+` in selection order, using the latest staged language tags from
     both embedded tracks and pending additions. The staged track can
     be exported through its own extract job without applying the addition.
     Ctrl+click starts either action in the serial queue. Generated inputs are
     materialized during execution under `<temp>/take-media-tool/generated-subtitles/`
     and removed after the run. Structural jobs share a sibling
     `<stem>.edited.<extension>` output and keep the original file
     intact. New text tracks use `mov_text` for MP4, M4V and MOV and WebVTT
     for WebM. MKV copies subtitle codecs, including SRT from the temporary
     file used for generated cues. The encoder, language and title are set
     by mapped output index so existing tracks, including PGS in MKV, can
     still be copied in order.
     During remuxing to a `mov_text` container, Take automatically combines
     simultaneously active lines into non-overlapping segments. MKV preserves
     independent cue timing. Cue snapshots used in the editor and for SRT
     export retain their independent timing.

     For `mul` tracks, the Timeline infers each cue's language from exact
     text matches in other loaded, language-tagged subtitle tracks. It
     tries previous matching tracks first, preserves source stream order
     for language lanes, and places unmatched cues in a separate bottom
     lane when there are matches. These labels are UI state only. The
     "Warn on overlapping cues" dropdown offers Never, Only within the same
     language (default), and Always. Same-language warnings compare against the
     previous cue in that language. Untagged single-language tracks use
     their normal cue order, and unmatched multilingual cues are skipped
     in this mode. Existing checkbox values migrate to Never or Always.

   - 6.5 ✅ **Edit staged text subtitles.** Both Timeline lanes and the
     Subtitles panel can edit cues of pending file-backed or merged staging
     jobs. Each edit updates the same job with an in-memory cue snapshot. FFmpeg
     uses that snapshot for remuxing instead of reopening the subtitle file.
     The saved revision freezes when the job is admitted to the serial queue.
     Cancel returns it to pending, where it can be edited again. A standalone
     export takes its own snapshot of the saved cues when requested.

7. ✅ **Application log (DECIDED 2026-09-25, REVISED and landed 2026-10-05
   by owner spec — supersedes the three-commit plan: no category, no
   ffmpeg bridge, transports with their own levels, a Logs screen that
   receives everything).** The application log records what the APP does;
   a run's ffmpeg output is NOT part of it — that stays on the run itself
   (`Run.log`, the coalesced `LOG_TAIL_LINES` tail on the run card, B
   above), so no `-loglevel level+info` bridge exists. What the app does
   AROUND a run is logged like anything else (the command at `debug`, the
   failure at `error`).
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
   - **Contract** (`src/shared/api/logs.ts`, `logs` namespace): `list()`
     (the IPC history), `write(level, message)` (the renderer's entries —
     validated, truncated to `LOG_MESSAGE_MAX_LENGTH`, recorded with source
     `renderer`), `showFolder()` (creates and opens the logs folder); event
     `logs.added: LogEntry` — an entry is immutable, so pushing it IS its
     full snapshot, and its `index` makes the append idempotent and
     order-tolerant (5.2's rule holds).
   - **Renderer** (`state/logs.ts`). `log` — the renderer's logger, same
     surface: formats, forwards through `logs.write`, and in dev builds
     (`import.meta.env.DEV`) also echoes to DevTools (the two `console`
     lines there are inline-disabled with their reason).
     `logUncaughtErrors()` logs the window's `error`/`unhandledrejection`.
     The MIRROR: `loadLogs()` subscribes to `logs.added` from BOOT (started,
     not awaited, in `main.tsx` — the screen must see everything, not only
     what arrives while mounted), then hydrates from `logs.list()`;
     `mergeLogEntries` (`@shared/logs`) keys by index, sorts, keeps the
     last 2000. The Logs screen's filter (`LogFilter`: text + shown levels,
     `filterLogEntries`) is an atom there, so it survives screen switches
     (not restarts). Hooks: `useFilteredLogEntries`, `useLogLevelCounts`
     (per level, the entries matching the TEXT — what checking that level
     would add), `useHasLogEntries`, `useLogFilter`, `useLogsActions`.
   - **Logs screen** (`screens/logs-screen`, nav rail bottom slot ABOVE
     About — `ScreenName` gained `logs`): header with "Show logs folder";
     a text input (case-insensitive "contains" over the message) and one
     `ui/checkbox` per level — its `LogLevelIcon`, `LOG_LEVEL_LABELS`
     (`@shared/constants`) name and count (`ui/checkbox`'s `label` became a
     `ReactNode` for this); `shared/log-list` below — a rounded clipping card
     around a separately scrolling list with theme-colored scrollbars.
     Oldest first, rows
     memoized, errors/warnings tinted, FOLLOWS new entries while scrolled to
     the bottom and stays put once scrolled up; empty states "Nothing logged
     yet" / "No log entries match". Icons `LogsIcon`, `LogErrorIcon`,
     `LogWarningIcon`, `LogInfoIcon`, `LogDebugIcon`; `shared/log-level-icon`
     colors them (danger / warn / accent / ink-soft). The nav rail gained
     `flex-none`: the screen's long lines used to squeeze it below
     `NAV_RAIL_WIDTH`.
   - **What is logged** (levels per CODING_STANDARDS.md "Logging"):
     - _App and window_ — startup (version, Electron, platform) and the log
       file path, how the window loads (dev server or build), external
       links handed to the browser, a blocked navigation and the window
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

     New code logs where it learns something worth knowing — see
     CODING_STANDARDS.md "Logging".

   - Tests: `tests/unit/logs/` — the logger (stamping, thresholds, live
     levels, detach, a throwing transport), the IPC and console transports,
     the file transport against a temp dir (lazy creation, append, live
     level, failure → off + one report, the sweep), the shared helpers
     (`formatLogMessage`, `mergeLogEntries`, filters); `tests/e2e/logs.spec.ts`
     — rail order, the startup entry hydrated, renderer entries live, both
     filters and the empty state, the file at the default `warn` and after
     switching the setting to debug, the setting persisted.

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

The hook passes `--concurrent false` so the two lint-staged groups run in order:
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
  main/       Electron main process (Node). index.ts = entry; api/ = the API
              implementations, one file per namespace (api/app.ts,
              api/settings.ts — the thin adapter over settings/, api/jobs.ts
              — the job manager's adapter: the binary resolver injected as
              the runs' ffmpeg, the quit drain, no seeds, api/media.ts — the
              open file: `open`/`close` over `fs.stat`, its queries, its
              audio proxies (`prepareAudioProxy`, the setting they follow)
              plus the `take-media://` protocol handler streaming ONLY that
              file and its proxies, with byte ranges,
              api/dialogs.ts — native OS pickers for opening videos and adding streams,
              api/ffmpeg.ts — the binary resolver's adapter, wiring it to
              settings/ and to the `ffmpeg.statusChanged` event and kicking
              off the launch resolution, api/logs.ts — `registerLogging()`,
              attaching the application log's IPC/console/file transports
              at app ready, plus `list`/`write`/`showFolder`) assembled +
              registered by
              api/index.ts — thin IPC adapters only — plus api/events.ts, the
              outbound emitApiEvent every namespace pushes through.
              settings/ = main's OWN access to the electron-store settings
              file (readSettings/readSetting/writeSetting, validated; the
              adapter and the resolver read through it; `onSettingChange`
              lets main follow a setting live). Beneath them, five
              `electron`-free folders (eslint-enforced; roadmap 5.1, 4, 5.6
              and 7): logs/ = the application logger (`log`, the ONE
              instance main code logs through, and the transport factories
              — roadmap 7), below everything else so every module may log;
              audio-proxies/ = the store of the Preview's audio proxies
              (converted per stream through ffmpeg/, cached while the file
              stays open, deleted with it, the temp folder swept — roadmap
              5.6's fourth slice);
              ffmpeg/ = the typed ffmpeg/ffprobe library (one exported
              function per app feature — the queries `probeBinaryVersion`,
              `probeMedia`, `readSubtitleStream`, `readWaveform`, the
              Preview's `transcodeAudioProxy`, and THE
              operation `executeRun` over a `RunPlan`; private/ = the
              untyped spawn runner, the error type, the parsers, the
              run-plan type, the arg builder and the command formatter),
              binaries/ = the binary resolver (which
              ffmpeg/ffprobe to spawn: configured path or system detection,
              probed; settings access injected), jobs/ = the job service
              (roadmap 5.1 B: jobs AND runs, transitions, the compiler —
              `compile-runs.ts` groups, `plan-run.ts` plans — serial queue,
              the attempts executing each run through ffmpeg/, coalesced
              progress/log on the run snapshot, the quit drain; the
              planning check is still to come). Dependency direction is
              strictly
              api/ → jobs/ → binaries/ → ffmpeg/ (→ logs/, importable by
              all of them), with audio-proxies/ between api/ and ffmpeg/.
  preload/    Preload script — bridges the allowlisted API via contextBridge
              (window.appApi) and exposes the static app constants
              (window.appConstants — contract in shared/api/app-constants.ts,
              composed from build-info.ts, the ONLY consumer of the build-time
              defines, plus the sandbox-polyfilled `process`) and the
              preload-native file helpers (window.appFiles — contract in
              shared/api/app-files.ts: `getPathForFile` over `webUtils`,
              synchronous, no IPC), nothing else
  renderer/   React web app (browser context, NO Node access). Two big parts —
              components/ and state/ — plus the screens that join them:
    assets/       Static renderer assets: main.css (the design tokens) and
                  app-icon.svg, the app icon's MASTER artwork (see "App
                  identity & build info")
    api/          Typed wrappers the state layer calls (nothing else touches IPC)
                  — one private/<namespace>.ts per API namespace (mirroring
                  shared/api/ — app, settings, jobs, media, dialogs, ffmpeg)
                  plus private/bridge.ts, private/events.ts (the
                  generic onApiEvent subscription) and private/files.ts (the
                  preload-native window.appFiles), re-exported flat by index.ts
    components/   ui/ · shared/ — see "UI architecture" below
    screens/      One component per screen (workspace, jobs, settings, logs, about). Screens
                  are components too, but sit directly under renderer/ (NOT in
                  components/): they are not building blocks — they control
                  logic, consuming the state/ hooks and composing components
                  into the view (API data reaches them through state hooks —
                  screens never call renderer/api directly).
    shared/       Renderer-wide code shared across the renderer's big parts
                  (components/, state/, screens/): types, utilities, … —
                  renderer-ONLY by design, one topic folder each. Today it
                  holds playback/ (the
                  PlaybackClock anchor + its per-animation-frame
                  interpolation hook, see "State management"), caret/ (the
                  caret-restore hook behind the stepping inputs' ↑/↓ —
                  controlled value replacement kicks the caret to the end,
                  the hook puts it back after the render), and app-constants/
                  (the AppConstantsProvider context + useAppConstants() over
                  the preload's window.appConstants, deriving isMac/isWindows/
                  isLinux and the ⌘/Ctrl key label — see "App identity &
                  build info"). Renderer-only
                  helpers belong here too; environment-agnostic pure helpers
                  still go to src/shared/utils, and the domain DATA types
                  (FileDescriptor, Job, …) live in src/shared/media and
                  src/shared/jobs since 5.7 — both processes need them.
    state/        jotai atoms + the custom hooks wrapping them (one file per
                  domain — workspace, subtitle-editing, jobs, settings,
                  navigation, app-info, ffmpeg (the binary-resolution mirror),
                  logs (the renderer's `log`, the application-log mirror and
                  the Logs screen's filter)
                  — + private/ for fixtures (mock-media), the IPC mirror
                  (jobs-sync), shared atoms and helpers) — see "State management"
  shared/     Code shared by both sides. api/ = THE API contract: one
              `<namespace>.ts` per namespace (its types, method allowlist slice and — from
              step 5 — event names, mirroring
              main/api/) composed by index.ts, which holds the cross-namespace IPC
              plumbing (channel naming, bridge builder, allowlist guard),
              constants.ts = app-wide constants (flat file until it grows, e.g.
              ABOUT_LINKS), types = unit aliases (Seconds, Bytes, …), utils/ =
              environment-agnostic pure helpers, one topic each. A simple single-file utility stays a flat
              file (e.g. utils/plural.ts); a topic only graduates to a folder with the
              components' private/ + index.ts anatomy once it needs sub-helpers better
              maintained as separate files (e.g. utils/format — the formatters behind
              ui/detail-line; pure functions over ffmpeg data, usable from any process
              and unit-tested without tsconfig gymnastics). Either way the import path
              is `@shared/utils/<topic>` (utils/file-path = separator-agnostic
              name/stem/extension/sibling helpers shared by main and the
              renderer; utils/one-of = the string-literal type guard behind
              every allowlist check; utils/video-file = the accepted video
              extensions and their MIME types; utils/stream-file = the
              subtitle/audio extensions a drop onto a loaded video adds as
              a stream (`addedStreamType`); utils/byte-range = the HTTP
              `Range` parser behind the media protocol; utils/emitter = the
              tiny typed in-process emitter main's stateful layers notify
              through). media/ and jobs/ =
              the domain DATA types (media/ also holds `MediaInfo` — what
              the probe returns — and the subtitle codec table,
              `subtitleCodecKind`/`isEditableSubtitle`: the ONE editability
              rule for the renderer's affordances and main's cue reads;
              utils/subtitle-markup = the SRT inline-tag parser behind
              ui/subtitle-text and the cue search)
              (FileDescriptor, StreamDescriptor, SubtitleCue; Job, JobOf<T>,
              JobInputs/JobSpecs/JobResults, JobProgress, JobError,
              STRUCTURAL_JOB_TYPES) as topic folders, deliberately OUTSIDE
              api/ because the ui layer consumes them — roadmap 5.7. logs/
              = the application log's data and pure helpers (LogEntry,
              LOG_LEVELS, LogThreshold, isLevelEnabled, formatLogMessage,
              mergeLogEntries, filterLogEntries — roadmap 7), same reason.
tests/
  unit/       vitest — pure logic (bridge mapping, settings guards, formatters,
              file-path helpers, the media URL and byte-range parsers; jobs/ =
              the job manager (planning and execution over a fake
              executor), the compiler's grouping and the plan builder;
              ffmpeg/ = the spawn runner against
              `process.execPath -e` as a fake binary, the version probe,
              the queries and the run operation, the parsers and the arg
              builder against tests/fixtures; binaries/ = the resolver and
              system detection over fakes; audio-proxies/ = the proxy store
              over a fake transcode and a temp dir; logs/ = the logger, its
              transports (the file one against a temp dir) and the shared
              log helpers; helpers/ = shared test seams,
              e.g. temp-dir.ts (`createTempDir`/`tempRoot`: the run's
              temp folder `<temp>/take-media-tool/unit/<pid>/`, which
              global-setup.ts creates and deletes at the end of the run),
              fake-binary.ts, which writes `#!/bin/sh` stand-ins for
              ffmpeg — `createFakeFfmpeg` replays a progress stream and
              writes the outputs it finds among its arguments — POSIX-only,
              those tests skip on Windows)
  fixtures/   Captured tool output committed for the unit tests, written
              byte-identical by `npm run fixtures:capture` (prettier-ignored):
              ffprobe/ = the ffprobe JSON of every tests/assets media file,
              plus handcrafted cases (bitmap subtitles, a font, a data
              stream); srt/ = the SRT ffmpeg writes for each text subtitle
              track of those assets; progress/ = ONE `-progress pipe:1`
              stream of a real extraction, captured by hand and never
              re-captured (its speeds and sizes differ on every run)
  e2e/        Playwright Electron — drives the built app in out/; every launch
              gets an isolated user-data dir (launch.ts) since settings persist
              on disk — like every temp file of the suite, in
              `<temp>/take-media-tool/e2e/` (temp-dir.ts), which global-setup.ts empties
              when a run STARTS; drops carry real-path Files (drop.ts) and the native OS
              dialogs are stubbed in main (dialogs.ts); ffmpeg.spec.ts covers
              the binary resolution on ANY machine (it branches on what main
              resolved and skips its persistence test when nothing was
              found); jobs-run.spec.ts previews the merged run and runs
              real jobs on a temp copy of the multitrack asset (skips
              without ffmpeg); logs.spec.ts covers the Logs screen, its
              filters and the log file's level setting; audio-proxy.spec.ts
              plays an AC-3 track through its audio proxy and covers the
              conversion setting (skips without ffmpeg)
  assets/     Real (tiny, synthetic) media fixtures committed to the repo —
              shared by the e2e suite AND `PanelVideo`'s `WithVideoElement`
              Storybook story (served at the Storybook root by `staticDirs`,
              `.storybook/main.ts`) — see roadmap 3.11
.husky/       Git hooks (pre-commit, pre-push); `_/` is husky's own, self-ignored
resources/    Runtime assets the main process imports (`?asset`) — today only
              icon.png, the rendered OS icon (see "App identity & build info")
scripts/      Maintenance scripts behind npm scripts — render-app-icon.mjs
              (`npm run icon:render`, runs inside Electron),
              capture-probe-fixtures.mjs (`npm run fixtures:capture`),
              generate-multitrack-asset.sh (`npm run assets:multitrack`) and
              generate-mixed-audio-asset.sh (`npm run assets:mixed-audio`) —
              the last three need a LOCAL ffprobe/ffmpeg (dev tools, never app
              dependencies)
out/          electron-vite build output (gitignored)
dist/         electron-builder distributables (gitignored)
```

## IPC / application API pattern (IMPORTANT)

Security invariants — never weaken these in `BrowserWindow.webPreferences`:
`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The renderer never sees
`ipcRenderer`; only the typed, allowlisted bridge (`window.appApi`), the static
`window.appConstants` object (no IPC behind it — see "App identity & build info"; renderer
code consumes it only through `useAppConstants()` in `src/renderer/shared/app-constants`,
never the global) and the preload-native `window.appFiles` helpers (`getPathForFile`,
wrapped by `renderer/api`). The renderer's CSP lives in `src/renderer/index.html`;
`media-src` allows `'self'` and the app's own `take-media:` scheme, whose handler serves
ONLY the file `media.open` accepted (roadmap 5.9) and that file's audio proxies, by random
id (roadmap 5.6) — never `file:`, never `blob:`.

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
method has `take:<namespace>.<method>` (`apiChannel`). Design and rationale: roadmap 5.2.

1. **`src/shared/api/<namespace>.ts`** — add the event to the namespace's
   `<Namespace>ApiEvents` type (`'<namespace>.<event>': PayloadType`) and its name to
   the `<NAMESPACE>_EVENT_NAMES` tuple; `src/shared/api/index.ts` composes
   `AppApiEvents`/`API_EVENT_NAMES` with the same `satisfies` + compile-time guards
   as the methods.
2. **`src/main/…`** — emit through `emitApiEvent(name, payload)`
   (`src/main/api/events.ts`: `webContents.send` to every window). Payloads are
   FULL snapshots, never deltas.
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
  or preload runs. `index.html` ships an empty `<title>`; `app.tsx` fills
  `document.title` and the top bar from `useAppConstants()` on first render,
  and the About screen renders the same object — nothing else; it is a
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
  Advanced (`ffmpeg.getStatus()`, pushed live), the one place a bug
  report's "Copy info" will read them from too. `AppInfo` therefore carries
  no `ffmpegVersion` and holds `isPackaged` only.
- About web links live in `ABOUT_LINKS` (`src/shared/constants.ts`) and use `target="_blank"`
  anchors: the main process' `setWindowOpenHandler` deflects them to
  `shell.openExternal` — links open in the system browser, never in the app
  window. Copy info and Check for updates are deferred until properly
  implemented.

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

### Component layers — strict dependency direction `screens → shared → ui`

```
src/renderer/
 components/
  ui/        Generic building blocks. App-agnostic: MUST NOT import domain types,
             state, or the app API. Could in principle be extracted as a design system.
             e.g. button, checkbox, radio-button, select (headless-ui Listbox), input,
             number-input (numeric input over `input` with declarative min/max/step
             validation — only valid values commit through `onChange` — and
             native-like ↑/↓ stepping: ⇧ coarse ×10, ⌥ fine ×0.1, ⌘/Ctrl ×100, grid-snapped
             when a `step` is declared),
             timecode-input (`hh:mm:ss.mmm` input over `input` — lenient parsing
             (`4:21`, comma fractions) committing only in-bounds values, and ↑/↓
             stepping of the unit UNDER THE CARET with number-input's modifiers,
             the caret kept in place),
             textarea, tooltip, tooltip-icon (THE standard way to attach a note to a
             label/heading: small glyph + popup, `<TooltipIcon>note</TooltipIcon>`),
             modal, card, tag, code, kbd, execution-log, progress-bar,
             badge, stepper, filter-chip, volume-bar, time-bar, empty-state, spinner,
             file-info (file name + details formatted from a structured FileDescriptor
             — THE way files are labeled anywhere in the app; extend the descriptor,
             never pass preformatted detail strings), subtitle-text (cue text with
             its SRT inline tags rendered as styling — THE way cue text is displayed;
             the editor's textarea shows it raw)
    icons/   One component per icon, named SEMANTICALLY by role, never by glyph:
             WorkspaceIcon, JobsIcon (not StopwatchIcon), SettingsIcon, VideoStreamIcon,
             AudioStreamIcon, SubtitleStreamIcon, AddIcon, ExtractIcon, RemoveIcon,
             PlayIcon, … The rendering (emoji, heroicons, custom SVG) can change freely
             without renaming — the component name is the stable interface.
  shared/    Domain-aware but PURE presentational components: props in, events out.
             MUST NOT import state (jotai) or the app API — that keeps them trivially
             testable and reusable across screens. Domain DATA types they render
             (StreamDescriptor, Job, …) come from `src/renderer/shared` (see
             "Project structure"). e.g. panel-video, panel-subtitle,
             panel-streams, stream-list-item, timeline, cue-table, run-card (one run's
             card) and job-row (+ per-type bodies, see factory below),
             log-list (the application log, following new entries) and
             log-level-icon (THE way a log level is drawn),
             settings-group, app-top-bar, app-nav-bar,
             app-status-bar (jobs summary, or the degraded-state warning that
             replaces it — roadmap 4.6), discard-changes-dialog, open-media-error-dialog
             (the two dialogs the app shell drives from the workspace state)
 screens/    One component per screen: welcome-screen, workspace-screen, jobs-screen, settings-screen,
             logs-screen and about-screen (both in the nav rail's bottom info
             slot, Logs above About).
             Screens are components too, but live directly under renderer/ rather
             than inside components/ — they are not building blocks: they control
             logic, consuming state hooks and the app API, and compose shared/ui
             components into the view. Screen-only child components live in the
             screen's private/ folder; promote them to components/shared the
             moment a second screen needs them.
```

The `ui` → `shared` arrow is one-way: `ui` MUST NOT import from `shared`, while
`shared` components are built by composing `ui` components (plus their own markup).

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

### Run cards and job rows — factory pattern

`RunCard` (`shared/run-card`) renders one RUN — the unit that executes (roadmap 5.12):
the shared shell (status tag, the source file, the run-level actions — planned: Run now ·
queued/running: Cancel · failed: Retry · finished: Dismiss — the ffmpeg command with
a top-right button that copies the full command to the clipboard and shows
the result for three seconds, the
progress bar, estimated time remaining, the error excerpt, the collapsible log)
around its job rows. While a run is active, the estimate uses its current
percentage and elapsed wall-clock time since the attempt started. `JobRow`
(`shared/job-row`) is the factory/dispatcher for ONE job inside it: the headline and a
per-type body component (`extract-stream-job`, `add-stream-job`, `remove-stream-job`,
`merge-subtitles-job`, …), plus the job-level actions (pending: "Run only this" — only
while the run holds another output — and Discard · done: type-specific, e.g. Show in
folder, Open in editor).

Pending cards with multiple jobs offer **Discard all** for that card. The
Jobs header offers **Discard all** when at least two cards are pending.
Both use `jobs.discardPlanned`, which removes the selected planned runs'
jobs in main and replans once. Queued, running, and finished runs stay in
the list.

### State management — jotai (decided)

- Atoms live in `src/renderer/state/`, one file per domain — `workspace.ts`
  (loaded media, streams panel, layout preset, playback), `subtitle-editing.ts`
  (cue edits, selection/search, timeline window), `jobs.ts`, `settings.ts`,
  `navigation.ts`, `app-info.ts`, `ffmpeg.ts` (the binary-resolution mirror,
  roadmap 4), `logs.ts` (the renderer's `log`, the application-log mirror
  and the Logs screen's filter, roadmap 7) — plus `state/private/` for fixtures
  (`mock-media`), the IPC jobs mirror (`jobs-sync`), the staged-row
  synthesizer (`staged-stream`), and atoms two domains share. Components never
  import atoms directly: each domain exposes custom hooks (`useLoadedMedia()`,
  `usePendingMediaRequest()`, `useStreamsPanel()`, `usePlayback()`, `useLayoutPreset()`,
  `useSubtitleEditing()`, `useTimeline()`, `useSubtitleOverlayText()`,
  `useRunIds()`, `useRun(id)`, `useRunJobs(ids)`, `useJob(id)`, `useJobsSummary()`,
  `useHasPlannedRuns()`, `useHasDoneRuns()`, `useJobActions()`,
  `useAudioProxy()`, `useSetting(key)`, `useThemeClass()`, `useNavigation()`,
  `useAppInfo()`, `useFfmpegStatus()`, `useFfmpegAvailability()`, `useFfmpegActions()`,
  `useFilteredLogEntries()`, `useLogLevelCounts()`, `useHasLogEntries()`,
  `useLogFilter()`, `useLogsActions()`).
- **State is the only caller of `renderer/api`** (enforced by the boundaries
  config). Components consume API data through state hooks; a state domain
  makes the call inside an atom. `app-info.ts` is the first API-backed domain
  and the model for the read shape: an async read atom calls the wrapper on
  first read and jotai caches the result app-wide. Action-triggered calls
  (probe a file, run a job) are one-line requests behind the domain's action
  functions whose RESULT comes back as data. `jobs` is the model for the PUSH
  shape: `state/private/jobs-sync.ts` subscribes to the `jobs.*` events
  through `onApiEvent` and writes `jobsAtom` from outside React, started by
  `loadJobs()` (awaited in `main.tsx`) because the shell's badge needs the
  list at all times — an `onMount` subscription suits data only a mounted
  screen shows. The jobs domain graduated this way (5.3) with its hook
  surface unchanged; the media domain is half-way (5.9): a real file is
  opened by OS path through `media.open` — an action-triggered call whose
  RESULT (the described file, or an expected failure) comes back as data,
  the result-union shape of 5.6 — and streamed through `take-media://`;
  since 5.6's first slice the streams are REAL too (`media.probe`, awaited
  right after the open, its answer applied only if the load is still the
  current one — see 5.6), while cues stay empty until the cue reads land. The `ffmpeg`
  domain (roadmap 4) is the push shape again — `loadFfmpegStatus()`
  subscribes to `ffmpeg.statusChanged`, then hydrates from `getStatus()`;
  both carry full snapshots and IPC to one renderer is ordered, so each
  simply replaces the atom — with one twist: `main.tsx` starts it but does
  NOT await it, because its first answer waits for main's launch resolution
  (binary probes, maybe a login-shell lookup) and the first paint must not;
  the atom is `undefined` until then and the shell shows no warning yet.
- Only `screens/` (and their `private/` children) may use those hooks; `shared/` and `ui/`
  are props-only (see layers above).
- **Minimal writable state; everything else derives.** Source-of-truth atoms
  are only: the pristine loaded media (nothing writes into it after load),
  the job list, the cue-edit overlay, the per-key settings, and irreducible
  UI state (selection, filter, search, layout, playback position/volume,
  timeline zoom). Streams-panel rows, staged marks, edited cues, overlay
  text, badge counts, … are derived atoms (memoized selectors, no storage).
- **Staged stream changes ARE the pending jobs (decided).** There is no
  separate "staged changes" store: staging a removal/addition asks main to
  create a pending remove/add-stream job (`stageJob`), which arrives back
  through the mirror, and the workspace DERIVES the panel's
  staged marks from the active jobs. Run-to-done or Discard on the Jobs
  screen clears the marks automatically — nothing to keep in sync.
- **Unapplied cue edits are an overlay, not a mutated copy (decided).**
  `cueEditsAtom` holds, per stream, a global offset, per-cue text overrides,
  and per-cue time shifts (kept RELATIVE to pristine ⊕ offset, so a later
  offset nudge still moves time-edited cues with the rest of the stream);
  the edited cue list derives as pristine ⊕ overlay, so the diff IS the
  state. The Subtitles panel offsets all cues in 100 ms steps by default,
  10 s with CommandOrControl, 1 s with Shift, and 10 ms with Alt. Each offset button's
  tooltip shows the current step as modifier keys change. It skips any step
  that would move a cue before zero or beyond the known media duration.
  A direction is disabled when even the 10 ms step cannot fit.
  Loaded subtitle edits stage automatically. Revert restores the source cue
  list and clears the pending edit. The icon-only Export action follows the
  Streams panel’s text subtitle extraction rule.
- **Playback position is a clock anchor, not a ticking number (decided).**
  Preview transport starts with Go to beginning and ends with Go to end.
  The speaker button mutes both native and proxy playback while preserving
  the slider level. The slider is hollow while muted, and using it unmutes.
  Preview jumps disable at their playback boundary. Frame-step buttons
  disable at their boundary while paused, since stepping also pauses playback.
  `state/workspace.ts` anchors a `PlaybackClock`
  (`src/renderer/shared/playback`): a position plus a `performance.now()`
  stamp while playing, replaced only on play/pause/seek — nothing ticks or
  polls. Everything that shows time (the transport's timecode and seek bar,
  the timeline strip, the subtitle overlay's active cues) interpolates the
  clock per animation frame via `usePlaybackPosition`, called in the
  SMALLEST component that renders the moving value — so cue boundaries are
  frame-exact. End of media is a one-shot timer at the known remaining time
  (rescheduled on every re-anchor); firing it pauses, which re-anchors the
  clock and thereby stops the rAF loops. A real `<video>` element already
  slots into the same shape, ahead of schedule, for dropped files with no
  ffprobe data (roadmap 3.10): `WorkspacePreview` commands it from the SAME
  clock atom and its `timeupdate`/`loadedmetadata` re-anchor/fill in the
  clock/duration back — ffprobe-backed real files (step 4/5) reuse this
  exact wiring, nothing to redo.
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
- **Configurable workspace shortcuts** are defined in `src/shared/api/shortcuts.ts`
  and edited in Settings → Shortcuts. The table groups global operations,
  screen selection, Workspace panels, playback, track selection, Timeline, and
  subtitle editing commands. Both Settings filters match group labels as well as commands.
  The settings store persists key/modifier
  overrides; missing entries use defaults, and null disables a command.
  A saved assignment takes precedence over a conflicting default.
  Shift+Left/Right select and seek to the previous/next cue across the
  displayed Timeline tracks and resume playhead follow. CommandOrControl+Left/Right
  use Playback's long jump span (30 seconds by default), with Command on macOS
  and Ctrl on Windows and Linux. Defaults and captured shortcuts use the same
  CommandOrCtrl modifier bit. Older macOS bindings stored with Meta still work.
  Global defaults include 1 / 2 / 3 / 9 / 0 for Workspace / Jobs / Settings / Logs / About,
  CommandOrCtrl+Enter for Run all jobs, CommandOrCtrl+O for the media picker,
  and CommandOrCtrl+W to close open
  media through the shell's normal discard confirmation. Workspace shortcuts
  require loaded media and the active Workspace screen. Q / W / E / R toggle
  Preview / Streams / Subtitles / Timeline. Z / Shift+Z cycle the Timeline
  cue move modes forward / backward, wrapping through one cue, all cues,
  this and later cues, and this and earlier cues. C resumes Timeline
  follow; A / Shift+A cycle preview audio (also the waveform source), and
  S / Shift+S cycle preview subtitle tracks, wrapping through none as the first option.
  N adds a cue at the playhead, CommandOrCtrl+F focuses the Subtitles search,
  and - / = zoom the Timeline out / in. Focused text inputs, text areas, and
  editable content own their keystrokes.
  New Shift-modified printable bindings also store the physical key code.
  Their displayed label comes from Chromium's keyboard map, falling back
  to the character reported at capture. The renderer's shell mounts one
  shortcut manager that calls existing workspace
  actions and suspends dispatch while a cell listens for input.
- **Settings persist on disk, main-owned** (roadmap 3.17): an `electron-store`
  file (`settings.json` in `app.getPath('userData')`, atomic writes) behind
  the `settings` API namespace (`getAll` + `set`, both validating against the
  contract's per-key guards). `state/settings.ts` is a write-through cache —
  one `settingsAtom` holding the whole `AppSettings` object, per-key derived
  write-through views behind `useSetting` (components), `readSetting` /
  `writeSetting` (non-React state code) — seeded by `loadSettings()`, which
  `main.tsx` AWAITS before the first render so the stored values are in place
  for the first paint. `useThemeClass()` (called once by the shell) toggles
  the `dark` class on the document root from the cached theme — the same
  mechanism as Storybook's theme toolbar. The root's CSS `color-scheme`
  follows the class so native scrollbars match the active theme. The
  MAIN-OWNED keys (the binary
  paths, roadmap 4.3) have no per-key view: every accessor is typed over
  `RendererSettingKey`, and `settings.set` rejects them — main writes them
  through `ffmpeg.setPaths`, and main reads its own store through
  `src/main/settings`. `theme: 'system'` follows the OS
  via a `prefers-color-scheme` media-query listener (Chromium tracks the OS
  theme live). Remembered UI state that must survive a restart (`layout`)
  is just another key of the same object — no second store.
- React context is not used for app state (only where a library mandates a
  provider) — one deliberate exception: `AppConstantsProvider`
  (`renderer/shared/app-constants`) injects the STATIC app constants. That
  carve-out doesn't touch this rule's rationale (constants never change at
  runtime, so there is no re-render fan-out) and buys injectability: Storybook
  supplies toolbar-driven values, tests their own. Anything that changes while
  the app runs stays in jotai.
- **Navigation is an atom, not a router (decided).** No react-router: a packaged Electron
  app has no meaningful URL (deep links, history chrome and `file://`-vs-`HashRouter`
  friction all argue against it), and an atom is writable from outside React (native
  menu items, IPC) exactly like the job atoms. `state/navigation.ts` holds the
  `ActiveScreen` state: a base `{ screen: ScreenName }` that each screen's variant
  extends with its own parameters (the desktop analogue of `searchParams`), forming a
  discriminated union over `screen`. `SettingsActiveScreen` carries the first
  parameter — an optional `section` id the screen scrolls to on arrival (the
  status bar's ffmpeg warning lands on `advanced`); the other variants are just
  the base, extended when a screen needs parameters (e.g. `highlightJobId` for
  Jobs). Screens and the shell consume it via `useNavigation()` only.
- The boundaries rule blocks `shared/` → `state/` even for type-only imports (verified),
  so a `shared` component that needs a state-layer type declares its own structurally
  identical copy with a cross-reference comment (e.g. `AppNavBarScreen` mirrors
  `ScreenName`); structural typing joins them at the shell/screens layer. Don't relax
  the rule for this — the duplication is the cheaper coupling. Domain DATA
  types need no mirror since they live in `src/shared` (`media/`, `jobs/` —
  importable by components and state alike); only view-state unions get mirrored, and
  the state side mirrors the component (`state/workspace.ts`'s `StreamFilter`
  mirrors `panel-streams`', `WorkspaceStreamItem` mirrors `PanelStreamsItem`).

### Minimum sizes (content-driven)

- Workspace panel minimum widths must fit each card header's content: the
  title plus the action buttons, which must never clip or hide — everything
  below a header may shrink or truncate instead (e.g. a stream row's title
  ellipsizes). The measured values live in `PANEL_MIN_WIDTHS`
  (`src/shared/constants.ts`, docs there say how to re-measure) and are the
  workspace grid's `minmax()` column minimums. Preview has a 437px minimum
  to fit its transport, which switches to two rows below a 610px panel width.
  The grid scrolls horizontally when the display is too narrow to fit them.
- The native window starts at the `WINDOW_MIN_WIDTH` floor based on Preview
  - Streams. In the loaded Workspace, main raises the minimum as needed
    for the visible columns' minimums, nav rail, grid padding and gaps, and
    window frame, up to the display's work-area width. A smaller normal
    window grows to the new minimum. Hiding columns or leaving the Workspace
    lowers the minimum without shrinking the window.
    The baseline height (`WINDOW_MIN_HEIGHT`) is 3/4 of the baseline width.
    Showing the Timeline adds its minimum row height and gap, up to the
    display's work-area height. Hiding it restores the baseline minimum.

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

- Keep ternary expressions out of JSX. Assign conditional values or elements
  to named constants before rendering and reference those constants in JSX.

- **[CODING_STANDARDS.md](./CODING_STANDARDS.md)** holds directives more granular than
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
  (see "Git hooks"), so a red typecheck or lint blocks the commit rather than the review.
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
    main's electron-free layers (roadmap 5.1, 4, 5.6 and 7)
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
  - `audio-proxies/` — the app's (roadmap 5.6's fourth slice): one folder per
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
- Every `components/ui` component has a colocated `<name>.stories.tsx`; add/update the
  story whenever a component's API changes. Browse with `npm run storybook`.
- TSDoc is mandatory on every exported function/component and on every prop/field of
  exported types (`@param` for all params, `@returns` unless void, `@example` when
  usage isn't obvious) — full rules in
  [CODING_STANDARDS.md](./CODING_STANDARDS.md#comments--tsdoc).
- Deliverables/decisions that change how the repo works get reflected HERE, same commit.

## Known TODOs / deferred decisions

- macOS entitlements (`build/` buildResources dir, still empty — the app icon is done,
  see "App identity & build info") — before first real release.
- **Replace-the-source mode (DISCUSSED 2026-09, DEFERRED — an improvement AFTER every
  basic feature works, not part of steps 5/6).** Today every run writes a NEW file and
  the source stays byte-identical (roadmap 5.5). The wish: edits that FEEL in-place —
  save subtitles/streams into the media you're looking at. Facts to remember when it
  comes up:
  - ffmpeg CANNOT edit a container in place. Every remux demuxes and muxes the whole
    file; cues are packets interleaved in clusters between video/audio, so "change a
    few subtitles" is a full rewrite with EVERY tool (`mkvmerge` too — only
    `mkvpropedit` edits Matroska headers/tags/chapters/flags/attachments in place,
    and it's another binary that can't touch stream content). The full-copy I/O can
    be hidden, never avoided.
  - Therefore the mode is write-then-swap: ffmpeg writes a temp file in the SOURCE'S
    folder (same volume — a cross-volume rename is a copy and stops being atomic),
    the job verifies a clean exit, then main renames it OVER the original in ONE
    atomic `rename` (owner-agreed) — never "delete the original, then rename": a
    crash in between leaves the user with no file. ffmpeg must never be given the
    source itself as output (it truncates the input before reading it).
  - Disk space: free space equal to the source is needed until the swap completes.
  - Windows locks open files: the renderer's `<video>` holds the source open and a
    rename over it FAILS there — the swap must release the media first (unload →
    rename → re-probe → reload). Reloading after the swap is needed on every
    platform anyway, since the streams changed.
  - The planning check (5.5) treats this mode as consent for the source only; the
    temp path is always fresh, so the run still uses `-n`.
  - Subtitle edits currently apply when the pending job runs and writes the
    edited copy. Replace-the-source mode would publish that output to the
    source path and reload the workspace.
  - Shape when implemented: a setting ("When applying changes: create a new file /
    replace the original", default new file) with a per-run override later.
  - The cheap subtitle path stays the sidecar export (`<stem>.eng.srt` next to the
    video — every common player picks it up): fixing a few lines never needs a remux.
- **"On start" setting + `session.json` (DECIDED — lands with step 5's real file open,
  deliberately not before: until a file can be reopened by path there is nothing a user
  could see restored).** A SECOND `electron-store` file, `session.json`, behind its own
  `session` API namespace — never mixed into `settings.json`: machine state that changes
  constantly and grows, vs. user preferences. It holds everything needed to restore a
  working session: the open file, its layout, the pending/queued jobs (a job RUNNING at
  shutdown can't resume — it comes back as pending), and later more (recent-files history,
  …). Consumed by a new **On start** setting (a preference, so `settings.json`) in a new
  "General" section — first in the index, re-order once it grows — with the options
  `Restore last session` | `Show the empty workspace` (final copy to settle then; "Start
  with an empty workspace" is a candidate). PRECEDENCE: restoring a session re-applies the
  SESSION's layout; the "Default layout" setting (3.17) applies only when NEW media loads
  (the per-load seeding in `resetWorkspace`) — which is also where the empty-workspace
  option leads. `layout` (today a `settings.json` key) is session-like state: decide
  then whether it moves over. **Crash recovery (later):** track whether the previous run
  shut down cleanly (a flag cleared at boot, set on `before-quit`); an unclean previous
  run with On start = empty workspace offers a dialog on launch — _"The app was not closed
  properly, do you want to restore the last session?"_ — so `session.json` also protects
  against crashes, not just deliberate restores.
- **Extraction file formats by codec (deferred to the extract operation,
  5.11 item 6).** `extractOutputPath` derives `.srt` for EVERY subtitle
  stream, which only holds for text subtitles converted through `-c:s srt`
  (the wireframe's command). With real codecs flowing in since 5.6, the
  extension must follow the codec — `-c copy` keeps `ass`/`webvtt` as
  `.ass`/`.vtt`, and bitmap streams become `.sup` (PGS) or `.idx`+`.sub`
  / an `.mks` (VobSub) — and the copy-versus-convert choice is the extract
  command's: the run plan's `ExtractCodec` (`copy` | `srt`, 5.12 commit 1)
  is where it lands. Until then the row's Extract button is DISABLED for bitmap
  subtitles (tooltip: "Bitmap subtitles can't be extracted yet"), the
  `extractStream` action refuses them too, and the follow-up re-enables
  the button with the right extension.
- **Audio proxy follow-ups (landed 2026-10-05 "to see how it goes" — roadmap 5.6's
  fourth slice; none decided).** Measured: ~15–25 s and ~110 MB for a two-hour 5.1 film
  with libopus, about twice that on the AAC fallback; most of it is reading the file.
  Candidates if it proves slow in use: (a) read the WAVEFORM of a proxied track from its
  proxy (a ~100 MB file instead of the multi-GB container); (b) ONE ffmpeg pass writing
  both the proxy and the waveform PCM (two outputs, one demux); (c) cancel a conversion
  in flight when another track is selected (today it finishes into the cache, the
  waveform's rule — a per-query cancel would need its own `media` method); (d) start
  playback before the conversion ends (a growing file, or on-demand segments from the
  playhead) — the real fix for "slow", and the most work; (e) keep proxies across
  reopening the same file (keyed by path + size + mtime) instead of deleting them on
  close.
- CI workflow (lint + typecheck + test on push) — once a remote exists.
- Runtime validation of IPC payloads (e.g. zod) — before real file operations. (The
  `settings` and `jobs` namespaces already validate their own by hand —
  `isSettingKey`/`isSettingValue`, roadmap 3.17; `isJobType`/`isJobSpec` +
  `isFileDescriptor`/`isStreamDescriptor`, 5.3; `media.open` rejects a non-absolute
  path, 5.9; the zod question is about the richer file/ffmpeg payloads to come.)
- **React DevTools in the app's own DevTools — tried, doesn't work, don't
  re-attempt without a new upstream fix.** `electron-devtools-installer` DOES
  load the extension (confirmed via `session.defaultSession.extensions.getAllExtensions()`),
  but its "⚛ Components"/"⚛ Profiler" panels never render: React DevTools
  7.x is Manifest V3 and needs `chrome.scripting.registerContentScripts()`,
  which Electron has never implemented (tracked upstream:
  [electron/electron#37876](https://github.com/electron/electron/issues/37876),
  [electron/electron#36545](https://github.com/electron/electron/issues/36545);
  React's own side: [facebook/react#25843](https://github.com/facebook/react/issues/25843)).
  Devtron is unaffected — it only uses old-style static `content_scripts`, no
  `chrome.scripting` calls. Revisit only if Electron ships `chrome.scripting`
  or React DevTools regains a non-MV3 Electron-compatible build; the
  standalone `react-devtools` package (separate window + a dev-only
  `<script src="http://localhost:8097">` tag, no Chrome-extension machinery)
  is the fallback if this is needed sooner.
- **Generic `ui/Table<T>` (owner-preferred design, deliberately deferred).** Today the
  only table is `shared/cue-table`, which styles a raw `<table>` inline; wrapping it now
  would be over-engineering. Once the app accumulates several tables, refactor them onto
  a config-driven generic `components/ui` table (a pattern the owner has used
  effectively across large projects):
  - `Table<T>` accepts `items: readonly T[]` plus a `columns` array of column
    definitions; each column declares its `label: ReactNode`, a `Renderer` component
    (`FC<{ item: T; rowIndex: number }>`) that renders the cell from the typed item,
    and optionally a `sorter(a: T, b: T): number` (column is sortable when present).
  - Column options grow as needed — e.g. `tooltip: string`, always presented the same
    standard way (`ui/tooltip-icon`).
  - Table-level props: `getRowKey({ item, rowIndex }): string` for React keys, the
    default sort column + direction (`'asc' | 'desc'`), and more as needed.
  - Generic components can't use `FC` — follow the generic-arrow exception in
    CODING_STANDARDS (like `Select<T>`).
