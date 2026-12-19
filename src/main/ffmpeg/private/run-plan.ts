import type { FlagChanges } from '@shared/media';
import type { Milliseconds } from '@shared/types';

/**
 * ONE ffmpeg invocation as data (roadmap 5.12): the source it reads, the
 * extra inputs it adds streams from, every output it writes in the same
 * pass, and the overwrite consent. Layer B's compiler builds it from a run's
 * jobs; `buildRunArgs` turns it into arguments (and `formatCommand` into the
 * line the cards show), `executeRun` runs it. Nothing here knows about jobs
 * — a plan is what ffmpeg will do, not why.
 */

/**
 * The source file of a run — ffmpeg's input 0. Every output reads from it;
 * the extra inputs (`RunPlan.inputs`) only feed an edited output's added
 * streams.
 */
export type RunSource = {
  /** Absolute path of the file. */
  path: string;
  /**
   * The media's duration, when known: what progress is measured against
   * (`out_time` over it). Without it the run reports no percentage.
   */
  duration?: Milliseconds;
  /**
   * How many streams the source has as the probe lists them — data streams
   * excluded, which the edited output drops too — so where an added stream
   * lands in the edited output's numbering is known. Required by an edited
   * output with added streams (their tags are set by output index);
   * irrelevant otherwise.
   */
  streamCount?: number;
};

/** An extra input of a run: an external file whose stream an edited output adds. */
export type RunInput = {
  /** Demuxer to use when an empty external input cannot be auto-detected. */
  format?: 'srt';
  /** Original subtitle bytes, materialized with the source extension. */
  snapshot?: Uint8Array;
  /** Generated SRT materialized only for execution. */
  srt?: string;
  /** Absolute path of the file. */
  path: string;
};

/**
 * How an extracted stream is written: `copy` keeps its codec as-is (audio,
 * video, and the subtitle formats with a file format of their own), `srt`
 * converts a TEXT subtitle stream to SRT — the extension the derived output
 * name assumes.
 */
export type ExtractCodec = 'copy' | 'srt';

/** A run output that writes ONE source stream into a file of its own. */
export type ExtractOutput = {
  /** Discriminant. */
  kind: 'extract';
  /** Absolute path of the produced file; its extension picks the container. */
  path: string;
  /** Container index of the source stream (`-map 0:<index>`). */
  streamIndex: number;
  /** How the stream is written (see {@link ExtractCodec}). */
  codec: ExtractCodec;
};

/** A stream an edited output appends from one of the run's extra inputs. */
export type AddedStream = {
  /**
   * Index into `RunPlan.inputs`. ffmpeg numbers the file one higher, since
   * the source is its input 0.
   */
  input: number;
  /** Index of the stream within that input (`0` for a subtitle file). */
  streamIndex: number;
  /** Text encoder for this addition; omitted when the stream can be copied. */
  codec?: 'mov_text' | 'webvtt';
  /** ISO 639 language to tag the added stream with (a bare subtitle file carries none). */
  language?: string;
  flagChanges?: FlagChanges;
  /** Title to tag the added stream with. */
  title?: string;
};

/**
 * A run output that copies the source with its structure changed: every
 * source stream but the removed ones (and data streams, which no target
 * container reliably takes), then the added ones, in order — one output per
 * source, shared by every structural job on it (roadmap 5.4).
 */
export type EditedOutput = {
  /** Discriminant. */
  kind: 'edited';
  /** Absolute path of the produced file — the source's edited copy, never the source. */
  path: string;
  /** Container indexes of the source streams left out. */
  removedStreams: readonly number[];
  subtitleReplacements?: ReadonlyMap<
    number,
    AddedStream & { flags?: readonly string[] }
  >;
  streamOrder?: readonly number[];
  /** Explicit output order including additions, before removing embedded streams. */
  streamOrderWithAdditions?: readonly (number | AddedStream)[];
  defaultStreams?: readonly number[];
  streamFlagChanges?: ReadonlyMap<number, FlagChanges>;
  streamTitles?: readonly (readonly [index: number, title: string])[];
  streamLanguages?: readonly (readonly [index: number, language: string])[];
  /** Codec overrides for embedded tracks, keyed by original stream index. */
  streamCodecs?: readonly (readonly [
    index: number,
    codec: 'mov_text' | 'srt',
  ])[];
  /** Streams appended from the extra inputs, in output order. */
  addedStreams: readonly AddedStream[];
  /** Keeps generated cue timestamps even when the source has negative priming packets. */
  preserveCueTimes?: boolean;
};

/** An output of a run, discriminated on `kind`. */
export type RunOutput =
  | ExtractOutput
  | EditedOutput
  | {
      /** A generated SRT export written verbatim. */
      kind: 'subtitle-file';
      /** Absolute path of the produced file. */
      path: string;
      /** The serialized SRT to write. */
      srt: string;
    };

/** One ffmpeg invocation as data — see the module doc. */
export type RunPlan = {
  /** The file every output reads from (ffmpeg's input 0). */
  source: RunSource;
  /** External files an edited output adds streams from (ffmpeg's inputs 1…). */
  inputs: readonly RunInput[];
  /** The files written, all in one pass; at least one. */
  outputs: readonly RunOutput[];
  /**
   * Whether existing outputs may be replaced — the user's explicit consent
   * (roadmap 5.5): `-y` with it, `-n` without. Global to the run, as
   * ffmpeg's flag is.
   */
  overwrite: boolean;
};
