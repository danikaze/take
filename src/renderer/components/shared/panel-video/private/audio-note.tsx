import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Code } from '@renderer/components/ui/code';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tooltip } from '@renderer/components/ui/tooltip';
import type { MediaQueryErrorKind } from '@shared/api';
import { formatCodec } from '@shared/utils/format';

/**
 * Why the Preview can't play the selected audio track itself, and what is
 * being done about it — the codec is one Chromium can't decode, so the
 * track plays through an audio proxy once converted: `off` — the
 * conversion is turned off (Settings → Playback), so the track stays
 * silent; `queued`/`converting` — the proxy is on its way (`progress`,
 * `0`–`1`, once known); `failed` — it could not be converted. Mirrors the
 * workspace state's audio proxy states (shared components may not import
 * state); the screen maps one onto the other.
 */
export type PanelVideoAudioNote =
  | {
      /** Discriminant: the conversion is turned off. */
      status: 'off';
      /** A staged file needs a separate synchronized audio source. */
      external?: boolean;
      /** The track's codec (ffprobe's `codec_name`). */
      codec: string;
    }
  | {
      /** Discriminant: waiting behind the file's other reads. */
      status: 'queued';
      /** The track's codec (ffprobe's `codec_name`). */
      codec: string;
    }
  | {
      /** Discriminant. */
      status: 'converting';
      /** The track's codec (ffprobe's `codec_name`). */
      codec: string;
      /** How far the conversion got, `0`–`1`; omitted while unknown. */
      progress?: number;
    }
  | {
      /** Discriminant. */
      status: 'failed';
      /** The track's codec (ffprobe's `codec_name`). */
      codec: string;
      /** Why — shown as the note's tooltip copy. */
      error: {
        /** The classified cause. */
        kind: MediaQueryErrorKind;
      };
    };

/** Props for {@link AudioNote}. */
type AudioNoteProps = {
  /** What to say. */
  note: PanelVideoAudioNote;
  /** Opens the setting that turns the conversion on (shown for `off`). */
  onOpenSettings?: () => void;
};

/** The tooltip copy of a failed conversion, per error kind. */
const FAILURE_COPY: Record<MediaQueryErrorKind, string> = {
  'binary-unavailable':
    'ffmpeg is not available, so the track could not be converted',
  'not-found': 'The file could not be found anymore',
  'unreadable': 'ffmpeg could not convert the track',
  'timeout': 'Converting the track took too long',
  'cancelled': 'Converting the track was cancelled',
};

/**
 * The note over the video while the selected audio track can't be heard
 * as is (see {@link PanelVideoAudioNote}): the codec, and either the
 * conversion's progress, the reason it failed (tooltip), or — with the
 * conversion off — the way to the setting.
 *
 * @param props - {@link AudioNoteProps}.
 * @returns The note.
 */
export const AudioNote: FC<AudioNoteProps> = ({ note, onOpenSettings }) => {
  const codec = <Code>{formatCodec(note.codec)}</Code>;
  let content: ReactNode;
  switch (note.status) {
    case 'off':
      content = (
        <>
          <Tooltip
            align="start"
            side="bottom"
            content={
              note.external
                ? 'Turn on “Convert unsupported audio” to play the staged audio alongside the video.'
                : "Chromium, which plays the preview, can't decode this codec. Turn on “Convert unsupported audio” to convert the track into one it can play."
            }
          >
            {note.external ? (
              <span>No audio: staged audio conversion is off</span>
            ) : (
              <span>No audio: the preview can't play {codec}</span>
            )}
          </Tooltip>
          {onOpenSettings && (
            <Button size="sm" variant="ghost" onClick={onOpenSettings}>
              Settings
            </Button>
          )}
        </>
      );
      break;
    case 'queued':
      content = (
        <>
          <Spinner size={12} />
          <span>Waiting to convert the {codec} audio…</span>
        </>
      );
      break;
    case 'converting':
      content = (
        <>
          <Spinner size={12} />
          <span>
            Converting the {codec} audio…
            {note.progress !== undefined &&
              ` ${Math.floor(Math.min(1, Math.max(0, note.progress)) * 100)}%`}
          </span>
        </>
      );
      break;
    case 'failed':
      content = (
        <Tooltip
          align="start"
          side="bottom"
          content={FAILURE_COPY[note.error.kind]}
        >
          <span>No audio: the {codec} track could not be converted</span>
        </Tooltip>
      );
      break;
    default:
      return note satisfies never;
  }

  return (
    <div
      aria-live="polite"
      className={clsx(
        'absolute top-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5',
        'rounded border border-line bg-panel/90 px-2 py-1 text-[11px] text-ink'
      )}
    >
      {content}
    </div>
  );
};
