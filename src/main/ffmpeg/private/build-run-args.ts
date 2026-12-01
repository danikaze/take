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

/** Maps source and added streams, then writes metadata by output index. */
function editedArgs(output: EditedOutput, plan: RunPlan): string[] {
  const explicitOrder =
    output.streamOrderWithAdditions ??
    (output.streamOrder && [...output.streamOrder, ...output.addedStreams]);
  const kept = explicitOrder?.filter(
    (stream) =>
      typeof stream !== 'number' || !output.removedStreams.includes(stream)
  );
  const args = kept
    ? kept.flatMap((stream) => [
        '-map',
        typeof stream === 'number'
          ? `0:${stream}`
          : `${stream.input + 1}:${stream.streamIndex}`,
      ])
    : [
        '-map',
        '0',
        '-map',
        '-0:d',
        ...output.removedStreams.flatMap((index) => ['-map', `-0:${index}`]),
        ...output.addedStreams.flatMap((added) => [
          '-map',
          `${added.input + 1}:${added.streamIndex}`,
        ]),
      ];
  args.push('-c', 'copy');
  const firstEmbedded =
    kept?.findIndex((stream) => typeof stream === 'number') ?? -1;
  const sourceIndex = kept?.[firstEmbedded];
  if (typeof sourceIndex === 'number') {
    // An explicit disposition suppresses FFmpeg's automatic default assignment.
    args.push(
      `-disposition:${firstEmbedded}`,
      output.defaultStreams?.includes(sourceIndex) ? '+default' : '-default'
    );
  }
  if (output.subtitleCodec !== 'copy') {
    args.push('-c:s', output.subtitleCodec);
  }
  const titles = new Map(output.streamTitles);
  const languages = new Map(output.streamLanguages);
  if (kept) {
    kept.forEach((stream, index) => {
      if (typeof stream === 'number') {
        const title = titles.get(stream);
        const language = languages.get(stream);
        if (language !== undefined)
          args.push(`-metadata:s:${index}`, `language=${language}`);
        if (title !== undefined)
          args.push(`-metadata:s:${index}`, `title=${title}`);
      } else {
        writeAddedTags(stream, index);
      }
    });
  } else if (output.addedStreams.length > 0) {
    const { streamCount } = plan.source;
    if (streamCount === undefined) {
      throw new Error(
        `${output.path}: an edited output with added streams needs the source's stream count`
      );
    }
    const keptCount = streamCount - output.removedStreams.length;
    output.addedStreams.forEach((added, position) =>
      writeAddedTags(added, keptCount + position)
    );
  }
  if (output.preserveCueTimes) args.push('-avoid_negative_ts', 'disabled');
  args.push(output.path);
  return args;

  function writeAddedTags(
    added: EditedOutput['addedStreams'][number],
    index: number
  ): void {
    if (added.language !== undefined)
      args.push(`-metadata:s:${index}`, `language=${added.language}`);
    if (added.title !== undefined)
      args.push(`-metadata:s:${index}`, `title=${added.title}`);
  }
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
    ...plan.inputs.flatMap((input) => {
      const format = input.format ?? (input.srt === '' ? 'srt' : undefined);
      return [...(format ? ['-f', format] : []), '-i', input.path];
    }),
    ...outputs,
  ];
}
