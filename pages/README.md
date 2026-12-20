# Take website

Read the [product specification](../docs/specs/website.md) and
[architecture and phases](../docs/tech/website.md). Visit `/take/`, `/take/downloads/` and `/take/getting-started/` on the local server.
The [MDX manual](src/guides/) documents the released `v1.0.0` tag. Check the tagged product specification and shortcut definitions when editing it. Each filename defines a route and its metadata supplies the title, summary and reading order. Add versioned [screenshots](public/assets/) to the [capture list](src/lib/screenshots.ts).
The [deployment workflow](../docs/versioning.md#deploy-the-website) publishes `.build/` manually or after an application release. Snapshot generation and offline packaging are planned.

The Astro site uses its own dependencies and lockfile. Run these commands
from the repository root, or use the equivalent commands inside `pages/`.

| Repository root              | Inside `pages/`        | Purpose                            |
| ---------------------------- | ---------------------- | ---------------------------------- |
| `npm run pages:install`      | `npm ci`               | Install locked dependencies        |
| `npm run pages:dev`          | `npm run dev`          | Start the development server       |
| `npm run pages:check`        | `npm run check`        | Check Astro and TypeScript         |
| `npm run pages:format`       | `npm run format`       | Format website sources             |
| `npm run pages:format:check` | `npm run format:check` | Check formatting                   |
| `npm run pages:build`        | `npm run build`        | Generate static files in `.build/` |
| `npm run pages:preview`      | `npm run preview`      | Serve the most recent build        |

Root formatting and application lint checks exclude this directory. Run the
website checks separately. The disposable `.build/` directory keeps local
builds separate from `dist/`, reserved for versioned release snapshots.

Use the repository Node version and install the website dependencies before
editing. The root pre-commit hook uses [local rules](lint-staged.config.mjs)
to format staged website sources with website Prettier and check the project
when source, scripts or build configuration change. CI checks formatting,
types and a disposable static build. Public assets and snapshots are never formatted.
