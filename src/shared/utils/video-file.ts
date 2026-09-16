/**
 * File extensions (lowercase, no leading dot) the Workspace's drop zone
 * accepts for a REAL file (see `loadRealMedia` in `state/workspace.ts`) — a
 * client-side pre-filter, not authoritative: no ffprobe runs yet (AGENTS.md
 * roadmap step 4), so this only catches obviously-wrong drops (images,
 * archives, documents, …) before they reach the Preview panel. A listed-but-
 * undecodable file (wrong extension for its real content, or a codec
 * Chromium can't decode) still surfaces however the `<video>` element itself
 * reports it.
 */
export const VIDEO_FILE_EXTENSIONS = [
  'mp4',
  'm4v',
  'mkv',
  'mov',
  'webm',
  'avi',
  'wmv',
  'flv',
  'ogv',
  'ts',
  'm2ts',
  'mts',
  '3gp',
  '3g2',
] as const;

/**
 * Whether a file name's extension is one {@link VIDEO_FILE_EXTENSIONS} lists.
 * Case-insensitive; a name with no extension never matches — including a
 * leading-dot name like `.mkv`, matching `fileExtension`'s "a leading dot is
 * not an extension" rule (`@shared/utils/file-path`), so a name this accepts
 * always has a real extension for the output-path derivers to key off.
 *
 * @param name - The file name (a full path works too — only the extension
 *   after the last `.` is read).
 * @returns Whether the name's extension is a recognized video container.
 */
export function isVideoFileName(name: string): boolean {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  const extension = name.slice(dot + 1).toLowerCase();
  return (VIDEO_FILE_EXTENSIONS as readonly string[]).includes(extension);
}
