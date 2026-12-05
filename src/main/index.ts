import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { app, nativeImage, shell, BrowserWindow, Menu } from 'electron';
import type { BrowserWindowConstructorOptions } from 'electron';

import { log } from '@main/logs';
import { flushSettings } from '@main/settings';
import { WINDOW_MIN_HEIGHT, WINDOW_MIN_WIDTH } from '@shared/constants';

import icon from '../../resources/icon.png?asset';
import {
  canQuit,
  growWindowToMinimum,
  registerAppApi,
  registerLogging,
  registerMediaScheme,
  startFfmpegUpdateChecks,
} from './api';
import { openSubtitlesAvailable } from './api/subtitle-connections';
import { startAppUpdateChecks } from './api/updates';
import { restoreWindowBounds, trackWindowBounds } from './window-bounds';

/** Redirect Electron and Take storage before Chromium initializes its profile. */
function configurePortableStorage(): boolean {
  if (!app.isPackaged || process.platform === 'darwin') return false;

  const appDir = dirname(process.execPath);
  const marker = statSync(join(appDir, '.portable'), { throwIfNoEntry: false });
  if (!marker?.isFile()) return false;

  const root = join(appDir, 'data');
  const paths = {
    userData: join(root, 'user'),
    sessionData: join(root, 'chromium'),
    crashDumps: join(root, 'crash-dumps'),
    temp: join(root, 'temp'),
  } as const;

  for (const [name, dir] of Object.entries(paths)) {
    mkdirSync(dir, { recursive: true });
    app.setPath(name, dir);
  }
  const logs = join(paths.userData, 'logs');
  mkdirSync(logs, { recursive: true });
  app.setAppLogsPath(logs);

  // Node's tmpdir() and spawned tools use environment variables for temp files.
  process.env['TEMP'] = paths.temp;
  process.env['TMP'] = paths.temp;
  process.env['TMPDIR'] = paths.temp;
  return true;
}

/** Dev-only IPC inspector (adds a "Devtron" tab to DevTools). Never loaded in packaged builds. */
async function installDevtron(): Promise<void> {
  const { devtron } = await import('@electron/devtron');
  await devtron.install();
}

/**
 * The window's own icon, for where the OS reads it from the window rather
 * than the app bundle (electron-builder.yml `icon`): Linux always, and
 * Windows in dev — `npm run dev` runs the bare Electron binary, whose
 * embedded icon is Electron's own (macOS dev swaps the dock icon instead, see
 * `app.dock.setIcon` below). Windows only builds a window icon from images up
 * to 256² and silently keeps the executable's for anything larger, so the
 * 1024² PNG is scaled down for it.
 */
function windowIconOption(): Pick<BrowserWindowConstructorOptions, 'icon'> {
  if (process.platform === 'linux') return { icon };
  if (process.platform === 'win32' && !app.isPackaged) {
    const image = nativeImage.createFromPath(icon);
    return { icon: image.resize({ width: 256, height: 256, quality: 'best' }) };
  }
  return {};
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1024,
    height: 720,
    ...restoreWindowBounds(),
    // The Workspace can raise the minimum once its visible panels are known.
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    show: false,
    ...windowIconOption(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // Secure defaults — do not weaken these. See AGENTS.md.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Chromium implements audio-track switching for plain `src` playback
      // in its demuxer, but the `HTMLMediaElement.audioTracks` API that
      // drives it is an EXPERIMENTAL Blink feature, off by default. It is
      // the only way the Preview can play a non-default audio track without
      // transcoding (see `WorkspacePreview`). Nothing else is enabled.
      enableBlinkFeatures: 'AudioVideoTracks',
    },
  });

  // Preserve the macOS Quit shortcut after removing Electron's default menu.
  if (process.platform === 'darwin') {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (
        input.type === 'keyDown' &&
        input.meta &&
        !input.control &&
        !input.alt &&
        !input.shift &&
        input.key.toLowerCase() === 'q'
      ) {
        event.preventDefault();
        if (!input.isAutoRepeat) app.quit();
      }
    });
  }

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
    startFfmpegUpdateChecks();
    startAppUpdateChecks();
  });
  const saveWindowBounds = trackWindowBounds(mainWindow);
  mainWindow.on('close', (event) => {
    // On macOS closing the window leaves the app and its jobs running.
    if (process.platform !== 'darwin' && !canQuit()) {
      event.preventDefault();
      return;
    }
    saveWindowBounds();
    flushSettings();
  });
  const fitRestoredWindow = () => growWindowToMinimum(mainWindow);
  mainWindow.on('restore', fitRestoredWindow);
  mainWindow.on('unmaximize', fitRestoredWindow);
  mainWindow.on('leave-full-screen', fitRestoredWindow);

  // Open external links in the system browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    log.debug(`Opening ${url} in the system browser`);
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // The app never navigates away from its own page: a file dropped where the
  // renderer doesn't handle it would otherwise load AS the page (Chromium's
  // default). The renderer swallows stray drops itself (see `app.tsx`); this
  // is the backstop. Same-URL navigations (a dev-server full reload) pass.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === mainWindow.webContents.getURL()) return;
    event.preventDefault();
    log.debug(`Blocked the window from navigating to ${url}`);
  });

  // The window's page is gone (a renderer crash, an OOM kill) or stopped
  // responding: nothing in the page can report that itself.
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    log.error(
      `The window's renderer process is gone (${details.reason}, exit code ${details.exitCode})`
    );
  });
  mainWindow.on('unresponsive', () => {
    log.warn('The window stopped responding');
  });
  mainWindow.on('responsive', () => {
    log.info('The window is responding again');
  });

  // The page never got to run: a missing build, a dev server that isn't
  // up, a broken preload (no `window.appApi` — every IPC call would fail).
  // An aborted load (-3) is a navigation superseding another, not a failure.
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      log.error(
        `The window failed to load ${validatedURL} (${errorCode} ${errorDescription})`
      );
    }
  );
  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    log.error(`The preload script ${preloadPath} failed:`, error);
  });

  // Dev: load the Vite dev server (HMR). Prod: load the built renderer.
  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && rendererUrl) {
    log.debug(`Opening the window on the dev server ${rendererUrl}`);
    void mainWindow.loadURL(rendererUrl);
    mainWindow.webContents.openDevTools();
  } else {
    log.debug('Opening the window on the built renderer');
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

const isPortable = configurePortableStorage();

// Privileged schemes must be declared before the app is ready: the
// `take-media://` scheme the Preview streams the open file through (see
// `api/media.ts`; the handler itself registers with the API once ready).
registerMediaScheme();

void app.whenReady().then(async () => {
  // First: everything after this is captured by the log's transports.
  registerLogging();
  if (isPortable) log.info('Portable mode enabled');

  // Must install before any window/session is created, or early IPC events are missed.
  // Devtron records invoke arguments, including passwords sent during connection setup.
  if (!app.isPackaged && !openSubtitlesAvailable) {
    await installDevtron().catch((error: unknown) => {
      log.warn('Failed to install Devtron:', error);
    });
  }

  // Packaged builds carry the icon in the bundle; `npm run dev` runs the bare
  // Electron binary, whose dock icon is Electron's own — swap in ours.
  if (!app.isPackaged && process.platform === 'darwin') {
    app.dock?.setIcon(icon);
  }

  Menu.setApplicationMenu(null);

  registerAppApi(isPortable, () => {
    if (canQuit()) return true;
    const window = BrowserWindow.getAllWindows()[0];
    if (window) window.show();
    else createWindow();
    return false;
  });
  createWindow();

  app.on('activate', () => {
    // macOS: re-create a window when the dock icon is clicked and none exist.
    if (BrowserWindow.getAllWindows().length > 0) return;
    log.debug('Re-creating the window (the app was activated without one)');
    createWindow();
  });
});

// A Chromium helper process (GPU, network, audio, …) died. Chromium restarts
// it and the app carries on, but repeated crashes explain a sluggish or
// blank window.
app.on('child-process-gone', (_event, details) => {
  if (details.reason === 'clean-exit') return;
  log.warn(
    `A ${details.type} process is gone (${details.reason}, exit code ${details.exitCode})`
  );
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', flushSettings);
