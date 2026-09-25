import { join } from 'node:path';

import { app, shell, BrowserWindow } from 'electron';

import { WINDOW_MIN_HEIGHT, WINDOW_MIN_WIDTH } from '@shared/constants';

import icon from '../../resources/icon.png?asset';
import { registerAppApi, registerMediaScheme } from './api';

/** Dev-only IPC inspector (adds a "Devtron" tab to DevTools). Never loaded in packaged builds. */
async function installDevtron(): Promise<void> {
  const { devtron } = await import('@electron/devtron');
  await devtron.install();
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1024,
    height: 720,
    // Derived from the panels' content-driven minimums (see constants.ts):
    // below this, even the narrowest workspace layout would clip buttons.
    // The height keeps a 3/4 proportion of that minimum.
    minWidth: WINDOW_MIN_WIDTH,
    minHeight: WINDOW_MIN_HEIGHT,
    show: false,
    autoHideMenuBar: true,
    // Linux takes the window/taskbar icon from the window itself; macOS and
    // Windows take it from the app bundle (electron-builder.yml `icon`).
    ...(process.platform === 'linux' ? { icon } : {}),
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

  mainWindow.on('ready-to-show', () => {
    mainWindow.show();
  });

  // Open external links in the system browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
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
  });

  // Dev: load the Vite dev server (HMR). Prod: load the built renderer.
  const rendererUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && rendererUrl) {
    void mainWindow.loadURL(rendererUrl);
    mainWindow.webContents.openDevTools();
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

// Privileged schemes must be declared before the app is ready: the
// `take-media://` scheme the Preview streams the open file through (see
// `api/media.ts`; the handler itself registers with the API once ready).
registerMediaScheme();

void app.whenReady().then(async () => {
  // Must install before any window/session is created, or early IPC events are missed.
  if (!app.isPackaged) {
    await installDevtron().catch((error: unknown) => {
      console.error('Failed to install Devtron:', error);
    });
  }

  // Packaged builds carry the icon in the bundle; `npm run dev` runs the bare
  // Electron binary, whose dock icon is Electron's own — swap in ours.
  if (!app.isPackaged && process.platform === 'darwin') {
    app.dock?.setIcon(icon);
  }

  registerAppApi();
  createWindow();

  app.on('activate', () => {
    // macOS: re-create a window when the dock icon is clicked and none exist.
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
