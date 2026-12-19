import { readFile, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import { jobsHandlers, setJobWorkspace } from '@main/api/jobs';
import { mediaHandlers } from '@main/api/media';

import { createTempDir } from './helpers/temp-dir';

const spawn = vi.hoisted(() => vi.fn());
vi.mock('@main/ffmpeg/private/spawn-binary', () => ({
  spawnBinary: spawn,
  STDERR_TAIL_LINES: 10,
}));
vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }));
vi.mock('@main/api/events', () => ({ emitApiEvent: vi.fn() }));
vi.mock('@main/settings', () => ({
  readSetting: () => 'source',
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

it('previews and muxes the original ASS bytes after removal and redo', async () => {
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
  for (const copy of copies) {
    expect(copy.path).not.toBe(file.path);
    expect(copy.path).toMatch(/\.ass$/);
    expect(copy.bytes).toEqual(bytes);
    await expect(readFile(copy.path)).rejects.toMatchObject({ code: 'ENOENT' });
  }
  session.abort();
});
