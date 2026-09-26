/** An argument that reads fine bare: no whitespace, quotes or shell characters. */
const PLAIN_ARGUMENT = /^[A-Za-z0-9_./:=+@%,-]+$/;

/** Single-quotes an argument POSIX-style when it needs it. */
function quoteArgument(argument: string): string {
  if (PLAIN_ARGUMENT.test(argument)) return argument;
  return `'${argument.replaceAll("'", `'\\''`)}'`;
}

/**
 * Formats a run's essential arguments (`buildRunArgs`) as the command line
 * the cards show: `ffmpeg` — the name, never the resolved path — followed
 * by the arguments, each single-quoted when it holds a space or another
 * shell character. DISPLAY ONLY: the run is spawned from the argument
 * array and no shell ever parses this string; the quoting is a reading aid
 * that happens to paste into a POSIX shell.
 *
 * @param args - The essential arguments.
 * @returns The command line.
 * @example
 * ```ts
 * formatCommand(['-n', '-i', '/m/my movie.mkv', '-map', '0:3', '-c:s', 'srt', '/m/my movie.eng.srt']);
 * // "ffmpeg -n -i '/m/my movie.mkv' -map 0:3 -c:s srt '/m/my movie.eng.srt'"
 * ```
 */
export function formatCommand(args: readonly string[]): string {
  return ['ffmpeg', ...args.map(quoteArgument)].join(' ');
}
