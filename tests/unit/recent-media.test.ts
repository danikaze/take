import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import { mediaHandlers } from '@main/api/media';
import { settingsHandlers } from '@main/api/settings';
import { flushSettings } from '@main/settings';

import { createTempDir } from './helpers/temp-dir';

const { getPath, resolveFfmpeg } = vi.hoisted(() => ({
  getPath: vi.fn(),
  resolveFfmpeg: vi.fn(),
}));

vi.mock('electron', () => ({ app: { getPath } }));
vi.mock('@main/api/ffmpeg', () => ({
  getBinaryResolver: () => ({ resolution: resolveFfmpeg }),
}));

vi.mock('electron-store', async (importOriginal) => {
  const { default: ElectronStore } =
    await importOriginal<typeof import('electron-store')>();
  // Electron normally supplies the user-data directory to its store.
  return {
    default: class extends ElectronStore {
      constructor(options: ConstructorParameters<typeof ElectronStore>[0]) {
        super({ ...options, cwd: getPath() as string });
      }
    },
  };
});

it('persists recent files and restores the open file independently of history', async () => {
  const active = {
    ffmpeg: { source: 'detected', version: '9.1' },
    ffprobe: { source: 'detected', version: '9.1' },
  };
  resolveFfmpeg.mockResolvedValue({ active, systemChangedOnStartup: false });
  const userData = await createTempDir('recent-media');
  getPath.mockReturnValue(userData);
  const first = join(userData, 'first.mp4');
  const second = join(userData, 'second.mp4');
  const missing = join(userData, 'missing.mp4');
  await Promise.all([writeFile(first, ''), writeFile(second, '')]);

  expect(await settingsHandlers.getAll()).toMatchObject({
    recentFileLimit: 10,
    startupMode: 'resume',
    resumeFilePath: '',
  });
  for (const path of [first, second, first]) {
    expect(await mediaHandlers.open(path)).toMatchObject({ ok: true });
  }
  expect(await mediaHandlers.open(missing)).toMatchObject({ ok: false });
  await mediaHandlers.close();
  await unlink(first);
  expect(await mediaHandlers.listRecent()).toEqual([
    { path: first, exists: false },
    { path: second, exists: true },
  ]);

  await settingsHandlers.set('recentFileLimit', 1);
  const settingsPath = join(userData, 'settings.json');
  // Finish the atomic replacement before opening the file on Windows.
  flushSettings();
  expect(JSON.parse(await readFile(settingsPath, 'utf8'))).toMatchObject({
    recentFileLimit: 1,
    recentFilePaths: [first],
  });
  expect(await mediaHandlers.listRecent()).toEqual([
    { path: first, exists: false },
  ]);

  await settingsHandlers.set('recentFileLimit', 0);
  await mediaHandlers.open(second);
  expect(await mediaHandlers.listRecent()).toEqual([]);
  flushSettings();
  expect(JSON.parse(await readFile(settingsPath, 'utf8'))).toMatchObject({
    recentFilePaths: [],
    resumeFilePath: second,
  });
  resolveFfmpeg.mockResolvedValueOnce({ active, systemChangedOnStartup: true });
  expect(await mediaHandlers.restoreOnStartup()).toBeUndefined();
  expect((await settingsHandlers.getAll()).resumeFilePath).toBe(second);

  resolveFfmpeg.mockResolvedValueOnce({
    active: { ...active, ffprobe: { source: 'none' } },
    systemChangedOnStartup: false,
  });
  expect(await mediaHandlers.restoreOnStartup()).toBeUndefined();
  expect((await settingsHandlers.getAll()).resumeFilePath).toBe(second);

  expect(await mediaHandlers.restoreOnStartup()).toMatchObject({
    path: second,
  });

  await mediaHandlers.close();
  expect(await mediaHandlers.restoreOnStartup()).toBeUndefined();
  expect((await settingsHandlers.getAll()).resumeFilePath).toBe('');

  await mediaHandlers.open(second);
  await settingsHandlers.set('startupMode', 'welcome');
  expect(await mediaHandlers.restoreOnStartup()).toBeUndefined();
  expect((await settingsHandlers.getAll()).resumeFilePath).toBe('');

  await settingsHandlers.set('startupMode', 'resume');
  await mediaHandlers.open(second);
  await unlink(second);
  expect(await mediaHandlers.restoreOnStartup()).toBeUndefined();
  expect((await settingsHandlers.getAll()).resumeFilePath).toBe('');
  flushSettings();
});
