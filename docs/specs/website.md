# Product website and offline manual

This specification describes the intended experience. See [website architecture and phases](../tech/website.md) for implementation status.

## Audience and content

Take's website helps people decide whether Take fits their task, download it and learn to use it. Each feature page doubles as the user manual. Keep developer documentation in `docs/`. Write for people working with media, using the product specifications and shipping behavior to check each example. Flag discrepancies before promising behavior.

## Homepage

- Show the bamboo clapperboard, Take name, a concise description and one prominent **Download Take** link. Include GitHub, release history, getting started and the documentation version selector.
- Lead with real application screenshots. Provide a useful initial image without JavaScript, named views, captions, enlargement, keyboard and touch controls, and links to the corresponding guides. Let readers choose when to change views.
- Explain local FFmpeg processing, free and open-source availability, and portable mode on Windows and Linux. Explain when compatible audio and video streams can be copied without re-encoding. Avoid claims that every operation is lossless or that Take never uses the network.
- Link feature highlights directly to the instructions. Reuse guide summaries where practical.

## Downloads

The global [downloads page](https://danikaze.github.io/take/downloads/) offers direct GitHub release links for the current stable application version, including patch releases. Show all choices without platform detection or client-side scripting. Even historical guides link to this page.

| Platform                      | Downloads                                  |
| ----------------------------- | ------------------------------------------ |
| Windows x64                   | Setup EXE and portable ZIP                 |
| macOS Apple Silicon and Intel | Separate DMG and ZIP for each architecture |
| Linux x64                     | AppImage, DEB, RPM and portable ZIP        |

Include installation and portable storage guidance, macOS first-launch caveats for unnotarized builds, release notes and an [Older releases](https://github.com/danikaze/take/releases) link. Explain FFmpeg setup in Getting started.

## Feature guides

Each guide explains what the feature does, why it helps and how to complete a real task. Include numbered steps, examples, relevant default shortcuts, annotated explanations of real screenshots, limitations and related tasks. Respect configurable shortcuts and platform differences.

| Guide              | Typical task and reference                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------ |
| Getting started    | Install Take, [set up FFmpeg](ffmpeg.md), [open media](workspace.md) and save a first edit |
| Workspace          | [Arrange panels, open recent files and switch videos](workspace.md)                        |
| Streams            | [Inspect, add, remove, reorder and label tracks](streams.md)                               |
| Preview            | [Choose audio and subtitles during playback](playback.md)                                  |
| Subtitles          | [Edit, duplicate or merge subtitle cues](subtitles.md)                                     |
| Timeline           | [Align timing using the waveform and compare tracks](subtitles.md#timeline)                |
| Organize           | [Apply language and track ordering preferences](streams.md)                                |
| Jobs               | [Review commands, extract tracks and write edited copies](jobs.md)                         |
| Settings           | [Configure preferences, storage and shortcuts](settings.md)                                |
| Keyboard shortcuts | [Look up and customize key assignments](settings.md#shortcuts)                             |

For the 1.0 manual, check features and default keys against the released `v1.0.0` tag. The linked development specifications also describe later changes. Keep the 1.0 cue movement modes and document newer timing tools and subtitle downloads with their release.

## Reading and navigation

- At [the site root](https://danikaze.github.io/take/), Latest serves a standalone copy. A bookmark such as `/take/streams/` follows future releases without a redirect. A bookmark such as `/take/1.2/streams/` stays on that series.
- Offer **Latest (1.2)** and **1.2** separately, followed by older series. Only stable major/minor series have entries. Patch releases reuse their series. Show a link to Latest on older guides.
- Switching versions preserves the current guide where available and falls back to the selected homepage. Readers on an old snapshot can discover newly published versions. If the selector cannot load its data, the current guide and ordinary links remain usable.
- Use Take's bamboo green, neutral panels, system typography and outlined icons. Adapt spacing, text size and screenshot viewing to desktop and mobile. Support light and dark appearances, system preference and a manual override. Check contrast, focus indicators, meaningful image alternatives and keyboard navigation. Review a prototype before fixing the layout.

## Offline Help

Provide a Help screen in the application rail, provisionally above Logs near About. Keep Take's shell and show a guide index alongside the reading area. Follow the application theme. Readers can browse the matching major/minor guides, illustrations, examples, shortcuts, sections and related topics without a connection or JavaScript.

Omit website promotion, download controls, version switching and the website footer. Explicit external links open in the system browser. Never require an external resource to read the manual. Contextual F1 help, links from individual controls and offline search are possible follow-ups.
