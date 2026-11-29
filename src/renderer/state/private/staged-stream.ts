import type {
  AudioStreamDescriptor,
  FileDescriptor,
  SubtitleStreamDescriptor,
} from '@shared/media';
import { fileExtension } from '@shared/utils/file-path';
import {
  addedStreamType,
  inferStreamLanguage,
} from '@shared/utils/stream-file';

/**
 * Synthesizes the stream a staged add-stream job WOULD create, so the
 * Streams panel can show it as a staged "added" row. The filename supplies
 * the language hint and the extension identifies the stream type.
 *
 * @param file - The external file being added.
 * @param index - The container index the new stream would get.
 * @returns The stream descriptor for the staged row.
 */
export function stagedStreamFromFile(
  file: FileDescriptor,
  index: number
): AudioStreamDescriptor | SubtitleStreamDescriptor {
  const segments = file.name.split('.');
  const language = inferStreamLanguage(file.name);
  const extension = fileExtension(file.name).toLowerCase();
  if (addedStreamType(file.name) === 'audio') {
    return {
      index,
      type: 'audio',
      codec: extension,
      language,
      title: file.name,
    };
  }
  return {
    index,
    type: 'subtitle',
    codec: extension || 'srt',
    language,
    title: file.name,
    flags: segments.includes('forced') ? ['forced'] : undefined,
  };
}
