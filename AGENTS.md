# Take repository guide

_Take_ is a cross-platform Electron desktop app for inspecting video, audio, and subtitle streams, editing or extracting them, and writing edited copies. It invokes a pair of FFmpeg tools resolved at runtime.

## Repository index

| Where                                                                 | What to find                                                        |
| --------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [README.md](README.md)                                                | Product overview and user-facing features                           |
| [Development guide](docs/dev.md)                                      | Setup, checks, tests, and packaging                                 |
| [Git workflow](docs/git.md)                                           | Commit messages and pull request descriptions                       |
| [Repository index](docs/README.md)                                    | Documentation, source, tests, scripts, resources, and configuration |
| [CLAUDE.md](CLAUDE.md) and [GEMINI.md](GEMINI.md)                     | Entry points for other agents                                       |
| [LICENSE](LICENSE) and [third-party notices](THIRD-PARTY-NOTICES.txt) | License terms and shipped dependency attributions                   |

## Secrets

Never open or read `.env` files, including environment-specific variants. They may contain secrets.

## Mandatory instructions

1. Start here, identify the relevant directories and documentation, and consult the relevant sections of the repository index. Load only the specifications, technical documents, and implementation files required by the task. Follow cross-references as needed. Avoid indiscriminate recursive reading.
2. Use this guide for navigation and repository-wide rules, [specs](docs/README.md#product-specifications) for intended behavior, [TODO](docs/specs/TODO.md) for future plans, [tech](docs/README.md#technical-documentation) for intended architecture and engineering practices, and [ADRs](docs/tech/adr.md) for significant decisions and their rationale. Source code shows the current implementation.
3. Identify and report discrepancies across those sources. Preserve intended behavior when the implementation differs unless the task specifically authorizes a specification change.
4. Update the relevant spec when behavior changes, technical docs when implementation decisions change, ADRs when significant decisions are made or superseded, and TODO when plans change status. Update the repository index and cross-references in the same change as additions, moves, renames, or removals.
5. Keep related material together in specs and READMEs under 300 lines. Prefer headings and section links for navigation. Index folders by responsibility in [docs/README.md](docs/README.md). Describe stable responsibilities, boundaries, and behavior. Link to source for current exports and available functions. Keep component and implementation details in code, stories, and tests.
6. Leave the Git index and history to the owner. Never stage, unstage, commit, stash, or otherwise change them. Follow the [Git workflow](docs/git.md) when drafting commit messages or pull request descriptions.

## Documentation style

Use `_italic_` for italics and `**bold**` for bold in Markdown and MDX. Write `_Take_` in running text to distinguish the product from the verb. Keep branding, headings and button text in their usual style. Use bold for interface labels in instructions.

## References from existing source comments

Older comments refer to sections of the previous guide. See [App identity & build info](docs/tech/build-info.md), [API patterns](docs/tech/ipc.md), [State management](docs/tech/state-management.md), and [UI architecture](docs/tech/renderer.md). “Conventions” is in [coding conventions](docs/tech/coding-conventions.md). The former roadmap's 3.x entries cover [workspace behavior](docs/specs/workspace.md) and [renderer](docs/tech/renderer.md), 4.x–5.x cover [media](docs/tech/media-pipeline.md) and [jobs](docs/tech/jobs.md), and 6.x covers [streams](docs/specs/streams.md) and [subtitles](docs/specs/subtitles.md).
