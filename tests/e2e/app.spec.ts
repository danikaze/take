import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import type { AppApi, AppConstants, AppSettings } from '@shared/api';
import {
  LAYOUT_PRESET_LABELS,
  PANEL_MIN_WIDTHS,
  WINDOW_MIN_HEIGHT,
  WINDOW_MIN_WIDTH,
  workspaceContentMinWidth,
  workspaceWindowMinHeight,
} from '@shared/constants';

import { closeAppDiscardingEdits, stubOpenDialog } from './dialogs';
import {
  assetPath,
  createFileDataTransfer,
  dropAsset,
  dropBytes,
} from './drop';
import { createUserDataDir, launchArgs } from './launch';

/** The dev-only demo entry under the drop zone (see `WorkspaceDemoEntry`). */
const DEMO_BUTTON_LABEL = 'Load demo file';

const ADD_SUBTITLE_FIXTURE = join(
  process.cwd(),
  'tests',
  'fixtures',
  'srt',
  'sample-multitrack.mkv.3.srt'
);

test('scrolls settings beneath the fixed title and shell bars', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 900, height: 260 });
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Settings' })
      .click();
    const title = window.getByRole('heading', {
      name: 'Settings',
      exact: true,
    });
    const footer = window.getByRole('contentinfo');
    const titleBox = await title.boundingBox();
    const footerBox = await footer.boundingBox();
    const advanced = window
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Advanced' });
    const advancedHeading = window.getByRole('heading', { name: 'Advanced' });
    await expect(advancedHeading).not.toBeInViewport();

    await advanced.click();
    await expect(advancedHeading).toBeInViewport();
    await expect(advanced).toHaveAttribute('aria-current', 'true');
    await expect(window.getByRole('searchbox')).toBeInViewport();
    expect(await title.boundingBox()).toEqual(titleBox);
    expect(await footer.boundingBox()).toEqual(footerBox);
    const mainScroll = await window
      .getByRole('main')
      .evaluate((main) => main.scrollHeight - main.clientHeight);
    expect(mainScroll).toBe(0);
  } finally {
    await app.close();
  }
});

test('shortens paths in the middle and copies the resolved cache folder', async () => {
  const userData = await createUserDataDir();
  const suffix = `projects/${'long-segment-'.repeat(8)}final-cache`;
  const folder = join(userData, suffix);
  const app = await electron.launch({ args: launchArgs(userData) });
  try {
    const window = await app.firstWindow();
    await window.evaluate(async (folder) => {
      const { appApi } = globalThis as unknown as { appApi: AppApi };
      await appApi.settings.set('cacheFolder', folder);
    }, folder);
    await window.reload();
    await window.setViewportSize({ width: 900, height: 650 });
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Settings' })
      .click();
    const advanced = window
      .getByRole('heading', { name: 'Advanced' })
      .locator('xpath=ancestor::section[1]');
    const path = advanced.locator('code');
    const prefix = path.locator(':scope > span').first();
    const suffixSpan = path.locator(':scope > span').last();
    await expect(prefix).toHaveText('<userData>/');
    await expect(prefix).toHaveCSS('text-overflow', 'ellipsis');
    await expect
      .poll(() =>
        prefix.evaluate((span) => span.scrollWidth > span.clientWidth)
      )
      .toBe(true);
    const renderedSuffix = () =>
      suffixSpan.evaluate((span) => {
        const range = span.ownerDocument.createRange();
        range.selectNodeContents(span);
        const text = range.getBoundingClientRect();
        const box = span.getBoundingClientRect();
        return {
          leadingEdgeClipped: text.left < box.left,
          trailingEdgeVisible: text.right <= box.right + 1,
        };
      });
    await expect.poll(renderedSuffix).toEqual({
      leadingEdgeClipped: true,
      trailingEdgeVisible: true,
    });
    await window.setViewportSize({ width: 1800, height: 650 });
    await expect(path).toHaveText(`<userData>/${suffix}`);
    await expect.poll(renderedSuffix).toEqual({
      leadingEdgeClipped: false,
      trailingEdgeVisible: true,
    });
    await expect
      .poll(() =>
        prefix.evaluate((span) => span.scrollWidth > span.clientWidth)
      )
      .toBe(false);

    await window.evaluate(() => {
      const context = globalThis as unknown as {
        navigator: { clipboard: object };
        copiedPath?: string;
      };
      Object.defineProperty(context.navigator.clipboard, 'write', {
        value: async ([item]: { getType(type: string): Promise<Blob> }[]) => {
          if (!item) throw new Error('Expected clipboard data');
          const blob = await item.getType('text/plain');
          context.copiedPath = await blob.text();
        },
      });
    });
    await advanced.getByRole('button', { name: 'Copy path' }).click();
    await expect
      .poll(() => window.evaluate(() => Reflect.get(globalThis, 'copiedPath')))
      .toBe(folder);
    await expect(
      advanced.getByRole('button', { name: 'Open folder' })
    ).toBeEnabled();

    const file = assetPath('sample-h264.mp4');
    const opened = await app.evaluate(
      async ({ BrowserWindow, shell }, file) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (!window) throw new Error('Expected an app window');
        const paths: string[] = [];
        const originalOpen = shell.openPath;
        shell.openPath = async (path) => {
          paths.push(path);
          return '';
        };
        try {
          await window.webContents.executeJavaScript(
            `appApi.app.showPathFolder(${JSON.stringify(file)})`
          );
          await window.webContents.executeJavaScript(
            'appApi.settings.showCacheFolder()'
          );
          return paths;
        } finally {
          shell.openPath = originalOpen;
        }
      },
      file
    );
    expect(opened).toEqual([dirname(file), folder]);
  } finally {
    await app.close();
  }
});

/**
 * Launches the built app (run `npm run build` first) and verifies:
 * - the window boots and renders the app shell (top bar, nav rail, screen)
 * - the nav rail switches screens (navigation atom round-trip)
 * - the Workspace loads the demo file from its dev-only entry, auto-switches the
 *   layout when a subtitle stream is selected, swaps panels per preset,
 *   stages an add-stream job, and cleans it up on close
 * - the Jobs screen starts at its guidance empty state — nothing is seeded
 *   since real execution (roadmap 5.12); the job flows live in
 *   `jobs-run.spec.ts`, against real runs on the multitrack asset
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

  // The Workspace entry shows Welcome until a file is open.
  await expect(
    window.getByRole('heading', { name: 'Take', exact: true })
  ).toBeVisible();

  // Global shortcuts navigate even before media is open.
  await window.keyboard.press('2');
  await expect(window.getByRole('heading', { name: 'Jobs' })).toBeVisible();

  // A fresh launch has no jobs: the guidance empty state (the real flows —
  // run, done, failed, retry — are `jobs-run.spec.ts`'s).
  await expect(window.getByText('Nothing here yet')).toBeVisible();
  const jobs = (await window
    .getByText('Nothing here yet')
    .locator('..')
    .boundingBox())!;
  const jobsRight = jobs.x + jobs.width;

  await window.keyboard.press('3');
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(
    window.getByRole('checkbox', { name: 'Snap cues' })
  ).toBeChecked();
  await expect(
    window.getByRole('checkbox', { name: 'Link cue edges' })
  ).not.toBeChecked();
  const settingsIndex = (await window
    .getByRole('navigation', { name: 'Settings sections' })
    .locator('xpath=ancestor::section[1]')
    .boundingBox())!;
  const appearanceCard = window
    .getByRole('heading', { name: 'Appearance' })
    .locator('xpath=ancestor::section[1]');
  const appearance = (await appearanceCard.boundingBox())!;
  const settingsBody = await window
    .getByRole('region', { name: 'Settings content' })
    .evaluate((body) => ({
      right: body.getBoundingClientRect().right,
      scrollbarWidth: body.getBoundingClientRect().width - body.clientWidth,
    }));
  expect(settingsIndex.x).toBe(jobs.x);
  expect(settingsBody.right).toBe(jobsRight);
  expect(appearance.x + appearance.width + settingsBody.scrollbarWidth).toBe(
    jobsRight
  );

  // The theme setting is live: Dark toggles the `dark` class on the document
  // root (swapping the design tokens), Light removes it again, and System
  // follows the OS preference — emulated here so the test is deterministic
  // on any host theme.
  await window.getByRole('radio', { name: 'Dark' }).click();
  await expect(window.locator('html')).toHaveClass(/dark/);
  await expect(window.getByRole('main')).toHaveCSS('color-scheme', 'dark');
  await window.getByRole('radio', { name: 'Light' }).click();
  await expect(window.locator('html')).not.toHaveClass(/dark/);
  await expect(window.getByRole('main')).toHaveCSS('color-scheme', 'light');
  await window.emulateMedia({ colorScheme: 'dark' });
  await window.getByRole('radio', { name: 'System' }).click();
  await expect(window.locator('html')).toHaveClass(/dark/);
  await expect(window.getByRole('main')).toHaveCSS('color-scheme', 'dark');
  await window.emulateMedia({ colorScheme: 'light' });
  await expect(window.locator('html')).not.toHaveClass(/dark/);
  await expect(window.getByRole('main')).toHaveCSS('color-scheme', 'light');
  await window.emulateMedia({ colorScheme: null });
  await window.getByRole('radio', { name: 'Light' }).click();
  // About renders real data from appApi.app.getInfo(): the product name as
  // the heading and the package.json version.
  await window.keyboard.press('9');
  await expect(window.getByRole('heading', { name: 'Logs' })).toBeVisible();
  await window.keyboard.press('0');
  await expect(
    window.getByRole('heading', { name: 'Take', exact: true })
  ).toBeVisible();
  await expect(window.getByText(/^v\d+\.\d+\.\d+/)).toBeVisible();

  // Workspace: the dev-only demo entry loads the demo file into the default
  // video + streams layout. Selecting a subtitle stream (row #3) targets the
  // editor at it and auto-switches to the layout that shows it; the preset
  // buttons swap panels back.
  await window.keyboard.press('1');
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect(window.getByRole('heading', { name: 'Preview' })).toBeVisible();
  await expect(window.getByRole('heading', { name: 'Streams' })).toBeVisible();
  const previewPanel = window
    .getByRole('heading', { name: 'Preview' })
    .locator('xpath=ancestor::section[1]');
  await window.keyboard.press('a');
  await expect(previewPanel.getByText(/English stereo/)).toBeVisible();
  await window.keyboard.press('Shift+A');
  await expect(previewPanel.getByText(/Japanese 5.1/)).toBeVisible();
  await window.keyboard.press('s');
  await expect(previewPanel.getByText(/#3 .*Japanese/)).toBeVisible();
  await window.keyboard.press('s');
  await expect(previewPanel.getByText(/#4 .*English/)).toBeVisible();
  await window.keyboard.press('Shift+S');
  await expect(previewPanel.getByText(/#3 .*Japanese/)).toBeVisible();
  await window.keyboard.press('Shift+S');
  await expect(
    previewPanel.getByRole('button', { name: 'Subtitle' })
  ).toHaveText('none');
  await window.keyboard.press('Shift+S');
  await expect(previewPanel.getByText(/#5 .*English/)).toBeVisible();
  await window.keyboard.press('s');
  await expect(
    previewPanel.getByRole('button', { name: 'Subtitle' })
  ).toHaveText('none');
  await window.keyboard.press('s');
  await expect(previewPanel.getByText(/#3 .*Japanese/)).toBeVisible();
  const subtitleRow = window.locator('[data-stream-index="3"]');
  const infoButton = subtitleRow.getByRole('button', { name: 'Stream info' });
  await expect(infoButton).toBeHidden();
  await subtitleRow.hover();
  await infoButton.click();
  const streamInfo = window.getByRole('dialog', { name: 'Subtitle stream #3' });
  await expect(streamInfo.getByText('Text', { exact: true })).toBeVisible();
  await expect(streamInfo.getByText('Cues', { exact: true })).toBeVisible();
  await window.keyboard.press('Escape');
  await expect(streamInfo).toHaveCount(0);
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

  await window.keyboard.press('ControlOrMeta+Shift+f');
  const cueSearch = window.getByPlaceholder('Search…', { exact: true });
  await expect(cueSearch).toBeFocused();
  await window.getByRole('heading', { name: 'Timeline' }).click();

  const previousCue = window.getByRole('button', {
    name: 'Previous subtitle cue',
  });
  const nextCue = window.getByRole('button', { name: 'Next subtitle cue' });
  await expect(previousCue).toBeDisabled();
  await nextCue.click();
  await expect(window.locator('textarea')).toHaveValue('ここはどこだ？');
  await expect(previousCue).toBeDisabled();
  await window.keyboard.down('Shift');
  await window.keyboard.down('ArrowRight');
  await expect(window.locator('textarea')).toHaveValue('静かに。誰か来る。');
  await window.keyboard.down('ArrowRight');
  await expect(window.locator('textarea')).not.toHaveValue(
    '静かに。誰か来る。'
  );
  await window.keyboard.up('ArrowRight');
  await window.keyboard.down('ArrowLeft');
  await expect(window.locator('textarea')).toHaveValue('静かに。誰か来る。');
  await window.keyboard.down('ArrowLeft');
  await expect(window.locator('textarea')).toHaveValue('ここはどこだ？');
  await window.keyboard.up('ArrowLeft');
  await window.keyboard.up('Shift');

  const cueText = window.locator('textarea');
  await cueText.press('End');
  await cueText.press('2');
  await expect(cueText).toHaveValue('ここはどこだ？2');
  await cueText.press('Backspace');
  await expect(cueText).toHaveValue('ここはどこだ？');

  const center = window.getByRole('button', { name: 'Center', exact: true });
  await expect(center).toBeEnabled();
  await expect(center).toHaveAttribute('aria-pressed', 'true');
  const firstTimelineCue = window.getByRole('button', {
    name: 'ここはどこだ？',
  });
  await window.getByRole('heading', { name: 'Timeline' }).click();
  const originalCueWidth = (await firstTimelineCue.boundingBox())!.width;
  const originalCueX = (await firstTimelineCue.boundingBox())!.x;
  await center.click();
  await expect(center).toHaveAttribute('aria-pressed', 'false');
  expect((await firstTimelineCue.boundingBox())!.x).toBeCloseTo(originalCueX);
  await center.click();
  await expect(center).toHaveAttribute('aria-pressed', 'true');
  await window.keyboard.press('=');
  await expect
    .poll(async () => (await firstTimelineCue.boundingBox())!.width)
    .toBeGreaterThan(originalCueWidth);
  await window.keyboard.press('-');
  await expect
    .poll(async () => (await firstTimelineCue.boundingBox())!.width)
    .toBeCloseTo(originalCueWidth);
  await firstTimelineCue.hover();
  await window.mouse.wheel(0, 180);
  await expect(center).toHaveAttribute('aria-pressed', 'false');
  await window.getByRole('heading', { name: 'Timeline' }).click();
  await window.keyboard.press('c');
  await expect(center).toHaveAttribute('aria-pressed', 'true');

  const cueRows = window
    .getByRole('table')
    .getByRole('row')
    .filter({
      has: window.getByRole('cell'),
    });
  const selectedRows = window
    .getByRole('table')
    .getByRole('row', { selected: true });
  const firstCueRow = cueRows.nth(0);
  const secondCueRow = cueRows.nth(1);
  const thirdCueRow = cueRows.nth(2);
  await secondCueRow.click();
  await expect(selectedRows).toHaveCount(1);
  await window.keyboard.press('BracketLeft');
  await expect(firstCueRow).toHaveAttribute('aria-selected', 'true');
  await expect(firstTimelineCue).toHaveAttribute('aria-pressed', 'true');
  await expect(firstTimelineCue).toHaveClass(/\bbg-accent(?:\s|$)/);
  const waveform = window.locator('svg.fill-wave');
  const waveformId = await waveform.locator('path').getAttribute('id');
  expect(waveformId).toBeTruthy();
  const cueWaveform = firstTimelineCue.locator('svg:has(use)');
  await expect(cueWaveform.locator('use')).toHaveAttribute(
    'href',
    `#${waveformId}`
  );
  await expect(cueWaveform).toHaveClass(/\bfill-white\/20\b/);
  const waveBox = (await waveform.boundingBox())!;
  const cueWaveBox = (await cueWaveform.boundingBox())!;
  expect(cueWaveBox.x).toBeCloseTo(waveBox.x, 0);
  expect(cueWaveBox.y).toBeCloseTo(waveBox.y, 0);
  expect(cueWaveBox.width).toBeCloseTo(waveBox.width, 0);
  expect(cueWaveBox.height).toBeCloseTo(waveBox.height, 0);
  const selectedCueText = firstTimelineCue.locator(':scope > span').first();
  await expect(selectedCueText).toHaveCSS('-webkit-text-stroke-width', '0px');
  const clippedText = await selectedCueText.evaluate((text) => {
    const cue = text.parentElement!;
    const previousStyle = cue.style.cssText;
    try {
      cue.style.width = '34px';
      cue.style.top = '0';
      cue.style.bottom = 'calc(100% - 54px)';
      const view = text.ownerDocument.defaultView!;
      const lineHeight = parseFloat(view.getComputedStyle(text).lineHeight);
      const borderBottom = parseFloat(
        view.getComputedStyle(cue).borderBottomWidth
      );
      const textBounds = text.getBoundingClientRect();
      return {
        visibleLines: textBounds.height / lineHeight,
        totalLines: text.scrollHeight / lineHeight,
        bottomGap:
          cue.getBoundingClientRect().bottom - borderBottom - textBounds.bottom,
      };
    } finally {
      cue.style.cssText = previousStyle;
    }
  });
  expect(clippedText.visibleLines).toBe(3);
  expect(clippedText.totalLines).toBeGreaterThan(clippedText.visibleLines);
  expect(clippedText.bottomGap).toBeCloseTo(0);
  await window.keyboard.press('Shift+BracketLeft');
  await expect(firstCueRow).toHaveAttribute('aria-selected', 'false');
  await expect(firstTimelineCue).toHaveAttribute('aria-pressed', 'false');
  await expect(firstTimelineCue).toHaveClass(/\bbg-accent-soft\/80\b/);
  await expect(cueWaveform).toHaveCount(0);
  await window.keyboard.press('BracketRight');
  await expect(thirdCueRow).toHaveAttribute('aria-selected', 'true');
  await window.keyboard.press('Shift+BracketRight');
  await expect(selectedRows).toHaveCount(1);

  const seekBar = window.getByRole('slider', { name: 'Seek' });
  const previousPlayhead = (await seekBar.getAttribute('aria-valuenow'))!;
  await thirdCueRow.click();
  await expect(selectedRows).toHaveCount(1);
  await expect(seekBar).not.toHaveAttribute('aria-valuenow', previousPlayhead);
  const selectionPlayhead = (await seekBar.getAttribute('aria-valuenow'))!;
  await firstCueRow.click({ modifiers: ['Shift'] });
  await expect(selectedRows).toHaveCount(3);
  await expect(seekBar).toHaveAttribute('aria-valuenow', selectionPlayhead);
  await secondCueRow.click({ modifiers: ['Shift'] });
  await expect(selectedRows).toHaveCount(2);
  await expect(firstCueRow).toHaveAttribute('aria-selected', 'false');
  await secondCueRow.click({ modifiers: ['Shift'] });
  await expect(selectedRows).toHaveCount(2);
  await firstCueRow.click({ modifiers: ['Shift'] });
  await secondCueRow.click({ modifiers: ['Control'] });
  await expect(selectedRows).toHaveCount(2);
  await expect(secondCueRow).toHaveAttribute('aria-selected', 'false');
  await expect(seekBar).toHaveAttribute('aria-valuenow', selectionPlayhead);
  await firstCueRow.click({ modifiers: ['Shift'] });
  await expect(selectedRows).toHaveCount(3);

  // Keep the cue list short enough to exercise scrolling at this viewport.
  const cueViewport = window.getByRole('table').locator('..');
  type CueViewport = { style: { maxHeight: string }; scrollTop: number };
  await cueViewport.evaluate((element) => {
    (element as unknown as CueViewport).style.maxHeight = '100px';
  });
  const lastCue = 'ここから先は一人で行く。';
  const lastRow = window.getByRole('row', { name: new RegExp(lastCue) });
  const timelineCue = window.getByRole('button', { name: lastCue });
  await expect(lastRow).not.toBeInViewport();
  await timelineCue.click();
  await expect(lastRow).toBeInViewport({ ratio: 0.99 });
  await expect(window.locator('textarea')).toHaveValue(lastCue);
  await expect(nextCue).toBeDisabled();
  const currentScroll = () =>
    cueViewport.evaluate(
      (element) => (element as unknown as CueViewport).scrollTop
    );
  const revealedScroll = await currentScroll();
  await timelineCue.click();
  expect(await currentScroll()).toBe(revealedScroll);
  // Clicking the same selection again reveals it after a manual scroll.
  await cueViewport.evaluate((element) => {
    (element as unknown as CueViewport).scrollTop = 0;
  });
  await expect(lastRow).not.toBeInViewport();
  await timelineCue.click();
  await expect(lastRow).toBeInViewport({ ratio: 0.99 });
  await cueViewport.evaluate((element) => {
    const viewport = element as unknown as CueViewport;
    viewport.style.maxHeight = '';
    viewport.scrollTop = 0;
  });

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
  const startInput = window.getByLabel('Start', { exact: true });
  await expect(startInput).toHaveValue('00:00:12.400');
  const subtitlePanel = window
    .getByRole('heading', { name: 'Subtitles' })
    .locator('../..');
  const earlier = subtitlePanel.getByRole('button', { name: '−', exact: true });
  const later = subtitlePanel.getByRole('button', { name: '+', exact: true });
  await earlier.hover();
  const offsetTooltip = window.getByRole('tooltip');
  await expect(offsetTooltip).toHaveText('Move all cues 100 ms earlier');
  for (const [modifier, label] of [
    ['Control', '10 seconds'],
    ['Shift', '1 second'],
    ['Alt', '10 ms'],
  ] as const) {
    await window.keyboard.down(modifier);
    await expect(offsetTooltip).toHaveText(`Move all cues ${label} earlier`);
    await window.keyboard.up(modifier);
    await expect(offsetTooltip).toHaveText('Move all cues 100 ms earlier');
  }
  await earlier.click({ modifiers: ['Control'] });
  await expect(startInput).toHaveValue('00:00:02.400');
  await later.click({ modifiers: ['Control'] });
  await earlier.click({ modifiers: ['Shift'] });
  await expect(startInput).toHaveValue('00:00:11.400');
  await later.click({ modifiers: ['Shift'] });
  await earlier.click({ modifiers: ['Alt'] });
  await expect(startInput).toHaveValue('00:00:12.390');
  await later.click({ modifiers: ['Alt'] });
  await earlier.click();
  await expect(startInput).toHaveValue('00:00:12.300');
  await later.click();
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

  await expect(
    window.getByRole('button', { name: 'Actions', exact: true })
  ).toHaveCount(0);

  // Staging: "+ Add" enqueues a pending add-stream job that doubles as the
  // panel's staged row — an unsaved change, so closing the file asks first;
  // confirming discards it again (no orphan jobs) and returns to the drop
  // zone. (The confirmation flow itself has its own test below.)
  await stubOpenDialog(app, ADD_SUBTITLE_FIXTURE);
  await window.getByRole('button', { name: 'Add' }).click();
  await expect(window.getByText('sample-multitrack.mkv.3.srt')).toBeVisible();
  await expect(window.getByText('staged', { exact: true })).toBeVisible();
  await expect(window.getByText('1 job pending')).toBeVisible();
  await window.getByRole('button', { name: 'Close file' }).click();
  await window.getByRole('button', { name: 'Discard and close' }).click();
  await expect(
    window.getByRole('heading', { name: 'Recent files' })
  ).toBeVisible();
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

test('resizes Workspace panels in all three presets', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1800, height: 900 });
    await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();

    const preview = window
      .getByRole('heading', { name: 'Preview' })
      .locator('xpath=ancestor::section[1]');
    const timeline = window
      .getByRole('heading', { name: 'Timeline' })
      .locator('xpath=ancestor::section[1]');
    const streamsHandle = window.getByRole('separator', {
      name: 'Resize Preview and Streams',
    });
    const originalWidth = (await preview.boundingBox())!.width;
    const handle = (await streamsHandle.boundingBox())!;
    await window.mouse.move(handle.x + handle.width / 2, handle.y + 30);
    await window.mouse.down();
    await window.mouse.move(handle.x + handle.width / 2 - 80, handle.y + 30);
    await window.mouse.up();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBeLessThan(originalWidth - 60);

    await window.getByRole('button', { name: 'Video + Subs' }).click();
    await expect(
      window.getByRole('separator', { name: 'Resize Preview and Subtitles' })
    ).toBeVisible();
    const timelineHeight = (await timeline.boundingBox())!.height;
    await window
      .getByRole('separator', { name: 'Resize Timeline' })
      .press('ArrowUp');
    await expect
      .poll(async () => (await timeline.boundingBox())!.height)
      .toBeGreaterThan(timelineHeight);

    await window.getByRole('button', { name: 'All', exact: true }).click();
    await expect(window.getByRole('separator')).toHaveCount(3);
    await expect(
      window.getByRole('separator', { name: 'Resize Streams and Subtitles' })
    ).toBeVisible();
    await window
      .getByRole('separator', { name: 'Resize Preview and Streams' })
      .press('ArrowRight');

    const panels = window.getByRole('group', { name: 'Workspace panels' });
    const streamsToggle = panels.getByRole('button', { name: 'Streams' });
    const subtitles = window
      .getByRole('heading', { name: 'Subtitles' })
      .locator('xpath=ancestor::section[1]');
    const previewWidth = (await preview.boundingBox())!.width;
    const subtitlesWidth = (await subtitles.boundingBox())!.width;
    expect(previewWidth).toBeGreaterThan(subtitlesWidth);
    await window.keyboard.press('w');
    await expect(streamsToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(window.getByRole('heading', { name: 'Streams' })).toHaveCount(
      0
    );
    const expandedPreview = (await preview.boundingBox())!.width;
    const expandedSubtitles = (await subtitles.boundingBox())!.width;
    expect(expandedPreview).toBeGreaterThan(previewWidth);
    expect(expandedPreview / expandedSubtitles).toBeCloseTo(
      previewWidth / subtitlesWidth
    );
    await streamsToggle.click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBeCloseTo(previewWidth);

    const timelineToggle = panels.getByRole('button', { name: 'Timeline' });
    const previewHeight = (await preview.boundingBox())!.height;
    await window.keyboard.press('r');
    await expect(timelineToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(timeline).toHaveCount(0);
    expect((await preview.boundingBox())!.height).toBeGreaterThan(
      previewHeight
    );
    await timelineToggle.click();
    await expect(timeline).toBeVisible();
    for (const [key, panel] of [
      ['q', 'Preview'],
      ['e', 'Subtitles'],
    ] as const) {
      const toggle = panels.getByRole('button', { name: panel });
      await window.keyboard.press(key);
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await window.keyboard.press(key);
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    }

    const previewToggle = panels.getByRole('button', { name: 'Preview' });
    await previewToggle.click();
    await expect(preview).toBeHidden();
    await expect(timeline).toBeVisible();
    await previewToggle.click();
    await expect(preview).toBeVisible();

    await window.getByRole('button', { name: 'Video + Streams' }).click();
    await expect
      .poll(async () => (await preview.boundingBox())!.width)
      .toBeCloseTo(originalWidth);
    await expect(timelineToggle).toHaveAttribute('aria-pressed', 'false');
    await timelineToggle.click();
    await expect(timeline).toBeVisible();
  } finally {
    await app.close();
  }
});

test('grows the native window when a newly visible panel raises its minimum', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const page = await app.firstWindow();
    await page.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
    const panels = page.getByRole('group', { name: 'Workspace panels' });
    const subtitles = panels.getByRole('button', { name: 'Subtitles' });
    await expect(subtitles).toHaveAttribute('aria-pressed', 'false');
    const narrow = await app.evaluate(({ BrowserWindow, screen }) => {
      const window = BrowserWindow.getAllWindows()[0]!;
      window.setSize(...(window.getMinimumSize() as [number, number]));
      const bounds = window.getBounds();
      return {
        width: bounds.width,
        minWidth: window.getMinimumSize()[0],
        frameWidth: Math.max(0, bounds.width - window.getContentBounds().width),
        workArea: screen.getDisplayMatching(bounds).workArea,
      };
    });
    const allWidth = workspaceContentMinWidth(Object.values(PANEL_MIN_WIDTHS));
    const expectedWidth = Math.max(
      WINDOW_MIN_WIDTH,
      Math.min(narrow.workArea.width, allWidth + narrow.frameWidth)
    );
    const windowSizes = () =>
      app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]!;
        return {
          width: window.getBounds().width,
          minWidth: window.getMinimumSize()[0],
          height: window.getBounds().height,
          minHeight: window.getMinimumSize()[1],
        };
      });
    await subtitles.click();
    await expect.poll(windowSizes).toMatchObject({
      width: Math.max(narrow.width, expectedWidth),
      minWidth: expectedWidth,
    });
    await subtitles.click();
    await expect.poll(windowSizes).toMatchObject({
      width: Math.max(narrow.width, expectedWidth),
      minWidth: narrow.minWidth,
    });
    const timeline = panels.getByRole('button', { name: 'Timeline' });
    const beforeTimeline = await windowSizes();
    const expectedHeight = Math.max(
      WINDOW_MIN_HEIGHT,
      Math.min(narrow.workArea.height, workspaceWindowMinHeight(true))
    );
    await timeline.click();
    await expect.poll(windowSizes).toEqual({
      ...beforeTimeline,
      height: Math.max(beforeTimeline.height, expectedHeight),
      minHeight: expectedHeight,
    });
    await timeline.click();
    await expect.poll(windowSizes).toEqual({
      ...beforeTimeline,
      height: Math.max(beforeTimeline.height, expectedHeight),
      minHeight: WINDOW_MIN_HEIGHT,
    });
  } finally {
    await app.close();
  }
});

/**
 * Settings persist on disk (`electron-store`, `settings.json` in the
 * user-data dir) and the "Default layout" setting drives the Workspace:
 * - a fixed preset applies on EVERY file load — a toolbar switch in between
 *   doesn't stick — and survives a restart (the same user-data dir is
 *   relaunched), as does the theme, already applied on the first paint
 * - "Restore the last layout" reopens whichever preset was showing last,
 *   even one picked in a previous run, with its custom panel sizes
 * - the settings file on disk holds exactly those values
 */
test('persists settings across restarts and applies the default workspace layout', async () => {
  const userDataDir = await createUserDataDir();
  const streamsHeading = (window: Page) =>
    window.getByRole('heading', { name: 'Streams' });
  const subtitlesHeading = (window: Page) =>
    window.getByRole('heading', { name: 'Subtitles' });

  // First run: verify the fresh preferences, then choose Dark and All.
  let app = await electron.launch({ args: launchArgs(userDataDir) });
  let window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  let navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Settings' }).click();
  await expect(window.getByRole('radio', { name: 'System' })).toBeChecked();
  await window.getByRole('radio', { name: 'Dark' }).click();
  await expect(window.locator('html')).toHaveClass(/dark/);
  await window
    .getByRole('button', { name: 'Restore the last layout', exact: true })
    .click();
  await window
    .getByRole('option', { name: LAYOUT_PRESET_LABELS.all, exact: true })
    .click();
  const afterSave = (page: Page) =>
    page.getByRole('button', { name: 'After save' });
  await expect(afterSave(window)).toHaveText('Keep original file with changes');
  await afterSave(window).click();
  await window.getByRole('option', { name: 'Open saved file' }).click();
  const outputFormat = (page: Page) =>
    page.getByRole('button', { name: 'Output format' });
  await expect(outputFormat(window)).toHaveText('Same as input media');
  await outputFormat(window).click();
  await window.getByRole('option', { name: '.mkv', exact: true }).click();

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
  await expect(outputFormat(window)).toHaveText('.mkv');
  await expect(afterSave(window)).toHaveText('Open saved file');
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

  const columnHandle = (page: Page) =>
    page.getByRole('separator', { name: 'Resize Preview and Subtitles' });
  const timelineHandle = (page: Page) =>
    page.getByRole('separator', { name: 'Resize Timeline' });
  const columnStart = (await columnHandle(window).boundingBox())!;
  await window.mouse.move(
    columnStart.x + columnStart.width / 2,
    columnStart.y + 30
  );
  await window.mouse.down();
  await window.mouse.move(
    columnStart.x + columnStart.width / 2 + 40,
    columnStart.y + 30
  );
  await window.mouse.up();
  await timelineHandle(window).press('ArrowUp');
  const resizedColumn = (await columnHandle(window).boundingBox())!.x;
  const resizedTimeline = (await timelineHandle(window).boundingBox())!.y;
  expect(resizedColumn).toBeGreaterThan(columnStart.x + 30);

  // The Workspace uses the stored proportions on the next launch.
  await app.close();
  app = await electron.launch({ args: launchArgs(userDataDir) });
  window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await expect
    .poll(async () => (await columnHandle(window).boundingBox())?.x)
    .toBeCloseTo(resizedColumn);
  await expect
    .poll(async () => (await timelineHandle(window).boundingBox())?.y)
    .toBeCloseTo(resizedTimeline);
  await app.close();

  // What's on disk is what the app ran with — read after the app closed, so
  // the last write has certainly landed.
  const stored = JSON.parse(
    await readFile(join(userDataDir, 'settings.json'), 'utf8')
  ) as Partial<AppSettings>;
  expect(stored).toMatchObject({
    theme: 'dark',
    defaultLayout: 'last',
    editedOutputFormat: 'mkv',
  } satisfies Partial<AppSettings>);
  expect(Object.keys(stored.layout ?? {}).sort()).toEqual([
    'preview',
    'subs',
    'timeline',
  ]);
  expect(stored.layout!.preview![0] + stored.layout!.subs![0]).toBeCloseTo(1);
  expect(stored.layout!.preview![1]).toBeCloseTo(stored.layout!.subs![1]);
  expect(stored.layout!.timeline![0]).toBe(1);
  expect(stored.layout!.preview![1] + stored.layout!.timeline![1]).toBeCloseTo(
    1
  );
});

/**
 * Opening or closing media over a file with unsaved changes asks first —
 * through ONE dialog, whichever way the request came in:
 * - Close file → confirm → Cancel keeps the file and its staged change
 * - a drop onto the LOADED workspace (the panels stay rendered): an
 *   unsupported file is rejected by the extension gate BEFORE any
 *   discard question (the copy naming the subtitle/audio files a loaded
 *   video also accepts); a supported one shows the "Drop to open" hint
 *   while dragging, then asks, naming both files — confirming discards the
 *   staged job and loads it
 * - `Open media…` shows the OS picker (stubbed in main — Playwright can't
 *   drive a native dialog) BEFORE the question, which then names the pick;
 *   a cancelled pick changes nothing; with nothing unsaved the pick replaces
 *   the file straight away, opened by path like a drop
 * - Close file → confirm → the empty workspace
 */
test('confirms quitting with staged changes in Take', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
    await stubOpenDialog(app, ADD_SUBTITLE_FIXTURE);
    await window.getByRole('button', { name: 'Add' }).click();
    const staged = window.getByText('staged', { exact: true });
    await expect(staged).toBeVisible();

    const dialog = window.getByRole('dialog', {
      name: 'Quit with unapplied changes?',
    });
    if (process.platform !== 'darwin') {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]?.close();
      });
      await dialog.getByRole('button', { name: 'Keep editing' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(staged).toBeVisible();
    }

    await app.evaluate(({ app }) => app.quit());
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(staged).toBeVisible();

    await app.evaluate(({ app }) => app.quit());
    await Promise.all([
      app.waitForEvent('close'),
      dialog.getByRole('button', { name: 'Discard and quit' }).click(),
    ]);
  } finally {
    if (app.windows().length > 0) await closeAppDiscardingEdits(app);
  }
});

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
  await stubOpenDialog(app, ADD_SUBTITLE_FIXTURE);
  await window.getByRole('button', { name: 'Add' }).click();
  await expect(staged).toBeVisible();

  // Closing by shortcut uses the same confirmation.
  await window.keyboard.press('ControlOrMeta+w');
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
  await window.keyboard.press('ControlOrMeta+o');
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
  // With a video loaded the copy names what else a drop accepts.
  await expect(dialog).toContainText('to add it as a stream');
  await window.getByRole('button', { name: 'OK' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(staged).toBeVisible();

  // A supported drop: the hint shows while the drag hovers the workspace;
  // dropping asks, naming both files; confirming loads the new file with a
  // clean slate (the staged job is discarded — its status-bar count gone).
  await window.getByRole('button', { name: 'Video + Streams' }).click();
  const dataTransfer = await createFileDataTransfer(
    preview,
    assetPath('sample-h264.mp4')
  );
  const dragErrors: string[] = [];
  window.on('pageerror', (error) => dragErrors.push(error.message));
  await preview.dispatchEvent('dragenter', { dataTransfer });
  await expect(window.getByText('Drop to open')).toBeVisible();
  await expect(
    window.getByText('Subtitle and audio files are added as streams')
  ).toBeVisible();
  const outline = window
    .locator('.border-dashed')
    .filter({ hasText: 'Drop to open' });
  const previewPanel = preview.locator('xpath=ancestor::section[1]');
  const streamsPanel = window
    .getByRole('heading', { name: 'Streams' })
    .locator('xpath=ancestor::section[1]');
  const left = (await previewPanel.boundingBox())!;
  const right = (await streamsPanel.boundingBox())!;
  expect(await outline.boundingBox()).toEqual({
    x: left.x,
    y: left.y,
    width: right.x + right.width - left.x,
    height: left.height,
  });
  // Remounting the stream rows while a native drag is active must reuse the backend.
  const streamsToggle = window
    .getByRole('group', { name: 'Workspace panels' })
    .getByRole('button', { name: 'Streams' });
  await expect(streamsToggle).toHaveAttribute('aria-pressed', 'true');
  await streamsToggle.dispatchEvent('click');
  await expect(streamsToggle).toHaveAttribute('aria-pressed', 'false');
  await streamsToggle.dispatchEvent('click');
  await expect(streamsToggle).toHaveAttribute('aria-pressed', 'true');
  await preview.dispatchEvent('dragleave', { dataTransfer });
  await expect(window.getByText('Drop to open')).toHaveCount(0);
  await expect(staged).toBeVisible();
  expect(dragErrors).toEqual([]);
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
  await expect(
    window.getByRole('heading', { name: 'Recent files' })
  ).toBeVisible();

  // Close with unsaved work: confirm → the empty workspace, job discarded.
  await window.getByRole('button', { name: DEMO_BUTTON_LABEL }).click();
  await stubOpenDialog(app, ADD_SUBTITLE_FIXTURE);
  await window.getByRole('button', { name: 'Add' }).click();
  await expect(staged).toBeVisible();
  await window.getByRole('button', { name: 'Close file' }).click();
  await window.getByRole('button', { name: 'Discard and close' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    window.getByRole('heading', { name: 'Recent files' })
  ).toBeVisible();
  await expect(window.getByText('no background jobs')).toBeVisible();

  await app.close();
});
