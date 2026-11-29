import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { BINARY_NAMES, isFfmpegReady } from '@shared/api';
import type { AppApi, AppSettings, FfmpegStatus } from '@shared/api';

import { createUserDataDir, launchArgs } from './launch';

/** The status bar's degraded-state notice (see `formatFfmpegWarning`). */
const WARNING_TEXT = /not available · set up/;

/**
 * Main's resolution snapshot, read through the bridge — the same call the
 * renderer's `state/ffmpeg.ts` hydrates from.
 *
 * @param window - The app window.
 * @returns The current {@link FfmpegStatus}.
 */
function readStatus(window: Page): Promise<FfmpegStatus> {
  return window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.getStatus();
  });
}

/**
 * Binary resolution (roadmap step 4, resolver core): the app probes its
 * `ffmpeg`/`ffprobe` at launch and the shell reflects the outcome. This
 * machine may or may not have ffmpeg installed, so the assertions hold in
 * BOTH cases and branch on what main actually resolved:
 * - a fresh user-data dir configures nothing, so each binary is either
 *   `detected` (with a version and a path) or `none` (with neither)
 * - resolved → the status bar shows the jobs summary; unresolved → it
 *   shows the clickable warning, which lands on Settings → Advanced
 * - the Advanced section names both binaries with their state, and
 *   "Detect again" round-trips without changing a stable machine's answer
 */
test('resolves the binaries at launch and reports them in the shell and Settings', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });

  const status = await readStatus(window);
  for (const name of BINARY_NAMES) {
    const binary = status[name];
    expect(['detected', 'none']).toContain(binary.source);
    expect(binary.version !== undefined).toBe(binary.source === 'detected');
    expect(binary.path !== undefined).toBe(binary.source === 'detected');
    expect(binary.error).toBeUndefined();
  }

  const navRail = window.getByRole('navigation', { name: 'Screens' });
  if (isFfmpegReady(status)) {
    await expect(window.getByText('no background jobs')).toBeVisible();
    await expect(window.getByText(WARNING_TEXT)).toHaveCount(0);
    await expect(
      window.getByRole('button', { name: /Drop a video here/ })
    ).toBeVisible();
    await expect(
      window.getByRole('main').getByRole('button', { name: 'Set up ffmpeg' })
    ).toHaveCount(0);
    await navRail.getByRole('button', { name: 'Settings' }).click();
  } else {
    const warning = window.getByRole('button', { name: WARNING_TEXT });
    await expect(warning).toBeVisible();
    await expect(window.getByText('no background jobs')).toHaveCount(0);
    await warning.click();
  }
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(
    window.getByRole('heading', { name: 'Advanced' })
  ).toBeInViewport();

  // One row per binary: the version + "system install" + the path when
  // detected, "not found" otherwise.
  for (const name of BINARY_NAMES) {
    await expect(window.getByText(name, { exact: true })).toBeVisible();
    const binary = status[name];
    if (binary.source === 'detected' && binary.path !== undefined) {
      await expect(
        window.getByText(binary.path, { exact: true })
      ).toBeVisible();
    }
  }
  const detectedCount = BINARY_NAMES.filter(
    (name) => status[name].source === 'detected'
  ).length;
  await expect(window.getByText('system install', { exact: true })).toHaveCount(
    detectedCount
  );
  await expect(window.getByText('not found', { exact: true })).toHaveCount(
    BINARY_NAMES.length - detectedCount
  );

  // "Detect again" re-runs detection and re-resolves: same machine, same
  // answer, and the button is usable again afterwards.
  const detectAgain = window.getByRole('button', { name: 'Detect again' });
  await detectAgain.click();
  await expect(detectAgain).toBeEnabled();
  expect(await readStatus(window)).toEqual(status);

  await app.close();
});

/**
 * `ffmpeg.setPaths` probes BEFORE storing (roadmap 4.3): a path that is
 * missing or not executable is reported per binary and nothing changes;
 * the binary-path settings can't be written through `settings.set` at all
 * (main-owned); `''` is the way back to auto-detection.
 */
test('rejects unusable paths without storing them, and refuses settings.set for the path keys', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  const window = await app.firstWindow();
  const before = await readStatus(window);

  const rejected = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.setPaths({
      ffmpeg: '/nonexistent/take-e2e/ffmpeg',
      ffprobe: '/nonexistent/take-e2e/ffprobe',
    });
  });
  expect(rejected.ok).toBe(false);
  if (rejected.ok) return;
  expect(rejected.errors.ffmpeg?.kind).toBe('missing');
  expect(rejected.errors.ffprobe?.kind).toBe('missing');

  // A file that exists but isn't a program (this repo's package.json).
  if (process.platform !== 'win32') {
    const notExecutable = await window.evaluate(
      (path) => {
        const { appApi } = globalThis as unknown as { appApi: AppApi };
        return appApi.ffmpeg.setPaths({ ffmpeg: path, ffprobe: '' });
      },
      join(process.cwd(), 'package.json')
    );
    expect(notExecutable.ok).toBe(false);
    if (notExecutable.ok) return;
    expect(notExecutable.errors.ffmpeg?.kind).toBe('not-executable');
    expect(notExecutable.errors.ffprobe).toBeUndefined();
  }

  // Nothing was stored, and the snapshot is what it was.
  const settings = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.settings.getAll();
  });
  expect(settings.ffmpegPath).toBe('');
  expect(settings.ffprobePath).toBe('');
  expect(await readStatus(window)).toEqual(before);

  // The path keys are main-owned: `settings.set` refuses them.
  await expect(
    window.evaluate(() => {
      const { appApi } = globalThis as unknown as { appApi: AppApi };
      const set = appApi.settings.set as unknown as (
        key: string,
        value: unknown
      ) => Promise<void>;
      return set('ffmpegPath', '/anywhere/ffmpeg');
    })
  ).rejects.toThrow(/Invalid setting/);

  // Empty paths = auto-detection: always accepted.
  const reset = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.setPaths({ ffmpeg: '', ffprobe: '' });
  });
  expect(reset.ok).toBe(true);

  await app.close();
});

/**
 * A configured path is stored and survives a restart as `configured` —
 * proved with the binaries detection found on THIS machine, so the test
 * skips where there are none (ffmpeg is not an app dependency).
 */
test('stores probed paths and resolves them as configured across a restart', async () => {
  const userDataDir = await createUserDataDir();
  let app = await electron.launch({ args: launchArgs(userDataDir) });
  let window = await app.firstWindow();
  await window.setViewportSize({ width: 1280, height: 800 });

  const detected = await readStatus(window);
  test.skip(
    !isFfmpegReady(detected),
    'no ffmpeg/ffprobe install detected on this machine'
  );
  const paths = {
    ffmpeg: detected.ffmpeg.path ?? '',
    ffprobe: detected.ffprobe.path ?? '',
  };

  const result = await window.evaluate((next) => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.setPaths(next);
  }, paths);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  for (const name of BINARY_NAMES) {
    expect(result.status[name]).toEqual({
      source: 'configured',
      path: paths[name],
      version: detected[name].version,
    });
  }

  // The push event reached the renderer: Settings → Advanced now says so.
  const navRail = window.getByRole('navigation', { name: 'Screens' });
  await navRail.getByRole('button', { name: 'Settings' }).click();
  await expect(
    window.getByText('configured path', { exact: true })
  ).toHaveCount(BINARY_NAMES.length);
  await app.close();

  // Second run, same user-data dir: configured from the start.
  app = await electron.launch({ args: launchArgs(userDataDir) });
  window = await app.firstWindow();
  const restored = await readStatus(window);
  for (const name of BINARY_NAMES) {
    expect(restored[name].source).toBe('configured');
    expect(restored[name].version).toBe(detected[name].version);
  }
  await app.close();

  const stored = JSON.parse(
    await readFile(join(userDataDir, 'settings.json'), 'utf8')
  ) as Partial<AppSettings>;
  expect(stored).toMatchObject({
    ffmpegPath: paths.ffmpeg,
    ffprobePath: paths.ffprobe,
  } satisfies Partial<AppSettings>);
});
