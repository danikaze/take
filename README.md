# Take

Take is a desktop app for inspecting and editing the video, audio, and subtitle tracks inside a media file. Use it to pull out a subtitle track, add a new soundtrack, or clean up the tracks in an edited copy.

## What you can do

- **Inspect your media.** Open or drop a video to see its tracks, codecs, language tags, and other details. Preview the video with your choice of audio and subtitles.
- **Organize tracks.** Add audio or text subtitle files, remove or reorder tracks, and edit their language tags and titles. Use Organize to apply your preferred language order.
- **Edit subtitles in context.** Preview cues over the video, use the audio waveform to find a timing point, and adjust text and timing in the cue list or Timeline. View two tracks on the same Timeline or merge them into one subtitle track.
- **Extract tracks and save edited copies.** Stage changes, review them in Jobs, and run them when ready. Take writes edited media to a new file and copies audio and video without re-encoding when the output format supports those codecs.

## Getting started

Take is built for macOS, Windows, and Linux. It uses FFmpeg and ffprobe. On first launch, you can use a detected installation, choose existing tools, or download a managed pair through Take.

Open or drop a video to begin. Use **Streams** to inspect or organize tracks, **Subtitles** and **Timeline** to edit cues, and **Jobs** to review and run your changes.

Developers can find setup, testing, and packaging instructions in the [development guide](docs/dev.md).

## Portable mode

Use portable mode to keep Take's settings, logs, and default caches in a `data/` folder beside the app.

1. Extract Take to a folder you can write to.
2. Create an empty file named exactly `.portable` beside `Take.exe` on Windows or `take` on Linux. If Windows hides file extensions, check that the file is named `.portable` and has no `.txt` extension.
3. Launch Take. The window title ends in `(portable)` when the mode is active.
