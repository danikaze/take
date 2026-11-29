/** A stable release with optional provider or build details in a version banner. */
const RELEASE_VERSION = /^n?(\d+)\.(\d+)(?:\.(\d+))?(?=$|[-+_])/i;

/** Compares the numeric releases. Provider suffixes and revisions within a release are ignored. */
export function compareFfmpegReleaseVersions(
  left: string,
  right: string
): number | undefined {
  const a = RELEASE_VERSION.exec(left);
  const b = RELEASE_VERSION.exec(right);
  if (!a || !b) return undefined;
  return (
    Number(a[1]) - Number(b[1]) ||
    Number(a[2]) - Number(b[2]) ||
    Number(a[3] ?? 0) - Number(b[3] ?? 0)
  );
}
