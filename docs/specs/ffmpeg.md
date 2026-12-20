# FFmpeg availability and setup

Take requires a complete FFmpeg and ffprobe pair. Settings → FFmpeg lists detected system, manual, and managed versions separately. Detect again refreshes discovery. Use existing tools validates both native file picks together. Use detected system tools clears the override when a complete pair is available.

Take waits for FFmpeg resolution before
attempting to resume media. A system pair that changed since last
use is logged at info level and brings up Welcome with the new
versions, preserving the file to resume and remembering the newly
detected pair for the next launch. When a previously working manual
system pair is missing and a detected pair exists, Take uses the
detected system pair and follows the same startup flow. An
unavailable selected pair opens Welcome and the setup dialog.
Media work requires a complete selected pair. Setup offers available
pairs independently of the live download catalog. Welcome and the
status-bar warning can reopen setup, and Streams links to
Settings → FFmpeg if tools become unavailable with a file open.

## Managed installer

The four-step modal stays the same size and scrolls content above fixed actions.

1. **Fetching data.** Show “Retrieving latest versions” with a spinner.
   Query Gyan and BtbN on Windows, BtbN and Martin Riedl on Linux, and
   Martin Riedl on macOS. Match the running app's OS and architecture.
2. **Version selection.** Show the provider, build flavor, and version
   for each compatible result, and indicate provider lookup failures.
   Gyan's stable redirect resolves the current tag, independent of
   nightly releases in the same GitHub repository. BtbN supplies stable
   release branch builds (ZIP on Windows, tar.xz on Linux). Martin Riedl
   supplies separate ZIPs for the matching release versions.
   Preselect the newest stable release by numeric version, preferring
   Gyan on a tie. Make the source URL and expected SHA-256 available
   before the user confirms **Download and install**. A newer build
   can be installed as soon as it is available from the provider. If
   Take supplies a list of tested builds, label only exact matches
   **Verified by Take** and keep those builds selectable for recovery.
   With a working managed pair, show the installed build banner above
   the catalog and group downloads into newer, same, and older releases.
   Compare the numeric release and ignore provider suffixes. Preselect
   a newer release when available. Reinstalling or choosing an older
   release requires selecting it explicitly.
3. **Download.** Report combined bytes downloaded against the total when
   all archive sizes are known, and show indeterminate progress otherwise.
   Keep verification, extraction, and installation in this step.
   Verify each archive against the expected SHA-256 from the provider's
   release metadata, or Take's recorded hash for a Take-verified build,
   before extraction. Validate both executables from the same build before saving. **Install and use** in setup selects the
   managed pair after successful validation. **Install…** or **Check
   for updates…** in Settings preserves the source choice. Cancellation
   and installation errors preserve the prior configuration.
4. **Result.** Keep the dialog open on success until the user clicks
   **Done**. On failure, show the error and offer **Retry** for the same
   build or **Back** to version selection.
   If a failure suggests an incompatibility with the managed build, offer
   a Take-verified build when available, or an earlier stable release
   listed by the provider. The user chooses whether to switch.

## Updates

The **FFmpeg updates** schedule in Settings → Updates controls background checks
for an installed managed pair. Weekly checks use elapsed time, and
monthly checks use the local calendar. Successful manual and automatic
lookups store the timestamp and newest known compatible release. A failed lookup leaves that record intact.
An available update is shown in Settings and in the status bar while
the managed pair is active. Both controls open the installer for
review and confirmation.
