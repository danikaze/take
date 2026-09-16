/**
 * Pure, environment-agnostic file-path helpers, usable from main AND the
 * renderer (which has no `node:path`): they read a path as a string with
 * either separator (`/` or `\`) and never touch the file system. Main uses
 * them too, so a name derived on either side is derived the same way.
 */

/** Index just past the last separator — `0` when the path has none. */
function baseNameStart(path: string): number {
  return Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1;
}

/**
 * The last segment of a path (`/media/sample.mkv` → `sample.mkv`). A bare
 * name is returned unchanged.
 *
 * @param path - A path or file name, with `/` or `\` separators.
 * @returns The file name without directories.
 */
export function fileBaseName(path: string): string {
  return path.slice(baseNameStart(path));
}

/**
 * The file name without its last extension (`sample.eng.srt` → `sample.eng`).
 * A name without a dot is returned whole; a leading dot (`.env`) is not an
 * extension.
 *
 * @param path - A path or file name.
 * @returns The stem of the last segment.
 */
export function fileStem(path: string): string {
  const name = fileBaseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * The last extension of a file name, without the dot (`sample.mkv` → `mkv`).
 * `''` for a name without one; a leading dot (`.env`) is not an extension.
 *
 * @param path - A path or file name.
 * @returns The extension of the last segment, or `''`.
 */
export function fileExtension(path: string): string {
  const name = fileBaseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1) : '';
}

/**
 * The path of a file named `name` in the same directory as `path` —
 * replacing the last segment, so the separator style is preserved
 * (`C:\media\sample.mkv`, `sample.eng.srt` → `C:\media\sample.eng.srt`). For
 * a bare name the result is just `name`.
 *
 * @param path - The path of the neighboring file.
 * @param name - The new file's name.
 * @returns The sibling's path.
 */
export function siblingFilePath(path: string, name: string): string {
  return path.slice(0, baseNameStart(path)) + name;
}
