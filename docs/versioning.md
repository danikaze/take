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
