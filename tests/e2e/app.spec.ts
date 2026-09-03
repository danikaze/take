import { _electron as electron, expect, test } from '@playwright/test';

import type { AppApi } from '@shared/api';

/**
 * Launches the built app (run `npm run build` first) and verifies:
 * - the window boots and renders the app shell (top bar, nav rail, screen)
 * - the nav rail switches screens (navigation atom round-trip)
 * - the Jobs screen lists the job cards and Retry drives the failed mock job
 *   through the runner lifecycle (failed → running → done)
 * - "Clear finished" sweeps only done jobs (failed ones stay) and Dismiss
 *   removes single finished cards, down to the guidance empty state
 * - the theme setting toggles the `dark` class on the document root
 * - the typed IPC bridge works end to end (ping through window.appApi)
 */
test('boots, renders the shell, navigates and completes an IPC round-trip', async () => {
  // Launch with the package root so Electron reads package.json (main entry + app version).
  const app = await electron.launch({ args: ['.'] });
  const window = await app.firstWindow();

  // Shell boots with the Workspace screen active. The title arrives async
  // from appApi.app.getInfo() — its source of truth is electron-builder.yml's
  // productName (this literal is the one unavoidable duplicate; see AGENTS.md
  // "App identity & build info").
  await expect(window.getByText('Media Tool App')).toBeVisible();
  await expect(
    window.getByRole('heading', { name: 'Workspace' })
  ).toBeVisible();

  // Nav rail: switch to Jobs, then Settings. Scoped to the rail by its
  // accessible name — other shell buttons may mention the screen names too
  // (e.g. the status bar's "no background jobs"), and the Settings screen
  // has a second navigation landmark (its section index).
  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  await expect(window.getByRole('heading', { name: 'Jobs' })).toBeVisible();

  // The Jobs screen renders the mock queue as job cards. "Clear finished"
  // sweeps only the successfully finished (done) extract job — the failed
  // one stays (it still needs Retry or an explicit Dismiss) and the button
  // disappears with the last done card. Status is asserted with exact text:
  // the card's ffmpeg log also contains the words "done"/"failed" as
  // substrings.
  const extractCard = window.locator('li', {
    hasText: 'Extract stream #4 → sample.eng.srt',
  });
  const failedCard = window.locator('li', {
    hasText: 'Remove stream #2 → sample.edited.mkv',
  });
  await expect(extractCard).toBeVisible();
  await expect(failedCard.getByText('failed', { exact: true })).toBeVisible();
  await window.getByRole('button', { name: 'Clear finished' }).click();
  await expect(extractCard).toHaveCount(0);
  await expect(failedCard).toBeVisible();
  await expect(
    window.getByRole('button', { name: 'Clear finished' })
  ).toHaveCount(0);

  // Retry drives the failed job through the fake runner's full lifecycle
  // (failed → running → done) — the same state path the real jobs API will
  // write over IPC in step 5 — and Dismiss then removes the card, leaving
  // the guidance empty state.
  await failedCard.getByRole('button', { name: 'Retry' }).click();
  await expect(failedCard.getByText('running', { exact: true })).toBeVisible();
  await expect(failedCard.getByText('done', { exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await failedCard.getByRole('button', { name: 'Dismiss' }).click();
  await expect(window.getByText('Nothing here yet')).toBeVisible();

  await navRail.getByRole('button', { name: 'Settings' }).click();
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();

  // The theme setting is live: Dark toggles the `dark` class on the document
  // root (swapping the design tokens), Light removes it again, and System
  // follows the OS preference — emulated here so the test is deterministic
  // on any host theme.
  await window.getByRole('radio', { name: 'Dark' }).click();
  await expect(window.locator('html')).toHaveClass(/dark/);
  await window.getByRole('radio', { name: 'Light' }).click();
  await expect(window.locator('html')).not.toHaveClass(/dark/);
  await window.emulateMedia({ colorScheme: 'dark' });
  await window.getByRole('radio', { name: 'System' }).click();
  await expect(window.locator('html')).toHaveClass(/dark/);
  await window.emulateMedia({ colorScheme: 'light' });
  await expect(window.locator('html')).not.toHaveClass(/dark/);
  await window.emulateMedia({ colorScheme: null });
  await window.getByRole('radio', { name: 'Light' }).click();
  // About renders real data from appApi.app.getInfo(): the product name as
  // the heading and the package.json version.
  await navRail.getByRole('button', { name: 'About' }).click();
  await expect(
    window.getByRole('heading', { name: 'Media Tool App' })
  ).toBeVisible();
  await expect(window.getByText(/^v\d+\.\d+\.\d+/)).toBeVisible();

  // app.ping(): round-trip through ipcMain.handle. The shell/About only call
  // app.getInfo, so drive ping through the preload bridge directly.
  const pong = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.app.ping('e2e says hi');
  });
  expect(pong.echoed).toBe('e2e says hi');

  await app.close();
});
