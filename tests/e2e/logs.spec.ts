import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { AppApi, AppSettings } from '@shared/api';
import type { LogLevel } from '@shared/logs';

import { createUserDataDir, launchArgs } from './launch';

/**
 * Logs an entry from the renderer through the bridge — what the renderer's
 * `log` does (`logs.write`), so main records it like its own.
 *
 * @param window - The app window.
 * @param level - The entry's level.
 * @param message - The entry's message.
 */
async function writeLog(
  window: Page,
  level: LogLevel,
  message: string
): Promise<void> {
  await window.evaluate(
    ([entryLevel, entryMessage]) => {
      const { appApi } = globalThis as unknown as { appApi: AppApi };
      return appApi.logs.write(entryLevel, entryMessage);
    },
    [level, message] as const
  );
}

/**
 * Everything the launch's log files hold, concatenated (the folder holds
 * one file per launch; a fresh user-data dir has at most this one).
 *
 * @param userDataDir - The launch's user-data directory.
 * @returns The files' text, or `''` while none exists.
 */
async function readLogFiles(userDataDir: string): Promise<string> {
  const directory = join(userDataDir, 'logs');
  const names = await readdir(directory).catch(() => []);
  const texts = await Promise.all(
    names.map((name) => readFile(join(directory, name), 'utf8'))
  );
  return texts.join('');
}

/**
 * The application log (roadmap 7):
 * - the nav rail lists Logs right above About, and the screen shows what
 *   main logged before the window existed (the startup entry, hydrated
 *   from `logs.list`) plus renderer entries as they happen (`logs.added`)
 * - the text filter and the per-level checkboxes narrow the list, with the
 *   "no match" empty state when nothing is left
 * - the "Log file" setting (Settings → Advanced) persists and the file
 *   transport follows it live: at `debug`, a renderer entry lands in
 *   `<userData>/logs/<launch>.txt`; the default `warn` keeps info out
 */
test('shows the application log, filters it, and writes the log file at the configured level', async () => {
  const userDataDir = await createUserDataDir();
  const app = await electron.launch({ args: launchArgs(userDataDir) });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });

  // The rail, in order: Logs sits in the bottom info slot, right above About
  // (auto-waits for the first render, which awaits the settings).
  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await expect(navRail.getByRole('button')).toHaveText([
    'Workspace',
    'Jobs',
    'Settings',
    'Logs',
    'About',
  ]);
  await navRail.getByRole('button', { name: 'Logs' }).click();
  await expect(window.getByRole('heading', { name: 'Logs' })).toBeVisible();

  const list = window.getByRole('list', { name: 'Log entries' });
  // Logged by main at startup, before the window subscribed.
  await expect(list.getByText(/Starting version \d+\.\d+\.\d+/)).toBeVisible();

  // Renderer entries arrive live, through main.
  await writeLog(window, 'error', 'e2e marker: something failed');
  await writeLog(window, 'info', 'e2e marker: something happened');
  await expect(list.getByText('e2e marker: something failed')).toBeVisible();
  await expect(list.getByText('e2e marker: something happened')).toBeVisible();

  // The text filter keeps only matching messages (case-insensitive).
  await window.getByPlaceholder('Filter log entries…').fill('E2E MARKER');
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(
    window.getByRole('checkbox', { name: /^Errors 1$/ })
  ).toBeVisible();

  // A level checkbox hides that level.
  await window.getByRole('checkbox', { name: /^Errors/ }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByText('e2e marker: something happened')).toBeVisible();
  await window.getByRole('checkbox', { name: /^Info/ }).click();
  await expect(window.getByText('No log entries match')).toBeVisible();
  await window.getByRole('checkbox', { name: /^Errors/ }).click();
  await window.getByRole('checkbox', { name: /^Info/ }).click();
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await window.getByPlaceholder('Filter log entries…').fill('');

  // The default file level is `warn`: the error is in the file, the info
  // isn't.
  await expect
    .poll(() => readLogFiles(userDataDir))
    .toContain('[error] [renderer] e2e marker: something failed');
  expect(await readLogFiles(userDataDir)).not.toContain(
    'e2e marker: something happened'
  );

  // Settings → Advanced → Log file: everything, followed at once.
  await navRail.getByRole('button', { name: 'Settings' }).click();
  await window
    .getByRole('button', { name: 'Warnings and errors', exact: true })
    .click();
  await window
    .getByRole('option', { name: 'Everything (debug)', exact: true })
    .click();
  await writeLog(window, 'debug', 'e2e marker: a detail');
  await expect
    .poll(() => readLogFiles(userDataDir))
    .toContain('[debug] [renderer] e2e marker: a detail');
  await expect
    .poll(() => readLogFiles(userDataDir))
    .toContain('[debug] [main] Updated settings.json on disk');

  await app.close();

  const settings = JSON.parse(
    await readFile(join(userDataDir, 'settings.json'), 'utf8')
  ) as AppSettings;
  expect(settings.fileLogLevel).toBe('debug');
});
