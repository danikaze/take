import { clsx } from 'clsx';
import { Fragment, type FC, type ReactNode } from 'react';

import type {
  BitsPerSecond,
  Bytes,
  FramesPerSecond,
  Hertz,
  Milliseconds,
  Resolution,
} from '@shared/types';
import {
  formatBitrate,
  formatCueCount,
  formatFileSize,
  formatFrameRate,
  formatMediaDuration,
  formatResolution,
  formatSampleRate,
} from '@shared/utils/format';

/**
 * Every detail fact a media entity (file, stream, attachment, …) can carry,
 * properly typed — callers pass the raw values and {@link DetailLine} owns
 * how each one is formatted, the order they appear in, and the joining. All
 * fields are optional: pass what the entity has, only that is shown.
 */
export type MediaDetails = {
  /** Container/format label, shown as-is (e.g. `mkv`, `matroska`). */
  container?: string;
  /** Frame size; shown as `1920×1080`. */
  resolution?: Resolution;
  /** Frame rate; shown with up to two decimal places, e.g. `23.97 fps`. */
  frameRate?: FramesPerSecond;
  /** Channel layout label, shown as-is (e.g. `5.1`, `stereo`). */
  channelLayout?: string;
  /** Sample rate; shown in kHz (e.g. `48 kHz` for `48_000`). */
  sampleRate?: Hertz;
  /** Bit rate; shown in kb/s below 1 Mb/s, Mb/s above (e.g. `320 kb/s`). */
  bitrate?: BitsPerSecond;
  /** Number of subtitle cues; shown as `498 cues`. */
  cueCount?: number;
  cuesEdited?: boolean;
  /** Duration in ms. Shown as `m:ss`, or `h:mm:ss` from one hour up. */
  duration?: Milliseconds;
  /** Data size; shown human-readable (e.g. `356 MB`). */
  size?: Bytes;
  /** Attached file name, shown as-is (e.g. `OpenSans-Bold.ttf`). */
  fileName?: string;
  /** MIME type, shown as-is (e.g. `application/x-truetype-font`). */
  mimeType?: string;
};

/**
 * The canonical order of every {@link MediaDetails} field — one entry per
 * field, mapped to its `@renderer/utils/format` formatter and applied top to
 * bottom, so every caller shows the same facts the same way in the same
 * order. As-is string fields pass through unformatted.
 */
function formatDetails(details: MediaDetails): ReactNode[] {
  return [
    details.container ?? '',
    formatResolution(details.resolution),
    formatFrameRate(details.frameRate),
    details.channelLayout ?? '',
    formatSampleRate(details.sampleRate),
    formatBitrate(details.bitrate),
    formatCueCount(details.cueCount),
    details.cuesEdited ? <strong>edited</strong> : '',
    formatMediaDuration(details.duration),
    formatFileSize(details.size),
    details.fileName ?? '',
    details.mimeType ?? '',
  ].filter((part) => part !== '');
}

/** Props for {@link DetailLine}. */
export type DetailLineProps = {
  /** The typed detail fields to show ({@link MediaDetails}). */
  details: MediaDetails;
  /**
   * Extra classes merged after the built-in ones (layout/size only — the
   * muted color is built in). Font size and family are inherited.
   */
  className?: string;
};

/**
 * A muted line of media detail facts joined by ` · ` — the one way detail
 * lines are rendered (file chips, stream rows, …). Callers pass the raw typed
 * fields; this component owns the field→formatter mapping and the canonical
 * ordering, so the same data can never render differently in two places.
 *
 * @param props - {@link DetailLineProps}.
 * @returns The rendered line, or `null` when every field is absent.
 * @example
 * ```tsx
 * <DetailLine details={{ container: 'mkv', duration: 1452000, size: 373293056 }} />
 * // → mkv · 24:12 · 356 MB
 * ```
 */
export const DetailLine: FC<DetailLineProps> = ({ details, className }) => {
  const parts = formatDetails(details);

  if (parts.length === 0) {
    return null;
  }

  return (
    <span className={clsx('text-ink-soft', className)}>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && ' · '}
          {part}
        </Fragment>
      ))}
    </span>
  );
};
