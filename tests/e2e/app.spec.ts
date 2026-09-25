import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { AppApi, AppConstants, AppSettings } from '@shared/api';
import {
  LAYOUT_PRESET_LABELS,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
} from '@shared/constants';

import { stubOpenDialog } from './dialogs';
import {
  assetPath,
  createFileDataTransfer,
  dropAsset,
  dropBytes,
} from './drop';
import { createUserDataDir, launchArgs } from './launch';

/** The Workspace's empty-state prompt (its click opens the OS picker). */
const DROP_ZONE_TEXT = 'Drop a video here to start working';

/** The dev-only demo entry under the drop zone (see `WorkspaceDemoEntry`). */
const DEMO_BUTTON_LABEL = 'Load demo file';

/**
 * Launches the built app (run `npm run build` first) and verifies:
 * - the window boots and renders the app shell (top bar, nav rail, screen)
 * - the nav rail switches screens (navigation atom round-trip)
 * - the Workspace loads the demo file from its dev-only entry, auto-switches the
 *   layout when a subtitle stream is selected, swaps panels per preset,
 *   stages an add-stream job, and cleans it up on close
 * - the Jobs screen lists the job cards (seeded by MAIN for non-packaged runs
 *   — the list is main-owned and mirrored over IPC) and Retry/Cancel/Discard
 *   drive the failed mock job through the transitions main's job manager has
 *   today (failed → running → pending → removed); nothing completes until
 *   the ffmpeg library lands
 * - "Clear finished" sweeps only done jobs (failed ones stay) and Dismiss
 *   removes single finished cards, down to the guidance empty state
 * - the theme setting toggles the `dark` class on the document root
 * - the typed IPC bridge works end to end (ping through window.appApi)
 */
test('boots, renders the shell, navigates and completes an IPC round-trip', async () => {
  // An isolated user-data dir: settings persist on disk (see ./launch).
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  const window = await app.firstWindow();
  // Deterministic layout: panel-swap assertions depend on the panels having
  // room (crowded panel headers truncate their subtitles to zero width).
  await window.setViewportSize({ width: 1280, height: 800 });

  // The window can't be resized below the content-driven minimum (nav rail +
  // the video+streams preset at its panel minimums — see constants.ts) and
  // its 3/4-proportioned minimum height.
  const minimumSize = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.getMinimumSize()
  );
  expect(minimumSize).toEqual([WINDOW_MIN_WIDTH, WINDOW_MIN_HEIGHT]);

  // Shell boots with the Workspace screen active. The title arrives async
  // from appApi.app.getInfo() — its source of truth is electron-builder.yml's
  // productName (this literal is the one unavoidable duplicate; see AGENTS.md
  // "App identity & build info").
  await expect(window.getByText('Take', { exact: true })).toBeVisible();
  await expect(window.getByText(DROP_ZONE_TEXT)).toBeVisible();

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

  // Retry, Cancel and Discard each round-trip through main's job manager
  // over IPC — every status below arrives back as a `jobs.changed` push
  // event: the failed job goes `running` on Retry and STAYS there (no
  // process runs behind it yet — AGENTS.md roadmap 5.1 B), returns to
  // `pending` on Cancel, and Discard removes the card, leaving the guidance
  // empty state.
  await failedCard.getByRole('button', { name: 'Retry' }).click();
  await expect(failedCard.getByText('running', { exact: true })).toBeVisible();
  await failedCard.getByRole('button', { name: 'Cancel' }).click();
  await expect(failedCard.getByText('pending', { exact: true })).toBeVisible();
  await failedCard.getByRole('button', { name: 'Discard' }).click();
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
    window.getByRole('heading', { name: 'Take', exact: true })
  ).toBeVisible();
  await expect(window.getByText(/^v\d+\.\d+\.\d+/)).toBeVisible();

  // Workspace: the dev-only demo entry loads the demo file into the default
  // video + streams layout. Selecting a subtitle stream (row #3) targets the
  // editor at it and auto-switches to the layout that shows it; the preset
  // buttons swap panels back.
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect(window.getByRole('heading', { name: 'Preview' })).toBeVisible();
  await expect(window.getByRole('heading', { name: 'Streams' })).toBeVisible();
  await expect(window.getByRole('heading', { name: 'Subtitles' })).toHaveCount(
    0
  );
  await window.getByText('#3', { exact: true }).click();
  await expect(
    window.getByRole('heading', { name: 'Subtitles' })
  ).toBeVisible();
  await expect(window.getByRole('heading', { name: 'Timeline' })).toBeVisible();
  // The editor holds the jpn stream's cues (first() — the timeline block
  // renders the same cue text as the table row).
  await expect(window.getByText('ここはどこだ？').first()).toBeVisible();

  // Cue details: clicking a row fills the editor strip, and ↑ on the Start
  // timecode steps the unit under the caret (seconds at position 6) while
  // the caret stays EXACTLY put — the padded format is fixed-width, so a
  // step must not kick it to the end of the field or unit.
  // The node tsconfig has no DOM lib, so type the input structurally.
  type CaretInput = {
    setSelectionRange(start: number, end: number): void;
    selectionStart: number | null;
  };
  await window.getByRole('cell', { name: 'ここはどこだ？' }).click();
  const startInput = window.getByLabel('Start');
  await expect(startInput).toHaveValue('00:00:12.400');
  await startInput.focus();
  await startInput.evaluate((element) =>
    (element as unknown as CaretInput).setSelectionRange(6, 6)
  );
  await window.keyboard.press('ArrowUp');
  await expect(startInput).toHaveValue('00:00:13.400');
  expect(
    await startInput.evaluate(
      (element) => (element as unknown as CaretInput).selectionStart
    )
  ).toBe(6);

  await window.getByRole('button', { name: 'Video + Streams' }).click();
  await expect(window.getByRole('heading', { name: 'Subtitles' })).toHaveCount(
    0
  );

  // Buttons carry no native `title` — hints are `ui/tooltip` bubbles. The
  // disabled "Actions ▾" button must still pop its bubble on hover (the
  // tooltip listens on a wrapping span, not the inert button itself).
  await window.getByRole('button', { name: 'Actions' }).hover();
  await expect(window.getByRole('tooltip')).toBeVisible();

  // Staging: "+ Add" enqueues a pending add-stream job that doubles as the
  // panel's staged row — an unsaved change, so closing the file asks first;
  // confirming discards it again (no orphan jobs) and returns to the drop
  // zone. (The confirmation flow itself has its own test below.)
  await window.getByRole('button', { name: 'Add' }).click();
  await expect(window.getByText('staged', { exact: true })).toBeVisible();
  await expect(window.getByText('1 job pending')).toBeVisible();
  await window.getByRole('button', { name: 'Close file' }).click();
  await window.getByRole('button', { name: 'Discard and close' }).click();
  await expect(window.getByText(DROP_ZONE_TEXT)).toBeVisible();
  await expect(window.getByText('no background jobs')).toBeVisible();

  // app.ping(): round-trip through ipcMain.handle. The shell/About only call
  // app.getInfo, so drive ping through the preload bridge directly.
  const pong = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.app.ping('e2e says hi');
  });
  expect(pong.echoed).toBe('e2e says hi');

  // window.appConstants: the preload's static globals (no IPC involved). In
  // the real app the platform must be the actual one — never the macOS
  // fallback the renderer-side provider uses where no preload runs — and the
  // identity must be the baked build-time values (name asserted through the
  // About screen above).
  const constants = await window.evaluate(() => {
    const { appConstants } = globalThis as unknown as {
      appConstants?: AppConstants;
    };
    return appConstants;
  });
  expect(constants?.platform).toBe(process.platform);
  expect(constants?.nodeVersion).not.toBe('0.0.0');

  await app.close();
});

/**
 * Settings persist on disk (`electron-store`, `settings.json` in the
 * user-data dir) and the "Default layout" setting drives the Workspace:
 * - a fixed preset applies on EVERY file load — a toolbar switch in between
 *   doesn't stick — and survives a restart (the same user-data dir is
 *   relaunched), as does the theme, already applied on the first paint
 * - "Restore the last layout" reopens whichever preset was showing last,
 *   even one picked in a previous run
 * - the settings file on disk holds exactly those values
 */
test('persists settings across restarts and applies the default workspace layout', async () => {
  const userDataDir = await createUserDataDir();
  const streamsHeading = (window: Page) =>
    window.getByRole('heading', { name: 'Streams' });
  const subtitlesHeading = (window: Page) =>
    window.getByRole('heading', { name: 'Subtitles' });

  // First run: Dark theme, and "All" as the default layout (the select's
  // closed button shows the current value — the default video + streams).
  let app = await electron.launch({ args: launchArgs(userDataDir) });
  let window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  await expect(window.locator('html')).not.toHaveClass(/dark/);
  let navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Settings' }).click();
  await window.getByRole('radio', { name: 'Dark' }).click();
  await expect(window.locator('html')).toHaveClass(/dark/);
  await window
    .getByRole('button', { name: LAYOUT_PRESET_LABELS.streams, exact: true })
    .click();
  await window
    .getByRole('option', { name: LAYOUT_PRESET_LABELS.all, exact: true })
    .click();

  // The demo file opens with all panels; switching to Video + Subs is
  // remembered as the LAST layout (asserted below) but, the default layout
  // being a fixed preset, the next load is "All" again.
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect(streamsHeading(window)).toBeVisible();
  await expect(subtitlesHeading(window)).toBeVisible();
  await window
    .getByRole('button', { name: LAYOUT_PRESET_LABELS.subs, exact: true })
    .click();
  await expect(streamsHeading(window)).toHaveCount(0);
  await window.getByRole('button', { name: 'Close file' }).click();
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect(streamsHeading(window)).toBeVisible();
  await expect(subtitlesHeading(window)).toBeVisible();
  await app.close();

  // Second run, same user-data dir: dark from the first paint, and the demo
  // file still opens with all panels.
  app = await electron.launch({ args: launchArgs(userDataDir) });
  window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  await expect(window.locator('html')).toHaveClass(/dark/);
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect(streamsHeading(window)).toBeVisible();
  await expect(subtitlesHeading(window)).toBeVisible();

  // "Restore the last layout": the last preset picked was Video + Subs —
  // in the PREVIOUS run (file loads seed the layout without remembering it).
  await window.getByRole('button', { name: 'Close file' }).click();
  navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Settings' }).click();
  await window
    .getByRole('button', { name: LAYOUT_PRESET_LABELS.all, exact: true })
    .click();
  await window
    .getByRole('option', { name: 'Restore the last layout', exact: true })
    .click();
  await navRail.getByRole('button', { name: 'Workspace' }).click();
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect(subtitlesHeading(window)).toBeVisible();
  await expect(streamsHeading(window)).toHaveCount(0);
  await app.close();

  // What's on disk is what the app ran with — read after the app closed, so
  // the last write has certainly landed.
  const stored = JSON.parse(
    await readFile(join(userDataDir, 'settings.json'), 'utf8')
  ) as Partial<AppSettings>;
  expect(stored).toMatchObject({
    theme: 'dark',
    defaultLayout: 'last',
    lastLayout: 'subs',
  } satisfies Partial<AppSettings>);
});

/**
 * Opening or closing media over a file with unsaved changes asks first —
 * through ONE dialog, whichever way the request came in:
 * - Close file → confirm → Cancel keeps the file and its staged change
 * - a drop onto the LOADED workspace (the panels stay rendered): an
 *   unsupported file is rejected by the extension gate BEFORE any
 *   discard question; a supported one shows the "Drop to open" hint while
 *   dragging, then asks, naming both files — confirming discards the staged
 *   job (finished jobs stay, each card naming its source file) and loads it
 * - `Open media…` shows the OS picker (stubbed in main — Playwright can't
 *   drive a native dialog) BEFORE the question, which then names the pick;
 *   a cancelled pick changes nothing; with nothing unsaved the pick replaces
 *   the file straight away, opened by path like a drop
 * - Close file → confirm → the empty workspace
 */
test('confirms before discarding unsaved changes on open, drop, and close', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  const dialog = window.getByRole('dialog');
  const staged = window.getByText('staged', { exact: true });
  const preview = window.getByRole('heading', { name: 'Preview' });

  // The demo file with a staged change ("+ Add") — unsaved work.
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await window.getByRole('button', { name: 'Add' }).click();
  await expect(staged).toBeVisible();

  // Close file: asks; Cancel changes nothing.
  await window.getByRole('button', { name: 'Close file' }).click();
  await expect(
    window.getByRole('heading', { name: 'Discard unsaved changes?' })
  ).toBeVisible();
  await expect(dialog).toContainText('sample.mkv');
  await expect(dialog).toContainText('staged stream changes');
  await window.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(preview).toBeVisible();
  await expect(staged).toBeVisible();

  // `Open media…` over unsaved work: the OS picker comes first (stubbed to
  // return a fixture), then the SAME question, now naming the pick; Cancel
  // keeps the demo and its staged change.
  await stubOpenDialog(app, assetPath('sample-h265.mp4'));
  await window.getByRole('button', { name: 'Open media…' }).click();
  await expect(
    window.getByRole('heading', { name: 'Discard unsaved changes?' })
  ).toBeVisible();
  await expect(dialog).toContainText('sample-h265.mp4');
  await window.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(staged).toBeVisible();

  // An unsupported drop onto the loaded workspace: rejected by the gate,
  // never a discard question; the file stays.
  await dropBytes(preview, Buffer.from([1, 2, 3]), 'notes.txt');
  await expect(
    window.getByRole('heading', { name: 'Unsupported file' })
  ).toBeVisible();
  await window.getByRole('button', { name: 'OK' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(staged).toBeVisible();

  // A supported drop: the hint shows while the drag hovers the workspace;
  // dropping asks, naming both files; confirming loads the new file with a
  // clean slate (the staged job is discarded — its status-bar count gone).
  const dataTransfer = await createFileDataTransfer(
    preview,
    assetPath('sample-h264.mp4')
  );
  await preview.dispatchEvent('dragenter', { dataTransfer });
  await expect(window.getByText('Drop to open')).toBeVisible();
  await preview.dispatchEvent('dragleave', { dataTransfer });
  await expect(window.getByText('Drop to open')).toHaveCount(0);
  await dropAsset(preview, 'sample-h264.mp4');
  await expect(dialog).toContainText('sample.mkv');
  await expect(dialog).toContainText('sample-h264.mp4');
  await window.getByRole('button', { name: 'Discard and open' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(window.getByText('sample-h264.mp4').first()).toBeVisible();
  // The real file was opened by its OS path (resolved by the preload) and
  // main streams it through the app's own protocol — no blob URL involved.
  await expect(window.locator('video')).toHaveAttribute(
    'src',
    /^take-media:\/\/file\//
  );
  // The demo's streams are gone with it (what the panel lists now depends
  // on whether ffprobe resolves on this machine — `media-probe.spec.ts`).
  await expect(window.getByText('Japanese 5.1')).toHaveCount(0);
  await expect(window.getByText('no background jobs')).toBeVisible();

  // Finished jobs survive the switch, each still naming its source file.
  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Jobs' }).click();
  const extractCard = window.locator('li', {
    hasText: 'Extract stream #4 → sample.eng.srt',
  });
  await expect(extractCard).toBeVisible();
  await expect(extractCard).toContainText('Source');
  await expect(extractCard).toContainText('sample.mkv');
  await navRail.getByRole('button', { name: 'Workspace' }).click();

  // A cancelled pick changes nothing — the real file stays.
  await stubOpenDialog(app, undefined);
  await window.getByRole('button', { name: 'Open media…' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(window.getByText('sample-h264.mp4').first()).toBeVisible();

  // Nothing unsaved on the real file: `Open media…` replaces it at once with
  // the pick, opened by path like a drop.
  await stubOpenDialog(app, assetPath('sample-h265.mp4'));
  await window.getByRole('button', { name: 'Open media…' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(window.getByText('sample-h265.mp4').first()).toBeVisible();
  await expect(window.getByText('sample-h264.mp4')).toHaveCount(0);
  await expect(window.locator('video')).toHaveAttribute(
    'src',
    /^take-media:\/\/file\//
  );

  // Close (nothing unsaved) → the empty workspace, its demo entry back.
  await window.getByRole('button', { name: 'Close file' }).click();
  await expect(window.getByText(DROP_ZONE_TEXT)).toBeVisible();

  // Close with unsaved work: confirm → the empty workspace, job discarded.
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await window.getByRole('button', { name: 'Add' }).click();
  await expect(staged).toBeVisible();
  await window.getByRole('button', { name: 'Close file' }).click();
  await window.getByRole('button', { name: 'Discard and close' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(window.getByText(DROP_ZONE_TEXT)).toBeVisible();
  await expect(window.getByText('no background jobs')).toBeVisible();

  await app.close();
});
