import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import { app, BrowserWindow, net } from 'electron';
import type { Event } from 'electron';
import { autoUpdater } from 'electron-updater';

import { log } from '@main/logs';
import { readSetting, writeSetting } from '@main/settings';
import type { AppUpdateStatus, UpdatesApiNamespace } from '@shared/api';
import { TAKE_GITHUB_REPOSITORY } from '@shared/constants';
import { isUpdateDue } from '@shared/utils/update-schedule';

import { emitApiEvent } from './events';
import { hasActiveRuns } from './jobs';

let status: AppUpdateStatus = { state: 'idle' };
let installerStarted = false;
let canInstall = false;
let preferPortableZip = false;
let updateTimer: NodeJS.Timeout | undefined;
let lastAttempt: number | undefined;

/** Starts the schedule once, including when macOS later reopens its window. */
export function startAppUpdateChecks(): void {
  if (updateTimer) return;
  const check = (startup: boolean): void => {
    const now = Date.now();
    if (
      lastAttempt !== undefined &&
      lastAttempt <= now &&
      now - lastAttempt < 3_600_000
    )
      return;
    if (
      isUpdateDue(
        readSetting('takeUpdateSchedule'),
        readSetting('takeUpdateCheckedAt') ?? undefined,
        now,
        startup
      )
    ) {
      void updatesHandlers.check();
    }
  };
  check(true);
  updateTimer = setInterval(() => check(false), 60_000);
  updateTimer.unref();
}

const releaseVersion = /^(\d+)\.(\d+)\.(\d+)$/;

function isNewer(version: string, installed: string): boolean {
  const next = releaseVersion.exec(version);
  const current = /^(\d+)\.(\d+)\.(\d+)(-[\w.-]+)?(?:\+[\w.-]+)?$/.exec(
    installed
  );
  if (!next || !current) throw new Error('Invalid Take version');
  for (const part of [1, 2, 3]) {
    const difference = BigInt(next[part]!) - BigInt(current[part]!);
    if (difference !== 0n) return difference > 0n;
  }
  return Boolean(current[4]);
}

async function checkManualRelease(): Promise<AppUpdateStatus> {
  const response = await net.fetch(
    `https://api.github.com/repos/${TAKE_GITHUB_REPOSITORY}/releases/latest`,
    { signal: AbortSignal.timeout(10_000) }
  );
  if (!response.ok)
    throw new Error(`GitHub release lookup returned ${response.status}`);
  const release = (await response.json()) as {
    tag_name?: unknown;
    assets?: unknown;
  };
  const tag = release?.tag_name;
  if (typeof tag !== 'string' || !tag.startsWith('v'))
    throw new Error('Invalid Take release tag');
  const version = tag.slice(1);
  if (!isNewer(version, app.getVersion())) return { state: 'current' };

  const { platform, arch } = process;
  let filename: string | undefined;
  if (platform === 'darwin') {
    filename = `take-${version}-mac-${arch}.dmg`;
  } else if (
    preferPortableZip &&
    arch === 'x64' &&
    (platform === 'win32' || platform === 'linux')
  ) {
    filename = `take-${version}-${platform === 'win32' ? 'win' : 'linux'}-x64-portable.zip`;
  }
  const assets: unknown[] = Array.isArray(release.assets) ? release.assets : [];
  const hasAsset =
    filename &&
    assets.some(
      (asset) =>
        typeof asset === 'object' &&
        asset !== null &&
        'name' in asset &&
        asset.name === filename
    );
  const releases = `https://github.com/${TAKE_GITHUB_REPOSITORY}/releases`;
  return {
    state: 'manual',
    version,
    directDownload: Boolean(hasAsset),
    url: hasAsset
      ? `${releases}/download/${tag}/${filename}`
      : `${releases}/tag/${tag}`,
  };
}

function setStatus(next: AppUpdateStatus): void {
  status = next;
  emitApiEvent('updates.changed', next);
}

/** Configures the updater once for the distributions served by the release feed. */
export function configureAppUpdates(
  isPortable: boolean,
  onInstallFailure: () => void
): void {
  const executable = process.execPath;
  const isNsis =
    process.platform === 'win32' &&
    existsSync(
      join(dirname(executable), `Uninstall ${basename(executable, '.exe')}.exe`)
    );
  const supported =
    isNsis ||
    (process.platform === 'linux' && Boolean(process.env['APPIMAGE']));
  preferPortableZip =
    isPortable || !app.isPackaged || (process.platform === 'win32' && !isNsis);
  if (
    !app.isPackaged ||
    isPortable ||
    !supported ||
    !existsSync(join(process.resourcesPath, 'app-update.yml'))
  )
    return;

  canInstall = true;
  autoUpdater.logger = log;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.on('error', (error) => {
    log.warn('Take updater error:', error);
    if (status.state === 'restarting' && installerStarted) {
      installerStarted = false;
      onInstallFailure();
      setStatus({
        state: 'available',
        version: status.version,
        message: 'Could not install the update.',
      });
      for (const window of BrowserWindow.getAllWindows()) window.show();
    }
  });
  status = { state: 'idle' };
}

/** Clears install intent when the user dismisses the existing quit dialog. */
export function cancelUpdateRestart(): void {
  if (status.state === 'restarting') {
    setStatus({ state: 'ready', version: status.version });
  }
}

/** Rechecks the queue if restart was paused for the user's quit decision. */
export function canApproveUpdateRestart(): boolean {
  if (status.state !== 'restarting' || !hasActiveRuns()) return true;
  setStatus({ state: 'ready', version: status.version, waitingForJobs: true });
  return false;
}

/** Hands off to the installer after the normal quit confirmation and cleanup. */
export function installUpdateOnQuit(event: Event): void {
  if (
    status.state !== 'restarting' ||
    installerStarted ||
    event.defaultPrevented
  )
    return;
  event.preventDefault();
  // The updater issues its own app.quit() after handing off to the installer.
  installerStarted = true;
  autoUpdater.quitAndInstall();
}

export const updatesHandlers: UpdatesApiNamespace = {
  async getStatus() {
    return status;
  },
  async check() {
    if (
      status.state === 'checking' ||
      status.state === 'downloading' ||
      status.state === 'ready' ||
      status.state === 'restarting'
    )
      return;
    setStatus({ state: 'checking' });
    lastAttempt = Date.now();
    try {
      if (!canInstall) {
        const result = await checkManualRelease();
        writeSetting('takeUpdateCheckedAt', Date.now());
        setStatus(result);
        return;
      }
      const result = await autoUpdater.checkForUpdates();
      writeSetting('takeUpdateCheckedAt', Date.now());
      setStatus(
        result?.isUpdateAvailable
          ? { state: 'available', version: result.updateInfo.version }
          : { state: 'current' }
      );
    } catch (error) {
      log.warn('Could not check for Take updates:', error);
      setStatus({ state: 'error', message: 'Could not check for updates.' });
    }
  },
  async download() {
    if (status.state !== 'available') return;
    const { version } = status;
    setStatus({ state: 'downloading', version });
    try {
      await autoUpdater.downloadUpdate();
      setStatus({ state: 'ready', version });
    } catch {
      setStatus({
        state: 'available',
        version,
        message: 'Could not download the update.',
      });
    }
  },
  async restart() {
    if (status.state !== 'ready') return;
    if (hasActiveRuns()) {
      setStatus({
        state: 'ready',
        version: status.version,
        waitingForJobs: true,
      });
      return;
    }
    setStatus({ state: 'restarting', version: status.version });
    app.quit();
  },
};
