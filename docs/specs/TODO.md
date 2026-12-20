# Future plans

- Add a dedicated subtitle synchronization action. The subtitle editor already supports global offsets and individual cue timing edits.
- Add native output selection for extract or export, explicit replacement consent, and a change-output action for structural runs. Add conflict checks at Run now, Run all, and Retry so the renderer can offer overwrite, another path, or cancel before admission. Today the runner rejects unconsented existing targets and output paths that match an input before spawning FFmpeg, and the queue reserves distinct extraction paths for active jobs.
- Across-source parallelism and About's Copy info and Check for updates are deferred.
- An older plan mentioned an immediate-run preference and a grouping hint. Current runs stage pending by default.

## Product website and offline manual

See the [product specification](website.md), [architecture](../tech/website.md) and [deployment procedure](../versioning.md#deploy-the-website).

1. **Project integration — complete.** Independent Astro and MDX tooling, formatting, type checks and CI.
2. **Prototype — complete.** Responsive homepage, screenshot gallery, direct downloads and Streams guide.
3. **Initial deployment — workflow ready.** Configure Pages and manually publish the 1.0.0 site from the default branch. Verify the public routes and downloads. Future releases call the same workflow after publication.
4. **Content refinement.** Improve the homepage, installation instructions and feature guides. Add real screenshots, check shortcuts, accessibility and mobile layouts, and publish revisions manually.
5. **Versioning and release checks.** Aim to freeze the final 1.0 guides before 1.1.0. Track immutable series, shared assets and standalone Latest. Add the version manifest, selector, generation checks, tag-aware pre-push and release CI validation. Switch deployment to the complete tracked site.
6. **Offline manual.** Package the matching guides and assets, add Help and the local protocol, and verify navigation and themes without a network connection.

## Deferred designs

- macOS entitlements (`build/` buildResources dir, still empty — the app icon is done,
  see "App identity & build info") — before first real release.
- **Replace-the-source mode (DISCUSSED 2026-09, DEFERRED — an improvement AFTER every
  basic feature works, not part of steps 5/6).** Today every run writes a NEW file and
  the source stays byte-identical ([output policy](jobs.md)). The wish: edits that FEEL in-place —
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
  - The planning check treats this mode as consent for the source only; the
    temp path is always fresh, so the run still uses `-n`.
  - Subtitle edits currently apply when the pending job runs and writes the
    edited copy. Replace-the-source mode would publish that output to the
    source path and reload the workspace.
  - Shape when implemented: a setting ("When applying changes: create a new file /
    replace the original", default new file) with a per-run override later.
  - The cheap subtitle path stays the sidecar export (`<stem>.eng.srt` next to the
    video — every common player picks it up): fixing a few lines never needs a remux.
- **Full session restore (deferred).** Take can already reopen the last media file and save recent history. Restoring the session layout and unfinished jobs together, and offering crash recovery, remain open. The prior design called for a second `electron-store` file, `session.json`, behind its own
  `session` API namespace — never mixed into `settings.json`: machine state that changes
  constantly and grows, vs. user preferences. It holds everything needed to restore a
  working session: the open file, its layout, the pending/queued jobs (a job RUNNING at
  shutdown can't resume — it comes back as pending), and later more (recent-files history,
  …). Consumed by a new **On start** setting (a preference, so `settings.json`) in a new
  "General" section — first in the index, re-order once it grows — with the options
  `Restore last session` | `Show the empty workspace` (final copy to settle then; "Start
  with an empty workspace" is a candidate). PRECEDENCE: restoring a session re-applies the
  SESSION's layout; the "Default layout" setting applies only when NEW media loads
  (the per-load seeding in `resetWorkspace`) — which is also where the empty-workspace
  option leads. `layout` (today a `settings.json` key) is session-like state: decide
  then whether it moves over. **Crash recovery (later):** track whether the previous run
  shut down cleanly (a flag cleared at boot, set on `before-quit`); an unclean previous
  run with On start = empty workspace offers a dialog on launch — _"The app was not closed
  properly, do you want to restore the last session?"_ — so `session.json` also protects
  against crashes, not just deliberate restores.
- **Extraction file formats by codec.** `extractOutputPath` derives `.srt` for EVERY subtitle
  stream, which only holds for text subtitles converted through `-c:s srt`
  (the wireframe's command). With real codecs available, the
  extension must follow the codec — `-c copy` keeps `ass`/`webvtt` as
  `.ass`/`.vtt`, and bitmap streams become `.sup` (PGS) or `.idx`+`.sub`
  / an `.mks` (VobSub) — and the copy-versus-convert choice is the extract
  command's: the run plan's `ExtractCodec` (`copy` | `srt`)
  is where it lands. Until then the row's Extract button is DISABLED for bitmap
  subtitles (tooltip: "Bitmap subtitles can't be extracted yet"), the
  `extractStream` action refuses them too, and the follow-up re-enables
  the button with the right extension.
- **Audio proxy follow-ups.** Measured: ~15–25 s and ~110 MB for a two-hour 5.1 film
  with libopus, about twice that on the AAC fallback; most of it is reading the file.
  A new proxy and waveform already share one FFmpeg pass. Remaining candidates:
  (a) read a missing waveform from a cached proxy (a ~100 MB file instead of the
  multi-GB container); (b) cancel a conversion
  in flight when another track is selected (today it finishes into the cache, the
  waveform's rule — a per-query cancel would need its own `media` method); (c) start
  playback before the conversion ends (a growing file, or on-demand segments from the
  playhead). Completed proxies are already cached and reused when reopening unchanged media.
- Broader runtime validation of IPC payloads remains open. Manual guards already validate settings keys and values, job specs and cue snapshots, media paths and query arguments, and FFmpeg source and binary path selections. A shared schema validator such as Zod remains a possible approach.
- Revisit React DevTools only when the compatibility conditions in the [ADR](../tech/adr.md#react-devtools) change.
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
    [coding standards](../../CODING_STANDARDS.md) (like `Select<T>`).
