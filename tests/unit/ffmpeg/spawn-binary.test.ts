import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FfmpegError, spawnBinary, STDERR_TAIL_LINES } from '@main/ffmpeg';

/** The host Node as a fake binary: `node -e <script>` prints, sleeps, exits. */
const node = process.execPath;
const script = (code: string): string[] => ['-e', code];

/** Runs and returns the rejection, typed. */
async function failure(run: Promise<void>): Promise<FfmpegError> {
  try {
    await run;
  } catch (error) {
    expect(error).toBeInstanceOf(FfmpegError);
    return error as FfmpegError;
  }
  throw new Error('expected the run to reject');
}

describe('spawnBinary', () => {
  it('resolves on exit 0, streaming stdout and stderr line by line', async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    await spawnBinary(
      node,
      script(
        `process.stdout.write('a\\nb\\n'); process.stderr.write('e1\\ne2\\n');`
      ),
      {
        onStdout: (line) => stdout.push(line),
        onStderr: (line) => stderr.push(line),
      }
    );
    expect(stdout).toEqual(['a', 'b']);
    expect(stderr).toEqual(['e1', 'e2']);
  });

  it('delivers a final line that has no line break', async () => {
    const stdout: string[] = [];
    await spawnBinary(node, script(`process.stdout.write('tail');`), {
      onStdout: (line) => stdout.push(line),
    });
    expect(stdout).toEqual(['tail']);
  });

  it('reassembles a multibyte character split across two chunks', async () => {
    const stdout: string[] = [];
    await spawnBinary(
      node,
      script(
        `const b = Buffer.from('こんにちは\\n');` +
          `process.stdout.write(b.subarray(0, 4));` +
          `setTimeout(() => process.stdout.write(b.subarray(4)), 30);`
      ),
      { onStdout: (line) => stdout.push(line) }
    );
    expect(stdout).toEqual(['こんにちは']);
  });

  it('treats a bare carriage return as a line break (ffmpeg -stats redraws)', async () => {
    const stderr: string[] = [];
    await spawnBinary(
      node,
      script(`process.stderr.write('frame=1\\rframe=2\\n');`),
      { onStderr: (line) => stderr.push(line) }
    );
    expect(stderr).toEqual(['frame=1', 'frame=2']);
  });

  it('rejects a non-zero exit with the code and the stderr tail', async () => {
    const error = await failure(
      spawnBinary(
        node,
        script(`process.stderr.write('boom\\nbang\\n'); process.exit(3);`)
      )
    );
    expect(error.kind).toBe('exit');
    expect(error.exitCode).toBe(3);
    expect(error.stderrTail).toBe('boom\nbang');
    expect(error.message).toContain('exited with code 3');
  });

  it('bounds the stderr tail to the last lines', async () => {
    const error = await failure(
      spawnBinary(
        node,
        script(
          `for (let i = 0; i < ${STDERR_TAIL_LINES + 20}; i++) process.stderr.write('line ' + i + '\\n');` +
            `process.exit(1);`
        )
      )
    );
    const lines = error.stderrTail.split('\n');
    expect(lines).toHaveLength(STDERR_TAIL_LINES);
    expect(lines.at(-1)).toBe(`line ${STDERR_TAIL_LINES + 19}`);
  });

  it('classifies a missing binary as binary-missing (the ENOENT error event)', async () => {
    const error = await failure(spawnBinary('/nonexistent/dir/ffmpeg', []));
    expect(error.kind).toBe('binary-missing');
    expect(error.message).toContain('ENOENT');
  });

  it.skipIf(process.platform === 'win32')(
    'classifies a file the OS refuses to execute as spawn',
    async () => {
      const error = await failure(
        spawnBinary(fileURLToPath(import.meta.url), ['-version'])
      );
      expect(error.kind).toBe('spawn');
      expect(error.message).toContain('EACCES');
    }
  );

  it('kills a child that outlives its timeout and rejects with timeout', async () => {
    const started = Date.now();
    const error = await failure(
      spawnBinary(node, script(`setTimeout(() => {}, 10_000);`), {
        timeout: 150,
      })
    );
    expect(error.kind).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('kills the child on abort and rejects with cancelled', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    const error = await failure(
      spawnBinary(node, script(`setTimeout(() => {}, 10_000);`), {
        signal: controller.signal,
      })
    );
    expect(error.kind).toBe('cancelled');
  });

  it('writes the graceful q on abort under gracefulStop and still rejects cancelled on exit 0', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    const stdout: string[] = [];
    const error = await failure(
      spawnBinary(
        node,
        script(
          `process.stdin.on('data', (chunk) => {` +
            `if (String(chunk).includes('q')) { process.stdout.write('quit\\n'); process.exit(0); }` +
            `}); setTimeout(() => {}, 10_000);`
        ),
        {
          signal: controller.signal,
          gracefulStop: 5_000,
          onStdout: (line) => stdout.push(line),
        }
      )
    );
    expect(error.kind).toBe('cancelled');
    expect(stdout).toEqual(['quit']);
  });

  it('kills a child that ignores the q once the grace runs out', async () => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    const started = Date.now();
    const error = await failure(
      spawnBinary(
        node,
        script(`process.stdin.resume(); setTimeout(() => {}, 10_000);`),
        { signal: controller.signal, gracefulStop: 100 }
      )
    );
    expect(error.kind).toBe('cancelled');
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('rejects at once when the signal is already aborted', async () => {
    const error = await failure(
      spawnBinary(node, script(`process.exit(0);`), {
        signal: AbortSignal.abort(),
      })
    );
    expect(error.kind).toBe('cancelled');
  });
});
