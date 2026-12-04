import { copyFile, mkdir, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

import { app, BrowserWindow, screen, shell } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';

import { LAYOUT_PANELS } from '@shared/api';
import type { AppApi } from '@shared/api';
import {
  PANEL_MIN_WIDTHS,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
  workspaceContentMinWidth,
  workspaceWindowMinHeight,
} from '@shared/constants';
import { isOneOf } from '@shared/utils/one-of';

import { emitApiEvent } from './events';
import { hasUnappliedJobs } from './jobs';
import { cancelUpdateRestart, canApproveUpdateRestart } from './updates';

let quitRequested = false;
let quitApproved = false;

/** Restores the quit prompt when an update install fails before Take exits. */
export function resetQuitApproval(): void {
  quitApproved = false;
}

/** Requests a renderer confirmation before quitting with unapplied edits. */
export function canQuit(): boolean {
  if (quitApproved || !hasUnappliedJobs()) return true;
  quitRequested = true;
  emitApiEvent('app.quitRequested', true);
  return false;
}

/**
 * Implementations of the `app` API namespace: app-level information and
 * diagnostics. Typing the object as `AppApi['app']` keeps it in sync with
 * the contract in `src/shared/api` — a missing or mistyped handler is a
 * compile error.
 */
export const appHandlers: Omit<
  AppApi['app'],
  'getInfo' | 'setWorkspacePanels'
> = {
  async isQuitRequested() {
    return quitRequested;
  },

  async resolveQuitRequest(discard) {
    if (typeof discard !== 'boolean') throw new Error('Invalid quit decision');
    if (!quitRequested) return;
    quitRequested = false;
    emitApiEvent('app.quitRequested', false);
    if (!discard) {
      cancelUpdateRestart();
      return;
    }
    if (!canApproveUpdateRestart()) return;
    quitApproved = true;
    app.quit();
  },

  async ping(message) {
    return { echoed: message, receivedAt: new Date().toISOString() };
  },

  async showPathFolder(path) {
    if (typeof path !== 'string' || !isAbsolute(path) || path.includes('\0')) {
      throw new Error('Expected an absolute filesystem path');
    }
    const info = await stat(path);
    const folder = info.isDirectory() ? path : dirname(path);
    const error = await shell.openPath(folder);
    if (error) throw new Error(error);
  },

  async openLicense(document) {
    if (document !== 'app' && document !== 'third-party') {
      throw new Error('Invalid license document');
    }
    const directory = app.isPackaged ? process.resourcesPath : app.getAppPath();
    const filename =
      document === 'third-party' ? 'THIRD-PARTY-NOTICES.txt' : 'LICENSE.txt';
    let path = join(directory, filename);
    if (!app.isPackaged && document === 'app') {
      // Windows needs a file extension to select the default text viewer.
      const docsDirectory = join(app.getPath('userData'), 'licenses');
      await mkdir(docsDirectory, { recursive: true });
      path = join(docsDirectory, filename);
      await copyFile(join(directory, 'LICENSE'), path);
    }
    const error = await shell.openPath(path);
    if (error) throw new Error(error);
  },
};

const COLUMN_WIDTHS = {
  preview: PANEL_MIN_WIDTHS.preview,
  streams: PANEL_MIN_WIDTHS.streams,
  subs: PANEL_MIN_WIDTHS.subtitles,
};

/** Grows a regular window to its native minimum without disturbing larger bounds. */
export function growWindowToMinimum(window: BrowserWindow): void {
  if (window.isMaximized() || window.isFullScreen() || window.isMinimized())
    return;
  const { width, height } = window.getBounds();
  const [minWidth = 0, minHeight = 0] = window.getMinimumSize();
  if (width < minWidth || height < minHeight) {
    window.setSize(Math.max(width, minWidth), Math.max(height, minHeight));
  }
}

/** Derives the minimum from known panel IDs for the calling renderer's window. */
export async function setWorkspacePanels(
  event: IpcMainInvokeEvent,
  panels: unknown
): Promise<void> {
  if (!Array.isArray(panels) || panels.length > LAYOUT_PANELS.length) {
    throw new Error('Invalid Workspace panels');
  }
  const visible: unknown[] = Array.from(panels);
  if (!visible.every(isOneOf(LAYOUT_PANELS))) {
    throw new Error('Invalid Workspace panels');
  }
  const widths = [...new Set(visible)]
    .filter((panel) => panel !== 'timeline')
    .map((panel) => COLUMN_WIDTHS[panel]);
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) return;

  const bounds = window.getBounds();
  const frameWidth = Math.max(
    0,
    bounds.width - window.getContentBounds().width
  );
  const workArea = screen.getDisplayMatching(bounds).workArea;
  const minWidth = Math.max(
    WINDOW_MIN_WIDTH,
    Math.min(workArea.width, workspaceContentMinWidth(widths) + frameWidth)
  );
  const minHeight = Math.max(
    WINDOW_MIN_HEIGHT,
    Math.min(
      workArea.height,
      workspaceWindowMinHeight(visible.includes('timeline'))
    )
  );
  window.setMinimumSize(minWidth, minHeight);
  growWindowToMinimum(window);
}
