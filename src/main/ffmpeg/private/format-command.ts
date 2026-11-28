/** An argument that reads fine bare: no whitespace, quotes or shell characters. */
const PLAIN_ARGUMENT = /^[A-Za-z0-9_./:=+@%,-]+$/;

/** Single-quotes an argument POSIX-style when it needs it. */
function quoteArgument(argument: string): string {
  if (PLAIN_ARGUMENT.test(argument)) return argument;
  return `'${argument.replaceAll("'", `'\\''`)}'`;
}

/** Limit for packed flags, including indentation and the continuation marker. */
const LINE_WIDTH = 80;
const INDENT = '  ';
const CONTINUATION = ' \\';

/**
 * Formats the essential arguments from `buildRunArgs` for the Jobs preview.
 * File paths and their input flags get their own lines. Consecutive maps
 * stay on one line. Other short options wrap at argument boundaries.
 * The run itself is spawned from the argument array without a shell.
 *
 * @param args - The essential arguments.
 * @returns A POSIX-style command with line continuations.
 */
export function formatCommand(args: readonly string[]): string {
  const lines: string[] = [];
  let line = 'ffmpeg';
  let packingMaps = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index]!;
    const isFlag = argument.startsWith('-');
    // The run builder only emits two valueless flags. Consume option values
    // explicitly so a negative map or disposition stays with its option.
    const value =
      isFlag && argument !== '-n' && argument !== '-y'
        ? args[++index]
        : undefined;
    const group =
      value === undefined
        ? quoteArgument(argument)
        : `${argument} ${quoteArgument(value)}`;
    const ownLine = argument === '-i' || !isFlag;
    const isMap = argument === '-map';

    if (
      line &&
      (ownLine ||
        isMap !== packingMaps ||
        (!isMap &&
          line.length + 1 + group.length + CONTINUATION.length > LINE_WIDTH))
    ) {
      lines.push(line);
      line = '';
    }
    line = line ? `${line} ${group}` : `${INDENT}${group}`;
    if (ownLine) {
      lines.push(line);
      line = '';
    }
    packingMaps = isMap;
  }

  if (line) lines.push(line);
  return lines.join(`${CONTINUATION}\n`);
}
