import type {
  EditedOutput,
  ExtractOutput,
  RunOutput,
  RunPlan,
} from './run-plan';

/**
 * The pure arg builder of the operations (roadmap 5.1 A): a {@link RunPlan}
 * in, ffmpeg's arguments out — the ESSENTIAL ones, what the command line
 * on the cards shows (`formatCommand`). The plumbing that makes a run
 * observable (`-progress`, `-nostats`, …) is prepended by `executeRun`, so
 * the displayed command stays what a user would type.
 */

/** Arguments of an extract output: its map, its codec choice, its path. */
function extractArgs(output: ExtractOutput): string[] {
  return [
    '-map',
    `0:${output.streamIndex}`,
    ...(output.codec === 'srt' ? ['-c:s', 'srt'] : ['-c', 'copy']),
    output.path,
  ];
}

/**
 * Arguments of an edited output. `-map 0` takes every source stream, the
 * negative maps drop data streams and the removed ones, then each added
 * stream is mapped from its input. Output options are positional, so the
 * codec choice and the added streams' tags follow — tags by OUTPUT stream
 * index, which is where the kept streams end and the added ones start.
 */
function editedArgs(output: EditedOutput, plan: RunPlan): string[] {
  const keptStreams = output.streamOrder?.filter(
    (index) => !output.removedStreams.includes(index)
  );
  const args = keptStreams
    ? keptStreams.flatMap((index) => ['-map', `0:${index}`])
    : [
        '-map',
        '0',
        '-map',
        '-0:d',
        ...output.removedStreams.flatMap((index) => ['-map', `-0:${index}`]),
      ];
  for (const added of output.addedStreams) {
    args.push('-map', `${added.input + 1}:${added.streamIndex}`);
  }
  args.push('-c', 'copy');
  const firstKept = keptStreams?.[0];
  if (firstKept !== undefined) {
    // An explicit disposition suppresses FFmpeg's automatic default assignment.
    args.push(
      '-disposition:0',
      output.defaultStreams?.includes(firstKept) ? '+default' : '-default'
    );
  }
  if (output.subtitleCodec !== 'copy') {
    args.push('-c:s', output.subtitleCodec);
  }
  if (output.addedStreams.length > 0) {
    const { streamCount } = plan.source;
    if (streamCount === undefined) {
      throw new Error(
        `${output.path}: an edited output with added streams needs the source's stream count`
      );
    }
    const kept =
      keptStreams?.length ?? streamCount - output.removedStreams.length;
    output.addedStreams.forEach((added, position) => {
      const index = kept + position;
      if (added.language !== undefined) {
        args.push(`-metadata:s:${index}`, `language=${added.language}`);
      }
      if (added.title !== undefined) {
        args.push(`-metadata:s:${index}`, `title=${added.title}`);
      }
    });
  }
  if (output.preserveCueTimes) args.push('-avoid_negative_ts', 'disabled');
  args.push(output.path);
  return args;
}

/** The arguments of one output, by kind. */
function outputArgs(output: RunOutput, plan: RunPlan): string[] {
  switch (output.kind) {
    case 'extract':
      return extractArgs(output);
    case 'edited':
      return editedArgs(output, plan);
    case 'subtitle-file':
      return [];
    default:
      return output satisfies never;
  }
}

/**
 * Builds the essential ffmpeg arguments of a run: the consent flag, the
 * inputs (source first), then every output's own block. Pure; throws only
 * on a plan the compiler must never produce (an edited output adding
 * streams to a source of unknown stream count).
 *
 * @param plan - The run.
 * @returns The arguments, one per element — never joined, never shell-parsed.
 * @example
 * ```ts
 * buildRunArgs({
 *   source: { path: '/m/sample.mkv' },
 *   inputs: [],
 *   outputs: [{ kind: 'extract', path: '/m/sample.eng.srt', streamIndex: 3, codec: 'srt' }],
 *   overwrite: false,
 * });
 * // ['-n', '-i', '/m/sample.mkv', '-map', '0:3', '-c:s', 'srt', '/m/sample.eng.srt']
 * ```
 */
export function buildRunArgs(plan: RunPlan): string[] {
  const outputs = plan.outputs.flatMap((output) => outputArgs(output, plan));
  if (outputs.length === 0) return [];
  return [
    plan.overwrite ? '-y' : '-n',
    '-i',
    plan.source.path,
    ...plan.inputs.flatMap((input) => ['-i', input.path]),
    ...outputs,
  ];
}
