/**
 * Display labels for the codec names whose ffprobe `codec_name` is not what
 * people call the format. Everything else displays as ffprobe names it
 * (`h264`, `aac`, `ass`, …).
 */
const CODEC_LABELS: Readonly<Record<string, string>> = {
  subrip: 'srt',
  webvtt: 'vtt',
  mov_text: 'tx3g',
  hdmv_pgs_subtitle: 'pgs',
  dvd_subtitle: 'vobsub',
  dvb_subtitle: 'dvb',
};

/**
 * Formats a codec for display: ffprobe's `codec_name`, except the few whose
 * common name differs (`subrip` → `srt`, `hdmv_pgs_subtitle` → `pgs`). The
 * descriptor keeps the raw name — it is the parseable atom every rule
 * (`subtitleCodecKind`) keys on; only the rendering changes.
 *
 * @param codec - ffprobe's `codec_name`.
 * @returns The label to show.
 */
export function formatCodec(codec: string): string {
  return CODEC_LABELS[codec] ?? codec;
}
