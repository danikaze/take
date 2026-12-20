# Take website

Follow the [repository guide](../AGENTS.md). Read the [website specification](../docs/specs/website.md),
[architecture and phases](../docs/tech/website.md) and [local commands](README.md).
Consult only the relevant application specs and implementation for each guide.

- Keep dependencies, formatting and checks local to this project. Use Astro, MDX, plain CSS and TypeScript.
- Keep the existing Astro version and dependency resolution for the known moderate Astro → SVGO → css-what advisory. Wait for upstream fixes. Do not force audit fixes, overrides or downgrades.
- Author each feature once for web and offline reading. Use relative guide links and deployment-base asset URLs. Keep core instructions usable without scripts or network access.
- Reuse accurate screenshots. Ask the developer for missing captures, describing the screen, controls and state. Add each replacement under a unique name and preserve existing published assets.
- Build only into disposable `.build/`. Never clean persistent `dist/`, edit published snapshots, or overwrite shared assets. Follow the [release plan](../docs/versioning.md#website-and-manual-release-plan) when generation is implemented.

## Development

Follow the [documentation style](../AGENTS.md#documentation-style). Use `_Take_` in MDX prose and `<em>Take</em>` in Astro prose. Keep metadata, accessible names and image alternatives plain.

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)
