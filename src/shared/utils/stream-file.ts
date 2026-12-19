import { STREAM_LANGUAGE_TAGS } from '@shared/media/stream-languages';
import { fileExtension, fileStem } from '@shared/utils/file-path';

/** Whether new text tracks in this container use the mov_text encoder. */
export function isMovTextContainer(path: string): boolean {
  return ['mp4', 'm4v', 'mov'].includes(fileExtension(path).toLowerCase());
}

/** Whether an added subtitle has a dot-separated forced marker. */
export function inferForcedSubtitle(name: string): boolean {
  return (
    addedStreamType(name) === 'subtitle' && name.split('.').includes('forced')
  );
}

const streamLanguageTags = new Set(Object.values(STREAM_LANGUAGE_TAGS));
const languageNames = new Intl.DisplayNames('en', {
  type: 'language',
  fallback: 'none',
});

/** Finds the nearest recognized language token before the file extension. */
export function inferStreamLanguage(name: string): string | undefined {
  if (!addedStreamType(name)) return undefined;
  const stem = fileStem(name).toLowerCase();
  // Only split a trailing language suffix so hyphenated titles stay intact.
  const tokens = stem.replace(/-(?=[a-z]{2,3}$)/, '.').split(/[. ]/);
  for (const token of tokens.reverse()) {
    if (!/^[a-z]{2,3}$/.test(token)) continue;
    const tag =
      STREAM_LANGUAGE_TAGS[token] ??
      STREAM_LANGUAGE_TAGS[new Intl.Locale(token).language];
    if (tag) return tag;
    if (
      token.length === 3 &&
      (streamLanguageTags.has(token) || languageNames.of(token))
    )
      return token;
  }
  return undefined;
}

/**
 * File extensions (lowercase, no leading dot) of the TEXT subtitle formats
 * accepted by the drop zone and Add picker. Matroska can copy these tracks
 * and FFmpeg uses `mov_text` for MP4. Bitmap subtitle files
 * (`.sup`, VobSub's `.idx`/`.sub` pair) stay out: an MP4 can't carry them.
 * A client-side pre-filter like `VIDEO_FILE_EXTENSIONS`, not authoritative.
 */
export const SUBTITLE_FILE_EXTENSIONS = ['srt', 'ass', 'ssa', 'vtt'] as const;

/**
 * Audio file extensions (lowercase, no leading dot) accepted by the drop zone
 * and Add picker, with the same pre-filter role as {@link SUBTITLE_FILE_EXTENSIONS}.
 * Whether the edited copy's container takes the codec as-is is only known
 * when the run executes (a WAV's PCM into an MP4 fails there, with ffmpeg's
 * log on the run card).
 */
export const AUDIO_FILE_EXTENSIONS = [
  'aac',
  'ac3',
  'dts',
  'eac3',
  'flac',
  'm4a',
  'mka',
  'mp3',
  'oga',
  'ogg',
  'opus',
  'wav',
  'wma',
] as const;

/** The stream a file adds to the loaded video: what {@link addedStreamType} returns. */
export type AddedStreamType = 'subtitle' | 'audio';

/**
 * The kind of stream a file of this name is added as — by its extension,
 * case-insensitively, per {@link SUBTITLE_FILE_EXTENSIONS} and
 * {@link AUDIO_FILE_EXTENSIONS}. A name with no extension (a leading dot
 * included, see `fileExtension`) matches neither.
 *
 * @param name - The file name (a full path works too — only the extension
 *   after the last `.` is read).
 * @returns `'subtitle'` or `'audio'`, or `undefined` for any other file.
 */
export function addedStreamType(name: string): AddedStreamType | undefined {
  const extension = fileExtension(name).toLowerCase();
  if ((SUBTITLE_FILE_EXTENSIONS as readonly string[]).includes(extension)) {
    return 'subtitle';
  }
  if ((AUDIO_FILE_EXTENSIONS as readonly string[]).includes(extension)) {
    return 'audio';
  }
  return undefined;
}
