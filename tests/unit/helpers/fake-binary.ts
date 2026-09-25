import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Creates a temp directory for fake binaries (the OS owns its cleanup).
 *
 * @returns The new directory's absolute path.
 */
export function createBinaryDirectory(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'take-fake-bin-'));
}

/**
 * Writes an executable shell script at `<directory>/<fileName>` that ignores
 * its arguments and prints `banner` — a stand-in for `ffmpeg -version` that
 * the probe and detection tests can point at. POSIX only (a `#!/bin/sh`
 * script); callers skip on Windows.
 *
 * @param directory - Where to write it (see {@link createBinaryDirectory}).
 * @param fileName - The executable's name (`ffmpeg`, or anything else to
 *   prove the name is read from the banner).
 * @param banner - What it prints to stdout (`ffmpeg version 9.0.1-test …`).
 * @param exitCode - Its exit code. Defaults to `0`.
 * @returns The script's absolute path.
 */
export async function createFakeBinary(
  directory: string,
  fileName: string,
  banner: string,
  exitCode = 0
): Promise<string> {
  const filePath = path.join(directory, fileName);
  await writeFile(
    filePath,
    `#!/bin/sh\nprintf '%s\\n' ${shellQuote(banner)}\nexit ${exitCode}\n`
  );
  await chmod(filePath, 0o755);
  return filePath;
}

/**
 * Writes an executable shell script at `<directory>/<fileName>` that ignores
 * its arguments and prints the CONTENT of `printedFile` — a stand-in for
 * `ffprobe … -show_streams` replaying a captured fixture. POSIX only.
 *
 * @param directory - Where to write it (see {@link createBinaryDirectory}).
 * @param fileName - The executable's name.
 * @param printedFile - Absolute path of the file whose content it prints.
 * @param exitCode - Its exit code. Defaults to `0`.
 * @returns The script's absolute path.
 */
export async function createFakeBinaryPrintingFile(
  directory: string,
  fileName: string,
  printedFile: string,
  exitCode = 0
): Promise<string> {
  const filePath = path.join(directory, fileName);
  await writeFile(
    filePath,
    `#!/bin/sh\ncat ${shellQuote(printedFile)}\nexit ${exitCode}\n`
  );
  await chmod(filePath, 0o755);
  return filePath;
}

/** Single-quotes a string for `sh`. */
function shellQuote(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

/** The first banner line ffmpeg 9.0.1 prints, for fixtures. */
export const FFMPEG_BANNER =
  'ffmpeg version 9.0.1-test Copyright (c) 2000-2026 the FFmpeg developers';

/** The first banner line ffprobe 9.0.1 prints, for fixtures. */
export const FFPROBE_BANNER =
  'ffprobe version 9.0.1-test Copyright (c) 2007-2026 the FFmpeg developers';
