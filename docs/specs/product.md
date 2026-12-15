# Take product specification

Take inspects media streams, stages stream and subtitle edits, and extracts streams. Actions declare accepted inputs and can be added without reworking the shell. Stream work defaults to lossless remuxing. See [Jobs and output](#jobs-and-output) for exceptions and output safety.

Take refers to a film take and to 竹, the segmented bamboo stalk. The app icon is a clapperboard with a bamboo clapstick. The accent is bamboo green.

## Open, replace, close, and resume

- Welcome shows the icon and product name, the native video picker and drop area, and a demo entry in unpackaged builds. Open media also works from the top bar. The loaded Workspace accepts file drops across its grid and shows an overlay below the toolbar while a file is dragged. The overlay mentions audio and subtitle additions. Only the first dropped file is used. Unhandled drops elsewhere cannot navigate the window.
- Check the extension before asking to discard work. Unsupported drops name the file and explain the accepted routes. A file without a disk path, a missing file, a non-file, or an unreadable file gets an open error and leaves the current workspace intact. The picker opens before the discard question. Cancelling it or requesting another open while a dialog is up leaves the workspace alone.
- When closing, replacing, or deliberately reopening the same file, confirm if staged changes or unapplied cues on any stream would be lost. Confirming discards the relevant pending or queued work. Running and finished jobs survive as history. Cancel, Escape, backdrop, and close leave the workspace intact. The confirmation names the affected files where applicable.
- The file chip and playback can appear while Streams displays “Analyzing streams…”. Report probe failures in the panel. A playback error is detected after replacement and can close the newly opened file. The preceding workspace has already been unloaded, with any staged changes handled by its confirmation.
- Welcome lists successfully opened paths newest first and moves reopened items to the top. Check availability when Welcome opens and on window focus. Missing items are dimmed, struck through, and disabled. Entries are numbered from 1 in a separate column, with paths under filenames. The list scrolls below its fixed heading and open area.
- Settings → Files & output → Recent files defaults to 10. Accept whole numbers from zero and save on Enter or blur. Lowering the limit prunes history. Zero disables it. On startup defaults to Resume open file and also offers Welcome screen. Closing clears the resume path, quitting with a file preserves it, and history is independent. A missing saved file is logged and cleared without a dialog. Welcome mode clears the resume path. See [FFmpeg setup](#ffmpeg-availability-and-setup) for startup exceptions.

## Shell and layout

- Take has no application menu on any platform.
- The top bar centers the file chip contents and offers a close button. The fixed-height status bar stays on one line and shows the active run percentage once reported. The Jobs rail entry has a badge. Show Run jobs in the Workspace toolbar only while planned runs exist. It starts Run all and leaves Workspace open.
- File paths in the shell, Jobs, FFmpeg settings, and cache settings stay on one line and prioritize the suffix with an ellipsis. Absolute paths preserve the root and relative paths split at the first separator. Shell bars show the filename and reveal the full path on hover. Square bordered controls copy the absolute path or open its folder. FFmpeg paths appear below the binary name and version.
- All and Video + Subs put Timeline across the lower row. Default layout is Restore the last layout, with Video + Streams as the initial layout before one has been remembered. The fixed choices are All, Video + Streams, and Video + Subs. Apply the choice at each file open. The remembered layout follows the last visible arrangement, including subtitle selection's automatic switch.
- Presets reset visibility and proportions. Preview, Streams, Subtitles, and Timeline toggles preserve saved shares. Resize gaps by mouse or keyboard. Visible columns share available width proportionally and the last takes the remainder. One row fills the height. Panels outside the preset start with All's proportions and affected-axis resizes are temporary. Restore-last mode saves completed resizes of enabled panels.
- Keep header actions visible. Preview uses two transport rows below 610px. Respect panel content width and minimum row heights of 200px above and 120px for Timeline. Scroll horizontally when needed. The default window size is 1024 × 720. Its minimum is the Video + Streams width floor and a height three quarters of that width. It raises the floor to fit visible columns or Timeline up to the display work area. A smaller normal window grows, and reducing the floor leaves its actual size alone.
- Take remembers the size and position of the window in its normal state as it moves or resizes. On reopening, if the saved bounds are entirely outside every connected display's usable area, Take keeps the saved size and uses the default window position.
- A screen crash or uncaught renderer error shows a recovery view with shell bars still mounted. Recover screen remounts active content.

## Settings, shortcuts, About, and logs

- The window title shows the app name and version, for example `Take v0.1.0`. The top bar shows the app name. Portable launches append ` (portable)` to the window title and record `Portable mode enabled` at info level in the startup log.
- Packaged Windows and unpacked Linux builds support self-contained mode. Place an empty `.portable` file beside the executable before launching it from a writable folder. Take keeps settings, logs, its default media cache, managed FFmpeg downloads, Chromium data, and temporary files in the adjacent `data/` folder. A custom cache folder and job output paths still use the locations the user chooses.
- Settings uses a fixed title and a narrow card with a scrolling section index and text filter. Index links scroll the settings column. The active link has an accent left border and its section title has a text-width accent underline. Hide the active highlight when everything fits. Each section uses a separate panel card without an internal heading divider.
- Match filter text against section or row labels and topic synonyms. Show all rows for a section match and only matching rows for a row match. Unmatched sections leave the body and index. Theme defaults to System and follows the OS. Theme changes are live. Shortcut hints in settings sit behind tooltip icons.
- About shows app identity, version, commit, and build information, with links to the repository, issues, releases, MIT license, and third-party notices. License files open in the OS viewer. The live FFmpeg versions are in [FFmpeg settings](#ffmpeg-availability-and-setup).
- About displays the Take update check status, with a manual check icon if no check has run this session. A round accent badge with an upward arrow marks its navigation icon when a newer version is available. Windows NSIS installs and Linux AppImages can download an update in Take and restart to install it. Active jobs block restart, and unapplied edits trigger the usual quit confirmation. Other builds link to the matching release download when available or to the release page.
- Settings → Updates has independent schedules for Take and FFmpeg. Both offer Never, On startup, Every 7 days, and Monthly. Take defaults to On startup and FFmpeg defaults to Every 7 days. Successful manual checks count toward the periodic schedules.
- Logs sits above About in the rail, with Show logs folder, a case-insensitive message filter, and per-level checkboxes showing counts for the text match. Filters survive screen switches. Entries are oldest first, with tinted errors and warnings. Follow new entries while at the bottom and hold position when scrolled up. Distinguish “Nothing logged yet” from “No log entries match”. Run output stays on the run card.

## Shortcuts

Settings → Shortcuts groups global operations, screens, Workspace panels, playback, track selection, Timeline, and subtitle editing. Both filters match group labels and commands. Missing overrides use defaults, a disabled binding clears the command, and a saved binding wins over a conflicting default. Focused editable content generally owns its keystrokes.

- Global defaults are 1 / 2 / 3 / 9 / 0 for Workspace / Jobs / Settings / Logs / About. CommandOrControl+Enter runs all jobs. CommandOrControl+O and +W open the media picker and close media through the standard discard flow.
- Workspace shortcuts require loaded media and the active Workspace. Q / W / E / R toggle Preview / Streams / Subtitles / Timeline. A and Shift+A cycle audio, and S and Shift+S cycle subtitles including None.
- [ and ] select cues starting strictly before and after the selection anchor, respectively. Shift+[ and Shift+] deselect those cues. C resumes follow. Shift+Left/Right select and seek to the previous or next displayed cue and resume follow. Hold either shortcut to keep stepping through cues. CommandOrControl+Left/Right use the long jump span, which defaults to 30 seconds.
- G toggles Snap cues. L toggles Link cue edges. N adds a cue at the playhead, and minus/equal zoom out/in.

CommandOrControl means Command on macOS and Ctrl elsewhere. CommandOrControl+F opens Find and replace for the active editable subtitle track. CommandOrControl+Shift+F focuses the cue table search. CommandOrControl+D distributes the selected cues. Delete removes every selected cue on the active editable track and does nothing when the selection is empty. See the [shortcut definitions](../../src/shared/api/shortcuts.ts) for other default bindings.

- CommandOrControl+C copies selected cues to the app clipboard, which survives opening another media file. Copying with an empty selection keeps the previous clipboard contents. CommandOrControl+V pastes into the active editable subtitle track, placing the earliest copied cue at the playhead and preserving all cue durations and relative timing. Paste selects the inserted cues. Both shortcuts leave focused text fields to their normal copy and paste behavior.
- CommandOrControl+Z undoes the latest pending workspace action and CommandOrControl+Shift+Z redoes it. Both bindings can be changed in Settings → Shortcuts and work in Workspace and Jobs. The history holds up to 100 actions for the current workspace, across tracks and pending jobs. A new action clears Redo. Bindings that include CommandOrControl also work while the cue text editor is focused. Other text fields keep their native undo and redo.

## Streams

### List and Info

- The compact type filter shows All or the active type icon when closed and full labels when open. Attachments appear under All. Header controls keep equal heights and rows reserve at least 48px for both text lines and action buttons. Info opens without modifying selection and shows the type icon.
- Info shows video length, video data rate and container total bitrate when available, and the full codec name for audio and subtitles. Expand the original probe metadata on embedded streams. For staged streams show the available metadata and source size.
- Settings → Streams → Show stream size can hide sizes, offer Calculate size on click (default), start measuring on Info open, or measure as soon as a file opens (Always). A single scan measures all embedded streams. Show running packet byte totals excluding shared container overhead. Attachments use payload size.
- Settings → Advanced exposes the cache folder and limits. The default displays as `<userData>/.cache`, the user-data folder as `<userData>`, and descendants use that prefix. The picker opens at the resolved location and the folder button opens it in the system file manager. The media cache defaults to 30 days unused, 1024 MB and 10 sources, evicting least recently used sources. Setting a media cache limit to zero removes that restriction. Cache max size shows current media cache usage. Clear cache folder removes media cache records and preserves downloaded subtitles.

### Selection, metadata, and ordering

- Plain-click selects one row and Ctrl-click toggles selectable rows including staged additions in click order. Clearing the first selection promotes the second. See [Playback and subtitles](#playback-and-subtitles) and [Jobs and output](#jobs-and-output) for contextual header actions.
- Video, audio, and subtitle tracks support staging edits to Language and Title. The searchable single-select picker shows preferred languages in Settings order, then Multiple languages and alphabetical options. Show the current tag first with a green checkmark. Move a preferred selection to the top of Preferred languages. Otherwise show it above the groups and also mark its normal entry in Others when available. Clicking the current language clears the tag. Clicking another replaces it. Only Settings edits preferences. Use three-letter tags. Recognized dot-separated language tokens include a whole filename stem such as `ja.srt`. A manual language overrides inference, and a manual title overrides Organize's title. Edits follow their original stream or staged addition when reordered.
- Show a light-outlined rectangular flag for recognized explicit regions and configured language defaults such as Russian → RU. Bare Arabic, English, Spanish, Portuguese, French, German, Dutch, and Chinese use diagonal pairs SA/EG, US/GB, ES/MX, PT/BR, FR/CA, DE/AT, NL/BE and CN/TW. Other unknown or ambiguous tags use text. For `mul`, recognized language names in a plus-separated title show their flags in title order. Share this display across Streams, the Subtitles header, Preview track selectors, and Timeline waveform options.
- Hover a sortable row to reveal a six-dot grip in place of the stream number. Drag vertically to preview order or use Up/Down on the focused grip. Move only within a type, preserving existing type positions, including in mixed files. Dragging a selected track moves its same-type selected peers together. Embedded video, audio, subtitle tracks, and pending additions can move. Attachments, removals, and admitted additions stay put. One pending reorder per source applies to both the list and the edited output.
- Consecutive stream drags form one Undo step, restoring the order before the first drag. A keyboard reorder is one step per press. A different recorded action or using Undo or Redo ends the drag group.

### Add and organize

- Drop supported audio or text subtitle files (SRT, ASS, SSA, VTT) onto loaded media or use Streams → + Add for the same filtered native picker. Unsupported files are rejected before changing anything. The picker is available for loaded media with a probe that has not failed. Cancelled or stale picks do nothing. Wait for the current probe before staging, skip on failure, and ignore duplicate adds for the same file. File drops without a loaded video follow the unsupported-file flow.
- The preferred language list starts empty. Its picker offers the 178 ISO 639-1 base languages with configured flags and built-in English names, excluding existing selections. Old unflagged preferences are dropped in place. Rows support keyboard reordering and removal. Searching Settings for Organize finds these controls.
- Find subtitles beside the Streams filter opens Download subtitles. Prefill an editable name from the filename stem with separators replaced by spaces. Restore a nonempty language selection for the loaded file. Otherwise preselect preferred languages or the system language, excluding active embedded and staged subtitle languages. Show flags beside selected languages. Hover or focus a selected language to reveal its remove icon and activate it to deselect that language. In the picker, group preferred languages first in Settings order and show selected languages first among the other choices. Search only on request and show results in a table with a fixed header, unchecked files, language flags, and an Info column for frame rate, hearing-impaired status, and release name when available. Show subtitle frame rates in red when they differ from the video frame rate by more than 0.02 fps. Start in provider order. Sort by language or subtitle name. Keep the sort direction when switching columns and reverse it when clicking the active column. The header checkbox selects all loaded results when none are checked and clears any existing selection. Show a mixed state for partial selection. Click a result row or its checkbox to toggle selection. Shift-click applies the new checked state to the range from the previous click in the current sort order. Load more preserves checks. Lock search and selection controls during downloads. Show the selected count and remaining download allowance by the dialog buttons. Include the number of files to download when the selection contains cached subtitles. Show a warning beside the count when the selected uncached subtitles exceed the remaining allowance. Use a narrow download-icon column with a checkmark for subtitles available locally, including those downloaded in the current batch. Keep the selection checkboxes visible and use distinct row backgrounds for each combination of selection and local availability. Replace the allowance with a progress bar for batches of two or more. Keep failed and skipped downloads checked after a partial batch so they can be retried. Stage checked downloads with their reported language and show search errors in place of results.
- Reuse downloaded subtitles by OpenSubtitles file ID across searches, media files, and app launches. A cached-only selection uses Add subtitles and does not spend download allowance. Cached files remain usable in mixed batches after the allowance runs out. Advanced settings limits the persistent subtitle pool to 100 files by default. Zero removes the file count limit for each provider folder. The next search or subtitle batch removes the least recently used entries above the limit.
- Settings → Connections stores the OpenSubtitles account and saves credential edits automatically and shows a masked placeholder for a saved password. Test connection verifies the saved account and shows the remaining download allowance. The download dialog offers the same setup when credentials are missing.
- Organize is disabled without preferred languages and explains how to enable it. It orders audio and subtitles in their existing type positions: preferred languages, merged tracks, then unlisted languages. Within one language, canonical titles come first, then unnamed tracks, then custom titles. Other ties keep their order. Reconcile saved order with live rows and append tracks without a live placement.
- Name streams defaults to Don't change. Add name when missing fills blank titles with the canonical language name and corrects casing. Remove name when canonical clears matching titles, ignoring case. Remove streams matches case-insensitive single-line title substrings of up to 256 characters against existing titles before edits, even for preferred languages.
- Purge Audio streams and Subtitle streams both default off. Their tooltip describes removing tracks outside preferred languages and retaining unknown languages. Purging keeps merged and unknown-language streams, skips embedded streams already marked for removal, and discards a matching pending addition. Ctrl-click Organize starts the structural group.

## Playback and subtitles

### Preview and waveform

- Normalize waveform is enabled by default. Toggle it from the Timeline toolbar before Center or from Settings → Subtitles. After the selected track's waveform finishes loading, scale its 99th-percentile peak to full display amplitude and cap higher peaks at that height. Use one scale for both channels and every zoom level. If the percentile is zero, keep the original scale. Audio levels in playback and exports are unaffected.

- Use a black video canvas in both themes. Shorten closed track labels as space runs out. The Preview and Timeline share audio selection, and Timeline uses a label for a single audio track. Playback duration controls the seek bar, Timeline extent, and end-of-media behavior. Descriptive duration can come from the container. Paused seeks and frame steps apply exactly. Go to beginning and Go to end bracket the transport. The speaker mutes native and proxy audio while preserving slider level. A muted slider appears hollow and using it unmutes. Jumps disable at their playback boundary. Frame steps pause playback and disable at a paused boundary.
- Staged audio appears in both selectors. Selecting its row reveals Timeline, waveform reads the external file, and removing the staged selection restores the last embedded track. Track selection survives changes in the displayed staged track number.
- Preview track options follow Streams order and reflect staged titles, language tags, additions, and removals. Removing the active subtitle turns off its overlay while the removal is staged. If the active audio track is removed, Preview and Timeline fall back to the default remaining embedded audio track, or the first remaining embedded track when no default remains.
- Convert unsupported audio defaults on in Settings → Playback. Preview mutes embedded audio when playing a converted copy of the selected track. Show queued, converting with percentage, failed with reason, or off with a Settings link. A cache hit avoids showing conversion. Turning the setting off cancels conversion in flight and leaves a ready copy playing. Deselecting a queued track skips it and an active conversion can finish into cache.
- Timeline reads only the selected waveform, keeping two channels for stereo and multichannel sources and one for mono sources. Stereo when available is the default display mode and draws left up and right down. Mono takes the louder channel in each bucket and mirrors it around the center. Changing display modes reuses the same decoded peaks. While waiting for the first peaks, show a pulsing lane and a reading note without a spinner. Draw peaks from the start of the audio track as they arrive, and keep the reading note until the waveform is complete. A pan or seek can show a flat lane until decoding reaches that region. A cached waveform appears in full. On failure, show a flat lane and no-waveform note with the reason.
- Staged subtitles are available by title in Preview and show current edits. Removing a selected addition turns its overlay off. ASS alignment overrides position cues in nine positions, stacking overlapping cues at one position in cue order. Default is bottom center. Table, Timeline, and Preview render supported bold, italic, underline, strikeout, and primary color markup. Preview also honors face and size tags. Edit raw text and search without markup.

### Cue editor

- Embedded text subtitle cues load asynchronously in a single pass and become available together. A selected text track opens while reading with “Reading cues…” or a failure message. Bitmap and unknown codecs are non-editable. Disabled bitmap Extract explains the limitation. With no text selection, an open Subtitles panel explains the unsupported selection in place of editing controls.
- The first two selected editable subtitle tracks populate Timeline. Subtitles starts on the first and follows Timeline selection without reordering tracks. Selecting a block reveals its row with minimal scrolling and clears a search that hides it. Table sorting by start preserves cue identity, and filtering preserves chronological numbering.
- Edit text, start and end timecodes, and duration in seconds. Changing duration moves the end. Offset all cues in default 100ms steps, 10s with CommandOrControl, 1s with Shift, and 10ms with Alt. Tooltips reflect current modifiers. Skip a step that would cross zero or the known media duration, and disable a direction if even the 10ms step cannot fit. Hover or focus a row for Add cue after and Remove cue. A new cue starts at the preceding cue's end and is selected. The header adds at the playhead even in an empty staged SRT.
- Edits stage automatically with one job per source track or update the original pending addition. Keep current cues visible everywhere including during staging failures. The stream shows “edited” and Revert subtitle edits in the More subtitle actions menu asks for confirmation. Manually restoring original cues also removes the edit job or leaves the underlying add. Removal supersedes replacement. Queuing freezes the revision, cancellation reopens pending edits, and standalone export gets its own snapshot.
- Typing in the cue text editor is one Undo step until focus leaves the editor or the selected cue changes. Text edits to different cues undo separately.

- The vertical three-dot More subtitle actions button is the rightmost header control, after the subtitle offset controls. Its menu shows Convert fps when a track supports conversion, followed by Find and replace, Export subtitle cues, and Revert subtitle edits. Each action has an icon before its label. Export follows the text subtitle extraction rule. Convert fps opens the dialog for the active editable track. The From and To selectors both offer 23.976, 24, 25, 29.97, and 30 fps, plus any known source or media rate outside that list. Both selectors end with Custom, which shows a decimal FPS field limited to 12 characters below the selector and accepts values greater than 0 and less than 1000. From defaults to the latest conversion’s target or the OpenSubtitles rate when available. To defaults to the media rate when available. Require two different rates to convert. Scale cue start and end times by From divided by To and round to milliseconds. Preview, Timeline, and output use the edited times. Reverting cue edits restores the original source rate if known.

- Find and replace searches literal text in the active editable track, case-insensitively unless Match case is checked. Search starts at the first match in the selected cue, or at the first cue when none is selected, and continues in chronological cue order without wrapping. Find previous and Find next select the matching cue and highlight the matching span in the cue editor, including successive matches within one cue. Select all selects every matching cue, makes the earliest match active, and centers the Timeline on it. If no cues match, show “No cues matched the given text.” Replace edits only the selected match and selects the replacement, or collapses the selection when deleting it. Replace all updates the track in one edit without moving the cue or text selection. The dialog stays open during these operations, supports Workspace shortcuts, and dismisses when clicked outside.
- Distribute cues in the Convert fps dialog uses the first and last selected cues in source start-time order as anchors. Keep both anchors unchanged and scale and shift the other selected cues using the anchors’ source and edited start times. Use original timings for the first distribution and after reverting cue edits. Each completed distribution sets the source timings for the next one. For cues added since the source snapshot, use their current timings. Keep edited cue text, round to milliseconds, clamp negative timestamps to zero, and keep positive durations at least one millisecond. Require at least three selected cues and distinct, ascending anchor start times in both versions.

### Timeline

- Center toggles playhead follow even when the playhead is visible. Turning follow off holds the current window in place. Wheel or trackpad pans the visible window without seeking and detaches follow only when the window moves. Command/Ctrl+wheel or pinch zooms continuously around the playhead when following, otherwise around the window center. Buttons halve or double the window. Cap it at playback duration and disable each button at its bound.
- The Timeline and Subtitles panel share cue selection for the active track. Click selects one cue and sets the selection anchor. Shift-click replaces the selection with the inclusive chronological range from the anchor to the clicked cue and keeps the same anchor. Ctrl-click (or Command-click on macOS) toggles only the clicked cue and keeps the anchor. With no anchor, either modified click selects the clicked cue and makes it the anchor. Ctrl-click, Command-click, and Shift-click preserve the playhead and Timeline viewport.
- Previous and next cue seek to the nearest strictly earlier or later start across visible tracks, select its row, and resume follow. Disable when no cue start exists in that direction. Group Snap cues and Link cue edges between dividers before Distribute selected cues. Distribute uses the same selection requirements as the Convert fps dialog. Clicking empty cue-lane space clears the selection while keeping the track open. Seeking or scrubbing on the ruler preserves the selection.
- An unmodified click on a cue bar seeks to its start on release. Body and edge drags preserve playback position. Tab skips cue bars. The Play/Pause shortcut works while a cue bar has focus, and Space does not activate the bar.
- Drag a selected cue body to move the selected cues in its track by the same amount. Dragging an unselected cue selects and moves it by itself. Body drags preserve duration. Edge drags change one bound of the grabbed cue. Snap in 10ms steps and respect the 200ms minimum. Clip offscreen parts including handles while retaining full block duration.
- A completed cue move or resize is one Undo step, including drags that affect multiple cues. Press Escape or right-click during a drag to restore every affected cue's original timing and preserve the existing Undo and Redo history.
- Snap cues is on by default. When moving or resizing a cue, opposing edges in the same track snap with a 1 ms gap. Across tracks, a dragged edge can align exactly with either edge of a stationary cue. When resizing, only the grabbed edge snaps. A group uses the closest eligible edge and moves together. Holding Shift during a drag temporarily inverts snapping, and the toolbar button shows the effective mode. Settings → Subtitles sets the cue snap threshold in milliseconds, with a default of 100 ms.
- Link cue edges is off by default and works independently of Snap cues. Both modes can also be toggled in Settings → Subtitles. When an edge resize starts, link the grabbed edge to the nearest opposing edge of a nonoverlapping cue in the same track within the cue link threshold. The threshold is configurable in Settings → Subtitles and defaults to 1,000 ms. Move both edges together for the rest of the drag, preserving their original gap and respecting both cues’ duration limits. During a linked resize, only the grabbed edge can snap, and its targets are on the other track.
- Ruler sits above a full-height strip. Timeline layout defaults to Cues over waveform, which uses the full height for the waveform. It also offers a 50/50 split or a taller cue area above a compact waveform. In overlay mode, unselected cues have translucent fills. Selected cues have solid track-colored fills and white text, with a faint white waveform between the fill and the text. Cue text wraps, preserves line breaks, and can extend to the inside edge of the bottom border. The playhead spans the strip and permits pointer interactions through it.
- Two tracks have equal-height lanes with a 4px gap. The second is blue in Timeline, Streams, and the selected subtitle row. Within a track, overlapping groups form equal rows with 4px gaps, isolated cues fill their lane, and selected cues stack above overlaps.

### Duplicate and merged subtitles

- Compare text-track timings and cue text for embedded and staged tracks. Keep the first match in container then staging order unmarked. Later duplicates use a light red row and red Info icon whose tooltip identifies the first. Empty and unreadable cue lists never match.
- Show Merge when at least two selected rows are all subtitles and enable it when all have finished loading and are readable. Stage a new track using the current cues, preserving independent times and sorting by start with selection order for ties. Tag it `mul` and join the names of the latest source languages with plus signs in selection order. The staged track supports standalone export. Ctrl-click starts merge or export.
- Timeline infers a multilingual cue's language from exact text matches in other loaded tagged tracks, trying prior matches first, preserving source stream order for lanes, and using a bottom unmatched lane when matches exist. Labels are for display. Overlap warnings offer Never, Only within the same language (default), and Always. Same-language comparison checks the previous cue in that language, uses normal order in untagged single-language tracks, and skips unmatched multilingual cues. Migrate old checkboxes to Never or Always. See [Jobs and output](#jobs-and-output) for container-specific handling of overlaps.

## Jobs and output

A job is one staged action. A run groups jobs that execute together with a source, command, status, progress, elapsed time, and collapsible execution log. The Jobs screen previews the command used for execution. Runs and completed jobs retain the source label after it is closed.

- Jobs stage pending by default. Run now admits a planned group, and Run all admits all planned groups oldest first to the serial queue. Queued work is already admitted. Show Run only this when the group has outputs beyond the selected job's output. Splitting keeps jobs with the same output together. Cancel returns the group's jobs to pending and allows regrouping. Failed runs can retry or be dismissed. Clear finished sweeps successful runs and leaves failures. Discard removes staged work.
- Pending cue edits, merges, track additions and removals, metadata edits, Organize, extracts, subtitle exports, and discards share chronological Undo and Redo. Each batch command is one step. Undo of a merge removes its staged track. History restoration skips actions whose jobs are no longer pending and leaves completed output files alone.
- Ctrl-click on either Streams Extract control starts the jobs from that click through the same queue. Other pending jobs stay pending. Bulk extract is offered for two or more selected embedded streams when all support it. Default output names gain a number if an active job reserves the path.
- Compatible jobs with the same source normally share a run. Structural jobs including cues, metadata, reorder, additions, and removals share one edited copy. Independent extraction output can go in the same pass, including extracting a track being removed. Different sources are separate runs. Outputs requiring expensive re-encoding are intended to be isolatable when introduced. All outputs in a run complete or fail together. Cancel and failure clean up partial outputs.
- Never target a source or other input. Default extraction is a sibling `<stem>.<lang>.<ext>` or `<stem>.<type><index>.<ext>`. Edited copy defaults to `<stem>.edited.<ext>`. Existing outputs without consent fail safely. See [Future plans](TODO.md) for a save picker, conflict resolution, and codec-specific export.
- Settings → Files & output → Output format can choose MKV or MP4 instead of the source format. This updates planned edited copies and preserves extraction names and admitted runs. Copy audio and video codecs even across containers, so an incompatible track can fail when run. Convert subtitles when applicable, including MOV text to SRT in MKV. MP4 with retained bitmap subtitles is blocked with guidance to drop them or choose MKV.
- New text tracks use MOV text in MP4, M4V, and MOV, and WebVTT in WebM. MKV preserves compatible subtitle codecs and independent cue overlaps. For MOV text output, split overlaps into non-overlapping segments containing the simultaneously active lines. Editors and SRT exports retain independent timings.
- On Quit, confirm unapplied edits. Keep Editing leaves the workspace and jobs running. Closing the last window on Windows and Linux follows this flow. Closing a macOS window leaves the app running and Quit can reopen the window for confirmation. Shutdown cancels active runs and cleans up partial output before exit.

## FFmpeg availability and setup

Take requires a complete FFmpeg and ffprobe pair. Settings → FFmpeg lists detected system, manual, and managed versions separately. Detect again refreshes discovery. Use existing tools validates both native file picks together. Use detected system tools clears the override when a complete pair is available.

Take waits for FFmpeg resolution before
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

### Managed installer

The four-step modal stays the same size and scrolls content above fixed actions.

1. **Fetching data.** Show “Retrieving latest versions” with a spinner.
   Query Gyan and BtbN on Windows, BtbN and Martin Riedl on Linux, and
   Martin Riedl on macOS. Match the running app's OS and architecture.
2. **Version selection.** Show the provider, build flavor, and version
   for each compatible result, and indicate provider lookup failures.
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
   Keep verification, extraction, and installation in this step.
   Verify each archive against the expected SHA-256 from the provider's
   release metadata, or Take's recorded hash for a Take-verified build,
   before extraction. Validate both executables from the same build before saving. **Install and use** in setup selects the
   managed pair after successful validation. **Install…** or **Check
   for updates…** in Settings preserves the source choice. Cancellation
   and installation errors preserve the prior configuration.
4. **Result.** Keep the dialog open on success until the user clicks
   **Done**. On failure, show the error and offer **Retry** for the same
   build or **Back** to version selection.
   If a failure suggests an incompatibility with the managed build, offer
   a Take-verified build when available, or an earlier stable release
   listed by the provider. The user chooses whether to switch.

### Updates

The **FFmpeg updates** schedule in Settings → Updates controls background checks
for an installed managed pair. Weekly checks use elapsed time, and
monthly checks use the local calendar. Successful manual and automatic
lookups store the timestamp and newest known compatible release. A failed lookup leaves that record intact.
An available update is shown in Settings and in the status bar while
the managed pair is active. Both controls open the installer for
review and confirmation.
