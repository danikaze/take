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
import type { SubtitleCue } from '@shared/media';
import { fileExtension } from '@shared/utils/file-path';
import { formatTimecode } from '@shared/utils/format';
import { inferStreamLanguage } from '@shared/utils/stream-file';

import { needsMatroskaForSubtitleSnapshot } from './output-path';

/**
 * The plan of ONE run from its jobs (roadmap 5.12, commit 3) — the seed of
 * the compiler: every structural job on the run's source folds into one
 * edited output (a removal per remove-stream job, an added input per
 * add-stream job), every extract job becomes an output of its own. Pure;
 * throws on jobs that can't form one run (two sources, a bitmap subtitle
 * extract) — the manager turns a throw into a failed run.
 */

/** Containers whose only text-subtitle codec is `mov_text`: an edited copy converts. */
const MOV_TEXT_CONTAINERS = ['mp4', 'm4v', 'mov'];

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
export function planRun(jobs: readonly Job[]): RunPlan {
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
    const editedPath = firstStructural.input.outputPath;
    const removedStreams: number[] = [];
    const addedStreams: AddedStream[] = [];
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
    const streamTitles = new Map(reorder?.input.streamTitles);
    const streamLanguages: [number, string][] = [];
    for (const [target, edit] of metadata) {
      if (typeof target !== 'number') continue;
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
          const cues = job.input.editedCues ?? job.input.cues;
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
          const added: AddedStream = {
            input: inputs.length,
            streamIndex: 0,
            ...(language === undefined ? {} : { language }),
            ...(title === undefined ? {} : { title }),
          };
          addedStreams.push(added);
          additionsById.set(job.id, added);
          inputs.push({
            path: job.input.file.path,
            ...(cues
              ? { srt: serializeSrt(cues) }
              : job.input.file.size === 0 &&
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
    const convertsToMatroska =
      needsMatroskaForSubtitleSnapshot(firstStructural.input.source) &&
      fileExtension(editedPath).toLowerCase() === 'mkv';
    outputs.push({
      kind: 'edited',
      path: editedPath,
      removedStreams,
      addedStreams,
      ...(reorder
        ? {
            streamOrder: reorder.input.streamOrder,
            defaultStreams: reorder.input.defaultStreams,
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
            ...(streamTitles.size > 0
              ? { streamTitles: [...streamTitles] }
              : {}),
            ...(streamLanguages.length > 0 ? { streamLanguages } : {}),
          }
        : {}),
      ...(inputs.some((input) => input.srt !== undefined)
        ? { preserveCueTimes: true }
        : {}),
      subtitleCodec:
        reorder && addedStreams.length === 0
          ? 'copy'
          : convertsToMatroska
            ? 'srt'
            : MOV_TEXT_CONTAINERS.includes(
                  fileExtension(editedPath).toLowerCase()
                )
              ? 'mov_text'
              : 'copy',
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
