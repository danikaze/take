import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  activeRuns: vi.fn<() => boolean>(),
  quit: vi.fn(),
  fetch: vi.fn(),
  readSetting: vi.fn(),
  writeSetting: vi.fn(),
  updater: {
    on: vi.fn<(event: string, listener: (error: Error) => void) => void>(),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
  },
}));

vi.mock('node:fs', () => ({ existsSync: () => true }));
vi.mock('electron', () => ({
  app: { isPackaged: true, quit: mocks.quit, getVersion: () => '0.1.0' },
  BrowserWindow: { getAllWindows: () => [] },
  net: { fetch: mocks.fetch },
}));
vi.mock('electron-updater', () => ({ autoUpdater: mocks.updater }));
vi.mock('@main/api/jobs', () => ({ hasActiveRuns: mocks.activeRuns }));
vi.mock('@main/api/events', () => ({ emitApiEvent: vi.fn() }));
vi.mock('@main/settings', () => ({
  readSetting: mocks.readSetting,
  writeSetting: mocks.writeSetting,
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.activeRuns.mockReturnValue(false);
  mocks.updater.checkForUpdates.mockResolvedValue({
    isUpdateAvailable: true,
    updateInfo: { version: '0.2.0' },
  });
  mocks.updater.downloadUpdate.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('allows a manual check when automatic Take updates are disabled', async () => {
  vi.useFakeTimers();
  mocks.readSetting.mockReturnValue('never');
  const { startAppUpdateChecks, updatesHandlers } = await supportedUpdates();
  startAppUpdateChecks();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await updatesHandlers.getStatus()).toEqual({ state: 'idle' });
  expect(mocks.updater.checkForUpdates).not.toHaveBeenCalled();

  await updatesHandlers.check();
  expect(mocks.updater.checkForUpdates).toHaveBeenCalledOnce();
  expect(mocks.writeSetting).toHaveBeenCalledWith(
    'takeUpdateCheckedAt',
    Date.now()
  );
});

it.each([
  {
    names: ['take-0.10.0-win-x64-portable.zip'],
    path: 'download/v0.10.0/take-0.10.0-win-x64-portable.zip',
  },
  { names: ['take-0.10.0-setup.exe'], path: 'tag/v0.10.0' },
])(
  'checks portable builds and opens only a matching asset or release page',
  async ({ names, path }) => {
    vi.stubGlobal('process', { ...process, platform: 'win32', arch: 'x64' });
    mocks.fetch.mockResolvedValue(
      Response.json({
        tag_name: 'v0.10.0',
        assets: names.map((name) => ({ name })),
      })
    );
    const { configureAppUpdates, updatesHandlers } =
      await import('@main/api/updates');
    configureAppUpdates(true, vi.fn());
    await updatesHandlers.check();
    expect(await updatesHandlers.getStatus()).toMatchObject({
      state: 'manual',
      version: '0.10.0',
      url: `https://github.com/danikaze/take/releases/${path}`,
    });
    await updatesHandlers.download();
    expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled();
  }
);

async function supportedUpdates(onInstallFailure = vi.fn()) {
  vi.stubGlobal('process', {
    ...process,
    platform: 'win32',
    resourcesPath: '/test',
  });
  try {
    const updates = await import('@main/api/updates');
    updates.configureAppUpdates(false, onInstallFailure);
    return updates;
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('app update restart', () => {
  it('restores the normal quit guards if the installer fails to launch', async () => {
    const resume = vi.fn();
    const { updatesHandlers, installUpdateOnQuit } =
      await supportedUpdates(resume);
    await updatesHandlers.check();
    await updatesHandlers.download();
    await updatesHandlers.restart();
    installUpdateOnQuit({ defaultPrevented: false, preventDefault: vi.fn() });
    const [, onError] = mocks.updater.on.mock.calls[0]!;
    onError(new Error('Installer unavailable'));

    expect(resume).toHaveBeenCalledOnce();
    expect(await updatesHandlers.getStatus()).toMatchObject({
      state: 'available',
      version: '0.2.0',
      message: 'Could not install the update.',
    });
  });

  it('waits for quit cleanup and hands off to the installer once', async () => {
    const { updatesHandlers, installUpdateOnQuit } = await supportedUpdates();
    await updatesHandlers.check();
    await updatesHandlers.download();
    await updatesHandlers.restart();
    expect(mocks.quit).toHaveBeenCalledOnce();

    const event = {
      defaultPrevented: true,
      preventDefault: vi.fn(),
    };
    installUpdateOnQuit(event);
    expect(mocks.updater.quitAndInstall).not.toHaveBeenCalled();

    event.defaultPrevented = false;
    installUpdateOnQuit(event);
    installUpdateOnQuit(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(mocks.updater.quitAndInstall).toHaveBeenCalledOnce();
  });

  it('blocks restart with active runs and retains a download after cancelling quit', async () => {
    const {
      updatesHandlers,
      cancelUpdateRestart,
      canApproveUpdateRestart,
      installUpdateOnQuit,
    } = await supportedUpdates();
    await updatesHandlers.check();
    await updatesHandlers.download();
    mocks.activeRuns.mockReturnValue(true);
    await updatesHandlers.restart();
    expect(mocks.quit).not.toHaveBeenCalled();

    mocks.activeRuns.mockReturnValue(false);
    await updatesHandlers.restart();
    mocks.activeRuns.mockReturnValue(true);
    expect(canApproveUpdateRestart()).toBe(false);
    expect(await updatesHandlers.getStatus()).toMatchObject({
      state: 'ready',
      waitingForJobs: true,
    });

    mocks.activeRuns.mockReturnValue(false);
    await updatesHandlers.restart();
    cancelUpdateRestart();
    installUpdateOnQuit({ defaultPrevented: false, preventDefault: vi.fn() });
    expect(await updatesHandlers.getStatus()).toEqual({
      state: 'ready',
      version: '0.2.0',
    });
    expect(mocks.updater.quitAndInstall).not.toHaveBeenCalled();
  });
});
