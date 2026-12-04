# Take development guide

See the [repository index](README.md) for source, tests, scripts, resources, and configuration.

## Quick start

```sh
nvm use          # Node version from .nvmrc
npm install       # postinstall fetches the Electron binary (see note below)
npm run dev      # Electron + Vite dev server with HMR
```

> Since Electron 42, the package no longer downloads its binary via a classic
> `postinstall` script (that was a supply-chain attack vector); it now fetches
> lazily on first run of the `electron` CLI instead. `electron-vite` doesn't
> trigger that lazy download itself, so this repo's own `postinstall` script
> runs `install-electron` explicitly. If `npm run dev` ever fails with
> `Error: Electron uninstall`, re-run `npm install` (or `npx install-electron`).

## Component library (Storybook)

```sh
npm run storybook   # browse and manually test components/ui at http://localhost:6006
```

The theme toolbar (top) switches the stories between light and dark.

## Checks

```sh
npm run typecheck
npm run lint
```

### Git hooks

`npm install` installs them automatically (husky, via the `prepare` script) — nothing to
set up by hand:

- **pre-commit** — prettier formats the staged files (fixes are re-staged
  automatically), then `npm run typecheck` + `npm run lint` run when the commit touches
  code, tsconfig, or `package.json`.
- **pre-push** — `npm test` (vitest unit suite).

lint-staged stashes unstaged work first, so the checks see exactly what you're committing.
In a real emergency, `--no-verify` on the commit/push (or `HUSKY=0`) skips them.

## Testing

There are two independent test suites — pick the one that matches what you're checking.

### Unit tests (Vitest)

Run against the source directly (no build step, no Electron process). Use these for
day-to-day logic changes.

```sh
npm test          # run once
npm run test:watch # watch mode while iterating
```

### E2e tests (Playwright)

Boot the built Electron app in unpackaged mode and drive it through the UI, verifying the renderer
mounts and the IPC bridge (preload ⇄ main) works end to end.

```sh
npm run build      # required first — see note below
npm run test:e2e
```

> **The app must be built before running e2e tests.** `npm run test:e2e` launches
> `out/` as a finished app (`electron.launch({ args: ['.'] })`), but `out/renderer/`
> (the React UI bundle) is only ever emitted by `npm run build`. `npm run dev` does
> **not** produce it — in dev mode the renderer is served live by Vite's dev server
> instead of being bundled to disk. If `out/renderer/` is missing or stale (e.g. you
> ran `npm run dev` but never `npm run build`, or you edited source after the last
> build), the launched window has nothing to load and e2e tests fail with errors like
> `toBeVisible` timing out on the app's root elements. Re-run `npm run build` whenever
> renderer/main/preload source changes before re-running `test:e2e`.

## Packaging

```sh
npm run build:unpacked # unpacked app for the current platform, no installer
npm run build:mac      # dmg + zip (arm64, x64)
npm run build:win      # nsis installer (x64)
npm run build:linux    # AppImage + deb + rpm
```

`build:unpacked` skips distributable creation and emits a
runnable app for whichever platform/arch you're on — e.g.
`dist/mac-arm64/Take.app`, `dist/win-unpacked/Take.exe`, or `dist/linux-unpacked/take`.
Useful for a quick local sanity check without waiting on notarization or installer
packaging.

For a self-contained Windows ZIP, run `build:win`, then add an empty `.portable`
file beside `Take.exe` in `dist/win-unpacked` and zip the whole folder. Include
the dotfile in the archive. For a local check, extract to a writable folder and
verify that Take creates `data/` beside the executable on launch.

The OS icon is `resources/icon.png`, rendered from the master artwork
`src/renderer/assets/app-icon.svg` by `npm run icon:render` (runs inside Electron, so
`ELECTRON_RUN_AS_NODE` must be unset) — re-run it after editing the SVG and commit the PNG.

Run `build:mac`/`build:win`/`build:linux` each on its native platform (or CI) —
distributables land in `dist/`.

Linux packaging requires `rpmbuild` and `xz` for the RPM target. On Debian or
Ubuntu, install the `rpm` and `xz-utils` packages before running `build:linux`.

## GitHub Actions

The [Tests workflow](../.github/workflows/tests.yml) runs lint, type checks, and
unit tests on Windows and Linux using `.nvmrc` and the npm lockfile. It runs on
branch pushes, pull requests, and merge queue checks. Use **Required CI checks**
as the branch protection check.

Push a stable tag such as `v0.1.0` matching the version in `package.json` to
start the [Release workflow](../.github/workflows/release.yml). It builds the app
bundle once, then runs electron-builder on Windows, Linux, and macOS in
parallel. The Windows and Linux jobs add `.portable` beside the executable
before zipping the unpacked app. These ZIPs extract directly into the destination
folder, which must be writable for portable storage.

After all packaging jobs succeed, the workflow publishes the Windows x64 NSIS
installer, the Linux x64 AppImage, Debian and RPM packages, a portable ZIP for each of
those platforms, and macOS DMG and ZIP downloads for Apple Silicon and Intel.
The macOS jobs use ad hoc signing and normal macOS app storage. Gatekeeper may
block the first launch of these unnotarized builds. The release notes link to
[Apple’s instructions](https://support.apple.com/en-us/102445) and list each
distributable’s SHA-256 digest alongside `SHA256SUMS.txt`.

The Windows NSIS and Linux AppImage packaging jobs also generate the update
metadata. The publish job verifies `latest.yml` and `latest-linux.yml` against
the version, size, and SHA-512 of the packaged binaries, then attaches them and
the NSIS blockmap to a draft release before making it public. Keep the generated
asset names intact. The first release with the updater requires a manual install.
Installed clients fetch these assets anonymously, so the release feed must be public.
To smoke-test updates, use two packaged versions and a test GitHub Release feed.
Check discovery, download, and restart on each supported platform, including
restart with active jobs or unapplied edits.
