import { readFile, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import {
  jobsHandlers,
  setJobWorkspace,
  stagedSubtitleBytes,
} from '@main/api/jobs';
import { mediaHandlers } from '@main/api/media';
import { log } from '@main/logs';

import { createTempDir } from './helpers/temp-dir';

const settings = vi.hoisted(() => ({ convert: false }));
const spawn = vi.hoisted(() => vi.fn());
vi.mock('@main/ffmpeg/private/spawn-binary', () => ({
  spawnBinary: spawn,
  STDERR_TAIL_LINES: 10,
}));
vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }));
vi.mock('@main/api/events', () => ({ emitApiEvent: vi.fn() }));
vi.mock('@main/settings', () => ({
  readSetting: (key: string) =>
    key === 'convertAddedSubtitlesToUtf8' ? settings.convert : 'source',
  onSettingChange: vi.fn(),
}));
vi.mock('@main/api/ffmpeg', () => ({
  getBinaryResolver: () => ({
    current: async () => ({
      ffmpeg: { path: 'ffmpeg', version: '1' },
      ffprobe: { version: '1' },
    }),
  }),
}));

it('repairs invalid ASS text for preview only after removal and redo', async () => {
  const dir = await createTempDir('staged-subtitles');
  const source = {
    path: join(dir, 'movie.mkv'),
    name: 'movie.mkv',
    streamCount: 1,
  };
  const file = { path: join(dir, 'track.ass'), name: 'track.ass' };
  const bytes = Buffer.from([0x81, 0x40, 0x0d, 0x0a]);
  const session = new AbortController();
  setJobWorkspace(source.path, session.signal);
  await writeFile(file.path, bytes);
  const job = await jobsHandlers.create('add-stream', { source, file });
  await unlink(file.path);
  await jobsHandlers.discard(job.id);
  expect(await jobsHandlers.restorePending([{ id: job.id, after: job }])).toBe(
    true
  );
  const copies: { path: string; bytes: Buffer }[] = [];
  spawn.mockImplementation(async (_binary: string, args: string[]) => {
    const path = args[args.lastIndexOf('-i') + 1]!;
    copies.push({ path, bytes: await readFile(path) });
    if (args.includes(source.path))
      await writeFile(job.input.outputPath, 'muxed');
  });
  expect(await mediaHandlers.readStagedSubtitles(job.id)).toMatchObject({
    ok: true,
  });
  const current = (await jobsHandlers.list()).find(
    (entry) => entry.id === job.id
  )!;
  await jobsHandlers.run(current.runId);
  await vi.waitFor(async () =>
    expect((await jobsHandlers.list())[0]?.status).toBe('done')
  );
  expect(copies).toHaveLength(2);
  expect(copies[0]?.bytes).toEqual(Buffer.from('�@\r\n'));
  expect(copies[1]?.bytes).toEqual(bytes);
  for (const copy of copies) {
    expect(copy.path).not.toBe(file.path);
    expect(copy.path).toMatch(/\.ass$/);
    await expect(readFile(copy.path)).rejects.toMatchObject({ code: 'ENOENT' });
  }
  session.abort();
});

it('converts only the staged copy and freezes the choice at staging', async () => {
  const dir = await createTempDir('staged-encoding');
  const source = {
    path: join(dir, 'input.mkv'),
    name: 'input.mkv',
    streamCount: 1,
  };
  const file = { path: join(dir, 'track.ssa'), name: 'track.ssa' };
  const original = Buffer.from('[Events]\r\nDialogue: Caf\xe9\r\n', 'latin1');
  const session = new AbortController();
  setJobWorkspace(source.path, session.signal);
  await writeFile(file.path, original);
  settings.convert = true;
  const job = await jobsHandlers.create('add-stream', { source, file });
  settings.convert = false;
  expect(stagedSubtitleBytes(job.id)).toEqual(
    Buffer.from('[Events]\r\nDialogue: Café\r\n')
  );
  expect(await readFile(file.path)).toEqual(original);
  await jobsHandlers.discard(job.id);
  session.abort();
});

it('logs one encoding summary per file revision even for hundreds of damaged cues', async () => {
  const dir = await createTempDir('encoding-log');
  const source = {
    path: join(dir, 'movie.mkv'),
    name: 'movie.mkv',
    streamCount: 1,
  };
  const file = { path: join(dir, 'many.srt'), name: 'many.srt' };
  const session = new AbortController();
  setJobWorkspace(source.path, session.signal);
  const entries: { level: string; message: string }[] = [];
  const detach = log.addTransport({
    level: 'debug',
    write(entry) {
      if (entry.message.startsWith('Subtitle encoding for '))
        entries.push(entry);
    },
  });
  try {
    settings.convert = false;
    await writeFile(
      file.path,
      '1\n00:00:00,000 --> 00:00:01,000\nPrivate cue: Caf\xe9\n\n'.repeat(500),
      'latin1'
    );
    const job = await jobsHandlers.create('add-stream', { source, file });
    await jobsHandlers.create('add-stream', { source, file });
    spawn.mockResolvedValue(undefined);
    await mediaHandlers.readStagedSubtitles(job.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      level: 'warn',
      message: expect.stringContaining('many.srt'),
    });
    const after = {
      ...job,
      input: { ...job.input, subtitleEncoding: 'windows-1252' as const },
    };
    expect(
      await jobsHandlers.restorePending([{ id: job.id, before: job, after }])
    ).toBe(true);
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({
      level: 'info',
      message: expect.stringContaining('windows-1252'),
    });
    expect(entries.some((entry) => entry.message.includes('Private cue'))).toBe(
      false
    );
    await jobsHandlers.discard(job.id);
  } finally {
    detach();
    session.abort();
  }
});
