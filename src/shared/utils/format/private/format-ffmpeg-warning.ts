import { unavailableBinaries } from '@shared/api';
import type { FfmpegStatus } from '@shared/api';

/**
 * Formats the app shell's degraded-state notice from the binary resolution
 * (`ffmpeg not available · set up`, `ffmpeg and ffprobe not available · set
 * up`), or `undefined` while every binary resolved — the status bar then
 * shows the jobs summary instead (roadmap 4.6).
 *
 * @param status - The current resolution snapshot.
 * @returns The notice naming the unavailable binaries, or `undefined`.
 */
export function formatFfmpegWarning(status: FfmpegStatus): string | undefined {
  const missing = unavailableBinaries(status);
  if (missing.length === 0) return undefined;
  return `${missing.join(' and ')} not available · set up`;
}
