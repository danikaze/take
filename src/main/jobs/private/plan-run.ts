import type {
  AddedStream,
  ExtractOutput,
  RunInput,
  RunOutput,
  RunPlan,
  RunSource,
} from '@main/ffmpeg';
import {
  isStructuralJob,
  MERGED_SUBTITLE_LANGUAGE,
  orderStreamReferences,
} from '@shared/jobs';
import type { ExtractStreamJob, Job } from '@shared/jobs';
import { subtitleCodecKind } from '@shared/media';
import type { FlagChanges, SubtitleCue } from '@shared/media';
import {
  combineOverlappingCues,
  hasOverlappingCues,
} from '@shared/media/subtitle-overlaps';
import { fileExtension } from '@shared/utils/file-path';
import { formatTimecode } from '@shared/utils/format';
import {
  addedStreamType,
  inferForcedSubtitle,
  inferStreamLanguage,
  isMovTextContainer,
} from '@shared/utils/stream-file';

/**
 * The plan of ONE run from its jobs (roadmap 5.12, commit 3) — the seed of
 * the compiler: every structural job on the run's source folds into one
 * edited output (a removal per remove-stream job, an added input per
 * add-stream job), every extract job becomes an output of its own. Pure;
 * throws on jobs that can't form one run (two sources, a bitmap subtitle
 * extract) — the manager turns a throw into a failed run.
 */

/** Serializes a sorted cue snapshot with fresh SRT numbering. */
function serializeSrt(cues: readonly SubtitleCue[]): string {
  return cues
    .toSorted((a, b) => a.start - b.start)
    .map(
      ({ start, end, text }, index) =>
        `${index + 1}\n${formatTimecode(start).replace('.', ',')} --> ${formatTimecode(end).replace('.', ',')}\n${text}\n\n`
    )
    .join('');
}

/** The output extracting `job`'s stream: text subtitles convert to SRT, everything else copies. */
function extractOutput(job: ExtractStreamJob): ExtractOutput {
  const { stream, outputPath } = job.input;
  if (
    stream.type === 'subtitle' &&
    subtitleCodecKind(stream.codec) !== 'text'
  ) {
    throw new Error(
      `${outputPath}: a ${stream.codec} subtitle stream can't be extracted yet`
    );
  }
  return {
    kind: 'extract',
    path: outputPath,
    streamIndex: stream.index,
    codec: stream.type === 'subtitle' ? 'srt' : 'copy',
  };
}

/** The run's source, with only the facts the job's descriptor carries. */
function runSource(job: Job): RunSource {
  const { path, duration, streamCount } = job.input.source;
  return {
    path,
    ...(duration === undefined ? {} : { duration }),
    ...(streamCount === undefined ? {} : { streamCount }),
  };
}

/**
 * Plans one run over `jobs` — all on the same source, as the manager groups
 * them (roadmap 5.4). No overwrite consent yet: an existing output makes the
 * run fail cleanly (roadmap 5.5's dialog is deferred).
 *
 * @param jobs - The run's jobs, at least one, sharing a source.
 * @returns The run plan.
 * @example
 * ```ts
 * const plan = planRun(jobs.filter((job) => job.runId === runId));
 * // one `edited` output for the structural jobs, one `extract` per extract job
 * ```
 */
export function planRun(
  jobs: readonly Job[],
  subtitleBytes?: (id: string) => Uint8Array
): RunPlan {
  const [first] = jobs;
  if (!first) {
    throw new Error('A run needs at least one job');
  }
  const source = runSource(first);
  const foreign = jobs.find((job) => job.input.source.path !== source.path);
  if (foreign) {
    throw new Error(
      `A run reads one source: ${foreign.input.source.path} is not ${source.path}`
    );
  }

  const inputs: RunInput[] = [];
  const outputs: RunOutput[] = [];
  const structural = jobs.filter(isStructuralJob);
  const [firstStructural] = structural;
  if (firstStructural) {
    const { source: editedSource, outputPath: editedPath } =
      firstStructural.input;
    const outputExtension = fileExtension(editedPath).toLowerCase();
    const textCodec = isMovTextContainer(editedPath)
      ? 'mov_text'
      : outputExtension === 'webm'
        ? 'webvtt'
        : undefined;
    const replacementSource = structural.find(
      (job) =>
        job.type === 'add-stream' && job.input.replacesStream !== undefined
    )?.input.source;
    const changesContainer =
      fileExtension(editedSource.name).toLowerCase() !== outputExtension;
    const remuxStreams = changesContainer
      ? editedSource.remuxStreams
      : undefined;
    if (changesContainer && !remuxStreams) {
      throw new Error(
        'Reopen the source and stage the edits again before changing its container.'
      );
    }
    const removedStreams: number[] = [];
    const addedStreams: AddedStream[] = [];
    const subtitleReplacements = new Map<
      number,
      AddedStream & { flags?: readonly string[] }
    >();
    const removedIndices = new Set(
      structural.flatMap((job) =>
        job.type === 'remove-stream' ? [job.input.stream.index] : []
      )
    );
    const additionsById = new Map<string, AddedStream>();
    const reorder = structural.findLast(
      (job) => job.type === 'reorder-streams'
    );
    const placements = reorder?.input.addedStreamPlacements;
    const addedTitles = new Map(
      placements?.map(({ jobId, title }) => [jobId, title])
    );
    const metadata = new Map(
      reorder?.input.streamMetadata?.map((edit) => [edit.target, edit])
    );
    const streamTitles = new Map<number, string>();
    for (const { index, title } of remuxStreams ?? []) {
      if (title !== undefined) streamTitles.set(index, title);
    }
    for (const [index, title] of reorder?.input.streamTitles ?? []) {
      streamTitles.set(index, title);
    }
    const streamFlagChanges = new Map<number, FlagChanges>();
    const streamLanguages: [number, string][] = [];
    for (const [target, edit] of metadata) {
      if (typeof target !== 'number') continue;
      if (edit.flagChanges) streamFlagChanges.set(target, edit.flagChanges);
      if (edit.title !== undefined) streamTitles.set(target, edit.title);
      if (edit.language !== undefined)
        streamLanguages.push([target, edit.language]);
    }
    for (const job of structural) {
      if (job.input.outputPath !== editedPath) {
        throw new Error(
          `${job.input.outputPath}: structural jobs on one source share one edited copy (${editedPath})`
        );
      }
      switch (job.type) {
        case 'reorder-streams':
          break;
        case 'remove-stream':
          removedStreams.push(job.input.stream.index);
          break;
        case 'add-stream': {
          const replacement = job.input.replacesStream;
          if (replacement !== undefined && removedIndices.has(replacement))
            break;
          let cues = job.input.editedCues ?? job.input.cues;
          if (cues && textCodec === 'mov_text' && hasOverlappingCues(cues)) {
            cues = combineOverlappingCues(cues);
          }
          const codec =
            cues || addedStreamType(job.input.file.name) === 'subtitle'
              ? textCodec
              : undefined;
          const edit = metadata.get(job.id);
          const language =
            edit?.language ??
            (job.input.cues
              ? MERGED_SUBTITLE_LANGUAGE
              : inferStreamLanguage(job.input.file.name));
          const title =
            edit?.title ??
            addedTitles.get(job.id) ??
            (job.input.cues
              ? (job.input.subtitleTitle ?? job.input.file.name)
              : undefined);
          const inferredForced =
            !job.input.cues && inferForcedSubtitle(job.input.file.name);
          const added: AddedStream = {
            ...(inferredForced || edit?.flagChanges
              ? {
                  flagChanges: {
                    ...(inferredForced ? { forced: true } : {}),
                    ...edit?.flagChanges,
                  },
                }
              : {}),
            input: inputs.length,
            streamIndex: 0,
            ...(codec === undefined ? {} : { codec }),
            ...(language === undefined ? {} : { language }),
            ...(title === undefined ? {} : { title }),
          };
          if (replacement === undefined) {
            addedStreams.push(added);
            additionsById.set(job.id, added);
          } else {
            subtitleReplacements.set(replacement, {
              input: added.input,
              streamIndex: added.streamIndex,
              codec: textCodec,
              flags: job.input.source.remuxStreams?.find(
                ({ index }) => index === replacement
              )?.flags,
            });
          }
          const snapshot =
            !cues && addedStreamType(job.input.file.path) === 'subtitle'
              ? subtitleBytes?.(job.id)
              : undefined;
          inputs.push({
            path: job.input.file.path,
            ...(snapshot && { snapshot }),
            ...(cues
              ? { srt: serializeSrt(cues) }
              : (snapshot?.byteLength ?? job.input.file.size) === 0 &&
                  fileExtension(job.input.file.path).toLowerCase() === 'srt'
                ? { format: 'srt' as const }
                : {}),
          });
          break;
        }
        default:
          job satisfies never;
      }
    }
    const streamCodecs: [number, 'mov_text' | 'srt'][] = [];
    for (const stream of remuxStreams ?? []) {
      if (stream.type !== 'subtitle' || removedStreams.includes(stream.index))
        continue;
      if (textCodec === 'mov_text' && stream.codec !== 'mov_text') {
        if (subtitleCodecKind(stream.codec) !== 'text') {
          throw new Error(
            `MP4 cannot store subtitle track #${stream.index} (${stream.codec}). Stage it for removal or select MKV in Settings.`
          );
        }
        streamCodecs.push([stream.index, 'mov_text']);
      } else if (outputExtension === 'mkv' && stream.codec === 'mov_text') {
        streamCodecs.push([stream.index, 'srt']);
      }
    }
    const streamOrder =
      reorder?.input.streamOrder ??
      (
        remuxStreams ??
        (subtitleReplacements.size
          ? replacementSource?.remuxStreams
          : undefined)
      )?.map(({ index }) => index);
    outputs.push({
      kind: 'edited',
      path: editedPath,
      removedStreams,
      addedStreams,
      ...(subtitleReplacements.size ? { subtitleReplacements } : {}),
      ...(streamOrder === undefined ? {} : { streamOrder }),
      ...(streamTitles.size > 0 ? { streamTitles: [...streamTitles] } : {}),
      ...(streamCodecs.length > 0 ? { streamCodecs } : {}),
      ...(reorder
        ? {
            defaultStreams: reorder.input.defaultStreams,
            ...(streamFlagChanges.size ? { streamFlagChanges } : {}),
            ...(placements
              ? {
                  streamOrderWithAdditions: orderStreamReferences(
                    reorder.input.streamOrder,
                    [...additionsById.keys()],
                    placements
                  ).map((reference) =>
                    typeof reference === 'number'
                      ? reference
                      : additionsById.get(reference)!
                  ),
                }
              : {}),
            ...(streamLanguages.length > 0 ? { streamLanguages } : {}),
          }
        : {}),
      ...(inputs.some((input) => input.srt !== undefined)
        ? { preserveCueTimes: true }
        : {}),
    });
  }
  for (const job of jobs) {
    if (job.type === 'extract-stream') {
      outputs.push(
        job.input.cues
          ? {
              kind: 'subtitle-file',
              path: job.input.outputPath,
              srt: serializeSrt(job.input.cues),
            }
          : extractOutput(job)
      );
    }
  }
  return { source, inputs, outputs, overwrite: false };
}
