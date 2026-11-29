import { afterEach, expect, it, vi } from 'vitest';

import { ffmpegHandlers, startFfmpegUpdateChecks } from '@main/api/ffmpeg';
import type { AppSettings } from '@shared/api';

const mocks = vi.hoisted(() => ({
  settings: {
    ffmpegUpdateSchedule: 'never',
    ffmpegUpdateCheck: null,
  } as Pick<AppSettings, 'ffmpegUpdateSchedule' | 'ffmpegUpdateCheck'>,
  fetchCatalog: vi.fn(),
  emit: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('electron', () => ({ app: { getPath: () => '/take' } }));
vi.mock('@main/api/dialogs', () => ({ pickFile: vi.fn() }));
vi.mock('@main/api/events', () => ({ emitApiEvent: mocks.emit }));
vi.mock('@main/logs', () => ({ log: { info: mocks.info, warn: mocks.warn } }));
vi.mock('@main/settings', () => ({
  readSetting: (key: keyof typeof mocks.settings) => mocks.settings[key],
  writeSetting: (key: keyof typeof mocks.settings, value: unknown) =>
    Object.assign(mocks.settings, { [key]: value }),
}));
vi.mock('@main/binaries', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@main/binaries')>()),
  fetchFfmpegBuilds: mocks.fetchCatalog,
  createBinaryResolver: () => ({
    on: vi.fn(),
    resolve: async () => undefined,
    resolution: async () => ({
      managed: {
        ffmpeg: { version: '9.0' },
        ffprobe: { version: '9.0' },
      },
    }),
  }),
}));

afterEach(() => vi.useRealTimers());

it('shares manual and automatic checks, and retains the last successful result on failure', async () => {
  vi.useFakeTimers();
  const catalog = { builds: [{ id: 'new', version: '9.1' }], failures: [] };
  mocks.fetchCatalog.mockResolvedValue(catalog);
  startFfmpegUpdateChecks();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.fetchCatalog).not.toHaveBeenCalled();

  await ffmpegHandlers.listBuilds();
  const manual = { checkedAt: Date.now(), latestVersion: '9.1' };
  expect(await ffmpegHandlers.getUpdateCheck()).toEqual(manual);
  expect(mocks.emit).toHaveBeenCalledWith('ffmpeg.updateCheckChanged', manual);
  expect(mocks.info).toHaveBeenCalledWith(
    'FFmpeg update available: 9.0 → 9.1.'
  );

  mocks.settings.ffmpegUpdateSchedule = 'weekly';
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.fetchCatalog).toHaveBeenCalledTimes(1);

  vi.setSystemTime(manual.checkedAt + 7 * 24 * 60 * 60 * 1000);
  mocks.fetchCatalog.mockResolvedValueOnce({ builds: [], failures: ['BtbN'] });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.fetchCatalog).toHaveBeenCalledTimes(2);
  expect(await ffmpegHandlers.getUpdateCheck()).toEqual(manual);
  expect(mocks.warn).toHaveBeenCalledWith(
    'FFmpeg update check failed: no compatible builds could be retrieved.'
  );
  await vi.advanceTimersByTimeAsync(60_000);
  expect(mocks.fetchCatalog).toHaveBeenCalledTimes(2);

  await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
  expect(mocks.fetchCatalog).toHaveBeenCalledTimes(3);
  expect((await ffmpegHandlers.getUpdateCheck())?.checkedAt).toBeGreaterThan(
    manual.checkedAt
  );
});

it('logs when the installed version is current and qualifies partial results', async () => {
  const builds = [{ id: 'current', version: '9.0' }];
  mocks.fetchCatalog.mockResolvedValueOnce({ builds, failures: [] });
  await ffmpegHandlers.listBuilds();
  expect(mocks.info).toHaveBeenLastCalledWith(
    'FFmpeg 9.0 is up to date. Latest available version: 9.0.'
  );

  mocks.fetchCatalog.mockResolvedValueOnce({ builds, failures: ['BtbN'] });
  await ffmpegHandlers.listBuilds();
  expect(mocks.info).toHaveBeenLastCalledWith(
    'FFmpeg update check: no newer build found for 9.0. Some providers could not be checked.'
  );
});
