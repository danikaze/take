# <img src="src/renderer/assets/app-icon.svg" alt="" width="24" height="24" /> Take

[![CI status][ci-image]][ci-url] [![License][license-image]][license-url] [![Download][download-image]][download-url]

[ci-image]: https://github.com/danikaze/take/actions/workflows/tests.yml/badge.svg?branch=main
[ci-url]: https://github.com/danikaze/take/actions/workflows/tests.yml
[license-image]: https://img.shields.io/github/license/danikaze/take
[license-url]: LICENSE
[download-image]: https://img.shields.io/badge/Download-latest%20release-blue
[download-url]: https://github.com/danikaze/take/releases/latest
[workspace-image]: docs/assets/Take-v1.0.0-workspace.png
[jobs-image]: docs/assets/Take-v1.0.0-jobs.png

Take is a desktop app for inspecting and editing the video, audio, and subtitle tracks inside a media file. Use it to pull out a subtitle track, add a new soundtrack, or clean up the tracks in an edited copy.

![Take workspace][workspace-image]

Take runs FFmpeg locally. In Jobs, you can review the FFmpeg commands before running them.

![Take Jobs screen][jobs-image]

## What you can do

- **Inspect your media.** Open or drop a video to see its tracks, codecs, language tags, and other details. Preview the video with your choice of audio and subtitles.
- **Organize tracks.** Add audio or text subtitle files, remove or reorder tracks, and edit their language tags and titles. Use Organize to apply your preferred language order.
- **Edit subtitles in context.** Preview cues over the video, use the audio waveform to find a timing point, and adjust text and timing in the cue list or Timeline. View two tracks on the same Timeline or merge them into one subtitle track.
- **Extract tracks and save edited copies.** Stage changes, review them in Jobs, and run them when ready. Take writes edited media to a new file and copies audio and video without re-encoding when the output format supports those codecs.

## Getting started

Choose a download from the [latest release][download-url].

- **Windows (x64)** — Use the setup `.exe` to install Take.
- **macOS** — Choose the `.dmg` for Apple Silicon or Intel. Gatekeeper may block the first launch because the app is unnotarized. See the release notes for instructions.
- **Linux (x64)** — Download the AppImage, make it executable, and run it. Debian and RPM packages are also available.

On first launch, Take helps you set up FFmpeg and ffprobe. Use a detected installation, choose existing tools, or download a managed pair through Take.

Open or drop a video to begin. Use **Streams** to inspect or organize tracks, **Subtitles** and **Timeline** to edit cues, and **Jobs** to review and run your changes.

Developers can find setup, testing, and packaging instructions in the [development guide](docs/dev.md).

## Portable mode

Use portable mode to keep Take's settings, logs, and default caches in a `data/` folder beside the app. Download the Windows or Linux portable ZIP from the [latest release][download-url], extract it to a writable folder, and launch Take. Both ZIPs include the `.portable` marker.

For an unpacked Windows or Linux build, enable portable mode by creating an empty file named exactly `.portable` beside `Take.exe` on Windows or `take` on Linux. If Windows hides file extensions, check that the marker has no `.txt` extension. The window title ends in `(portable)` when the mode is active.
