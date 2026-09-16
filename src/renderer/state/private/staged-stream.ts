import type { FileDescriptor, SubtitleStreamDescriptor } from '@shared/media';
import { fileExtension } from '@shared/utils/file-path';

/**
 * Synthesizes the stream a staged add-stream job WOULD create, so the
 * Streams panel can show it as a staged "added" row. A mock guess from the
 * file name (`sample.forced.eng.srt` → forced English srt subtitle); real
 * probing of the added file arrives with the media queries (roadmap 5.6).
 *
 * @param file - The external file being added.
 * @param index - The container index the new stream would get.
 * @returns The stream descriptor for the staged row.
 */
export function stagedStreamFromFile(
  file: FileDescriptor,
  index: number
): SubtitleStreamDescriptor {
  const segments = file.name.split('.');
  const language = segments
    .slice(1, -1)
    .find((segment) => /^[a-z]{2,3}$/.test(segment) && segment !== 'forced');
  return {
    index,
    type: 'subtitle',
    codec: fileExtension(file.name) || 'srt',
    language,
    title: file.name,
    flags: segments.includes('forced') ? ['forced'] : undefined,
  };
}
