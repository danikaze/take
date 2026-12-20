# Take versioning and releases

## Bump the app version

From the repository root, set the new version with npm. For example, to bump
Take to `1.0.0`, run:

```sh
npm version 1.0.0 --no-git-tag-version
git diff -- package.json package-lock.json
```

`npm version` updates `package.json` and both app version entries in
`package-lock.json`. A version-only bump needs no `npm install`. The
`--no-git-tag-version` flag leaves the commit and tag to you. Review the diff
and include both files in the same commit. Take's build and packaging read the
version from `package.json`, so the About screen and installer pick it up on the
next build. Electron Builder generates platform package metadata and the
Windows NSIS and Linux AppImage update manifests during packaging. A version
bump needs no manual manifest edits or changes to `electron-builder.yml`.

See the [website and manual release plan](#website-and-manual-release-plan) for the additional steps planned before tagging.

To publish the stable release, tag the commit containing the bump after CI
passes. For `1.0.0`, create and push the tag:

```sh
git tag -a v1.0.0 -m "Take 1.0.0"
git push origin v1.0.0
```

The tag must be `v` followed by the exact version in `package.json`. Pushing it
starts the [GitHub Actions release workflow](#github-actions-release-workflow).

## GitHub Actions release workflow

The [Release workflow](../.github/workflows/release.yml) builds the app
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

## Website and manual release plan

**Planned.** Snapshot generation arrives in phase 4, Help packaging in phase 5 and release checks and deployment in phase 6. The commands below are proposed and unavailable today. The existing workflow already checks the tag against the root package version.

1. Bump the application version as above. Finish the guides and screenshots for a new major/minor series.
2. Run `npm run pages:generate` from the root. A release such as 1.2.0 creates the immutable 1.2 snapshot and updates the standalone Latest pages. A patch such as 1.2.1 reuses the 1.2 guides and offline manual. Every stable release refreshes the global download page and manifest.
3. Run `npm run release:check`. Review the generated changes and include the tracked deployment with the release commit before tagging. The repository owner handles commits, tags and pushes.
4. Extend Husky pre-push to run release checks only for outgoing stable version tags. Inspect each tag's target commit, including annotated tags. Skip branch updates, unrelated tags and deletions. Keep the existing unit tests. Ordinary development commits can contain newer guide sources than the published snapshot.
5. Repeat validation in release CI before packaging. Match the tag, package and lockfile versions, confirm the required series, Latest copy, manifest and download links, and verify snapshot integrity. Rebuild new guides to catch stale output. For patches check against the published series. Verify actual download filenames before publishing.
6. Package only the matching offline manual with Take. After the binaries are public, deploy the complete tracked `pages/dist/` to GitHub Pages. Prevent older releases or reruns from rolling back Latest. CI never commits generated files.

See [website architecture](tech/website.md) for bootstrap, historical integrity and verification details.
