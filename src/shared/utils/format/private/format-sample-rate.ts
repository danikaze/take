import type { Hertz } from '@shared/types';

/**
 * Formats an audio sample rate in hertz as kHz (`48000` → `48 kHz`,
 * `44100` → `44.1 kHz`).
 *
 * @param sampleRate - The sample rate to format, or `undefined` when absent.
 * @returns The formatted sample rate, or `''` when `sampleRate` is `undefined`.
 */
export function formatSampleRate(sampleRate: Hertz | undefined): string {
  if (sampleRate === undefined) return '';

  return `${sampleRate / 1000} kHz`;
}
