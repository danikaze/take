import { fileExtension } from '@shared/utils/file-path';

/**
 * File extensions (lowercase, no leading dot) the Workspace's drop zone
 * accepts for a REAL file (see `loadMediaPath` in `state/workspace.ts`) — a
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

/** One of {@link VIDEO_FILE_EXTENSIONS}. */
export type VideoFileExtension = (typeof VIDEO_FILE_EXTENSIONS)[number];

/**
 * The MIME type per accepted extension — a record over the tuple, so a new
 * extension without a type fails to typecheck. Served as the `Content-Type`
 * of the `take-media://` responses (`src/main/api/media.ts`).
 */
const VIDEO_MIME_TYPES: Record<VideoFileExtension, string> = {
  'mp4': 'video/mp4',
  'm4v': 'video/x-m4v',
  'mkv': 'video/x-matroska',
  'mov': 'video/quicktime',
  'webm': 'video/webm',
  'avi': 'video/x-msvideo',
  'wmv': 'video/x-ms-wmv',
  'flv': 'video/x-flv',
  'ogv': 'video/ogg',
  'ts': 'video/mp2t',
  'm2ts': 'video/mp2t',
  'mts': 'video/mp2t',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp2',
};

/**
 * The generic binary type {@link videoMimeType} falls back to for an
 * extension outside the list — Chromium's media pipeline sniffs the container
 * anyway; the type only has to be non-empty.
 */
export const GENERIC_BINARY_MIME_TYPE = 'application/octet-stream';

/**
 * The MIME type to serve a video file as, by its extension
 * (case-insensitive; see {@link VIDEO_MIME_TYPES}).
 *
 * @param name - The file name or path.
 * @returns The extension's MIME type, or {@link GENERIC_BINARY_MIME_TYPE}.
 */
export function videoMimeType(name: string): string {
  const extension = fileExtension(name).toLowerCase();
  return (
    (VIDEO_MIME_TYPES as Record<string, string | undefined>)[extension] ??
    GENERIC_BINARY_MIME_TYPE
  );
}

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
