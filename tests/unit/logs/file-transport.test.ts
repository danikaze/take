import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createFileTransport,
  createLogger,
  formatFileLine,
  LOG_FILES_KEPT,
  logFileName,
} from '@main/logs';

/** A fixed launch time: 2026-10-05 14:03:27 local. */
const STARTED_AT = new Date(2026, 9, 5, 14, 3, 27, 500).getTime();

let directory: string;

beforeEach(async () => {
  directory = path.join(
    await mkdtemp(path.join(tmpdir(), 'take-logs-')),
    'logs'
  );
});

afterEach(async () => {
  await rm(path.dirname(directory), { recursive: true, force: true });
});

describe('logFileName', () => {
  it('names the file after the local launch time, dashes instead of colons', () => {
    expect(logFileName(STARTED_AT)).toBe('2026-10-05_14-03-27.txt');
    expect(logFileName(new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe(
      '2026-01-02_03-04-05.txt'
    );
  });
});

describe('formatFileLine', () => {
  it('writes the full local timestamp, the level and the source, then a newline', () => {
    expect(
      formatFileLine({
        index: 3,
        time: new Date(2026, 9, 5, 14, 3, 27, 123).getTime(),
        level: 'error',
        source: 'renderer',
        message: 'Uncaught error: boom\n    at x',
      })
    ).toBe(
      '2026-10-05 14:03:27.123 [error] [renderer] Uncaught error: boom\n    at x\n'
    );
  });
});

describe('createFileTransport', () => {
  it('creates the folder and the file on the first entry it takes, then appends', async () => {
    const file = createFileTransport({
      directory,
      level: 'warn',
      startedAt: STARTED_AT,
    });
    const logger = createLogger();
    logger.addTransport(file);

    logger.info('below the threshold');
    await expect(readdir(path.dirname(directory))).resolves.toEqual([]);

    logger.warn('first');
    logger.error('second');
    file.close();

    expect(file.path).toBe(path.join(directory, '2026-10-05_14-03-27.txt'));
    const lines = (await readFile(file.path, 'utf8')).trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/ \[warn\] \[main\] first$/);
    expect(lines[1]).toMatch(/ \[error\] \[main\] second$/);
  });

  it('appends to an existing file of the same launch second', async () => {
    const first = createFileTransport({
      directory,
      level: 'info',
      startedAt: STARTED_AT,
    });
    first.write({
      index: 0,
      time: STARTED_AT,
      level: 'info',
      source: 'main',
      message: 'one',
    });
    first.close();
    const second = createFileTransport({
      directory,
      level: 'info',
      startedAt: STARTED_AT,
    });
    second.write({
      index: 0,
      time: STARTED_AT,
      level: 'info',
      source: 'main',
      message: 'two',
    });
    second.close();
    expect(
      (await readFile(first.path, 'utf8')).trimEnd().split('\n')
    ).toHaveLength(2);
  });

  it('follows setLevel live', async () => {
    const file = createFileTransport({
      directory,
      level: 'off',
      startedAt: STARTED_AT,
    });
    const logger = createLogger();
    logger.addTransport(file);

    logger.error('dropped while off');
    file.setLevel('debug');
    logger.debug('kept');
    file.close();

    const content = await readFile(file.path, 'utf8');
    expect(content).not.toContain('dropped');
    expect(content).toContain('[debug] [main] kept');
  });

  it('takes nothing once closed', () => {
    const file = createFileTransport({
      directory,
      level: 'debug',
      startedAt: STARTED_AT,
    });
    file.close();
    expect(file.level).toBe('off');
  });

  it('turns itself off and reports once when writing fails', async () => {
    // A FILE where the folder should be: creating the folder fails.
    await writeFile(directory, 'not a folder');
    const onError = vi.fn();
    const file = createFileTransport({
      directory,
      level: 'debug',
      startedAt: STARTED_AT,
      onError,
    });
    const logger = createLogger();
    logger.addTransport(file);

    logger.error('first');
    logger.error('second');

    expect(onError).toHaveBeenCalledTimes(1);
    expect(file.level).toBe('off');
  });

  describe('sweep', () => {
    /** Writes empty files with the given names into the logs folder. */
    async function seed(names: string[]): Promise<void> {
      await mkdir(directory, { recursive: true });
      await Promise.all(
        names.map((name) => writeFile(path.join(directory, name), ''))
      );
    }

    it('keeps the newest files of the last launches, this one included', async () => {
      const older = Array.from(
        { length: 12 },
        (_, day) => `2026-09-${String(day + 1).padStart(2, '0')}_10-00-00.txt`
      );
      await seed([...older, 'notes.txt', '2026-09-01_10-00-00.log']);
      const file = createFileTransport({
        directory,
        level: 'warn',
        startedAt: STARTED_AT,
        keep: 5,
      });

      const deleted = await file.sweep();

      // Four older files stay; with this launch's, five.
      expect(deleted).toHaveLength(8);
      expect(deleted).toContain('2026-09-01_10-00-00.txt');
      expect((await readdir(directory)).sort()).toEqual([
        '2026-09-01_10-00-00.log',
        '2026-09-09_10-00-00.txt',
        '2026-09-10_10-00-00.txt',
        '2026-09-11_10-00-00.txt',
        '2026-09-12_10-00-00.txt',
        'notes.txt',
      ]);
    });

    it("never deletes this launch's own file", async () => {
      await seed([logFileName(STARTED_AT), '2026-09-01_10-00-00.txt']);
      const file = createFileTransport({
        directory,
        level: 'warn',
        startedAt: STARTED_AT,
        keep: 1,
      });
      expect(await file.sweep()).toEqual(['2026-09-01_10-00-00.txt']);
      expect(await readdir(directory)).toEqual([logFileName(STARTED_AT)]);
    });

    it('does nothing without a logs folder', async () => {
      const file = createFileTransport({
        directory,
        level: 'warn',
        startedAt: STARTED_AT,
      });
      expect(await file.sweep()).toEqual([]);
    });

    it(`keeps ${LOG_FILES_KEPT} files by default`, async () => {
      await seed(
        Array.from(
          { length: LOG_FILES_KEPT + 3 },
          (_, day) => `2026-08-${String(day + 1).padStart(2, '0')}_10-00-00.txt`
        )
      );
      const file = createFileTransport({
        directory,
        level: 'warn',
        startedAt: STARTED_AT,
      });
      await file.sweep();
      expect(await readdir(directory)).toHaveLength(LOG_FILES_KEPT - 1);
    });
  });
});
