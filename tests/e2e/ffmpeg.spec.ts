import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { apiEventChannel, BINARY_NAMES, isFfmpegReady } from '@shared/api';
import type {
  AppApi,
  AppSettings,
  FfmpegResolution,
  FfmpegStatus,
} from '@shared/api';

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
 *   shows the clickable warning, which opens the setup modal
 * - the FFmpeg section names both binaries with their state, and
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
    const installer = window.getByRole('dialog', { name: 'Set up FFmpeg' });
    await expect(installer).toBeVisible();
    await installer.getByRole('button', { name: 'Close' }).click();
    const warning = window.getByRole('button', { name: WARNING_TEXT });
    await expect(warning).toBeVisible();
    await expect(window.getByText('no background jobs')).toHaveCount(0);
    await warning.click();
    await expect(installer).toBeVisible();
    await installer.getByRole('button', { name: 'Close' }).click();
    await navRail.getByRole('button', { name: 'Settings' }).click();
  }
  await expect(window.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(
    window.getByRole('heading', { name: 'FFmpeg', exact: true })
  ).toBeVisible();

  for (const name of BINARY_NAMES) {
    await expect(window.getByText(name, { exact: true })).toHaveCount(2);
    const binary = status[name];
    if (binary.source === 'detected' && binary.path !== undefined) {
      await expect(
        window.getByTitle(binary.path, { exact: true })
      ).toBeVisible();
    }
  }
  const missingSystemTools = BINARY_NAMES.filter(
    (name) => status[name].source === 'none'
  ).length;
  await expect(window.getByText('Not found', { exact: true })).toHaveCount(
    BINARY_NAMES.length + missingSystemTools
  );

  // "Detect again" re-runs detection and re-resolves: same machine, same
  // answer, and the button is usable again afterwards.
  const detectAgain = window.getByRole('button', { name: 'Detect again' });
  await detectAgain.click();
  await expect(detectAgain).toBeEnabled();
  expect(await readStatus(window)).toEqual(status);

  await app.close();
});

test('keeps long FFmpeg paths and their actions inside Settings', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const window = await app.firstWindow();
    const path = `C:\\Tools\\${'long-directory-name\\'.repeat(8)}bin`;
    const detected: FfmpegStatus = {
      ffmpeg: {
        source: 'detected',
        version: '8.1',
        path: `${path}\\ffmpeg.exe`,
      },
      ffprobe: {
        source: 'detected',
        version: '8.1',
        path: 'C:\\Tools\\ffprobe.exe',
      },
    };
    const resolution: FfmpegResolution = {
      source: 'system',
      detected,
      active: detected,
      system: detected,
      managed: {
        ffmpeg: { source: 'none' },
        ffprobe: { source: 'none' },
      },
      systemChangedOnStartup: false,
    };
    await window.setViewportSize({ width: 1000, height: 700 });
    const installer = window.getByRole('dialog', { name: 'Set up FFmpeg' });
    await expect(window.getByRole('contentinfo')).toBeVisible();
    if (await installer.isVisible()) {
      await installer.getByRole('button', { name: 'Close' }).click();
    }
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Settings' })
      .click();
    await app.evaluate(
      ({ BrowserWindow }, { channel, resolution }) => {
        BrowserWindow.getAllWindows()[0]?.webContents.send(channel, resolution);
      },
      { channel: apiEventChannel('ffmpeg.statusChanged'), resolution }
    );
    await window
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'FFmpeg' })
      .click();
    const section = window
      .getByRole('heading', { name: 'FFmpeg', exact: true })
      .locator('xpath=ancestor::section[1]');
    const ffmpegPath = section.getByTitle(detected.ffmpeg.path!);
    await expect(ffmpegPath).toHaveText(detected.ffmpeg.path!);
    const ffprobePath = await section
      .getByTitle(detected.ffprobe.path!)
      .boundingBox();
    const ffprobeName = await section
      .getByText('ffprobe', { exact: true })
      .first()
      .boundingBox();
    expect(ffprobePath!.y).toBeGreaterThanOrEqual(
      ffprobeName!.y + ffprobeName!.height
    );
    const prefix = ffmpegPath.locator(':scope > span').first();
    await expect(prefix).toHaveText('C:\\');
    await expect(prefix).toHaveCSS('flex-shrink', '0');
    await expect
      .poll(() =>
        prefix.evaluate((span) => span.scrollWidth > span.clientWidth)
      )
      .toBe(false);
    const suffix = ffmpegPath.locator(':scope > span').last();
    await expect(suffix).toHaveCSS('direction', 'rtl');
    await expect(suffix).toHaveCSS('text-overflow', 'ellipsis');
    for (const name of ['Copy path', 'Open folder']) {
      const buttons = section.getByRole('button', { name });
      await expect(buttons).toHaveCount(2);
      for (const button of await buttons.all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
    }
  } finally {
    await app.close();
  }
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

  // The push event reached the renderer: Settings → FFmpeg now says so.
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
  expect(stored.ffmpegConfiguration).toMatchObject({
    source: 'system',
    systemPaths: paths,
  });
});

test('installs a verified pair, preserves it on failure, and offers retry and back', async () => {
  test.skip(
    process.platform !== 'linux' || !['x64', 'arm64'].includes(process.arch),
    'uses Linux executable fixtures'
  );
  const userData = await createUserDataDir();
  const fixtureDirectory = join(userData, 'existing');
  await mkdir(fixtureDirectory);
  const ffmpeg = join(fixtureDirectory, 'ffmpeg');
  const ffprobe = join(fixtureDirectory, 'ffprobe');
  await writeFile(ffmpeg, "#!/bin/sh\nprintf 'ffmpeg version 9.1\\n'\n", {
    mode: 0o755,
  });
  await writeFile(ffprobe, "#!/bin/sh\nprintf 'ffprobe version 9.1\\n'\n", {
    mode: 0o755,
  });
  await writeFile(
    join(userData, 'settings.json'),
    JSON.stringify({ ffmpegPath: ffmpeg, ffprobePath: ffprobe })
  );
  const archive = join(userData, 'build.tar.xz');
  execFileSync('tar', [
    '-cJf',
    archive,
    '-C',
    fixtureDirectory,
    'ffmpeg',
    'ffprobe',
  ]);
  const bytes = await readFile(archive);
  const target = process.arch === 'arm64' ? 'linuxarm64' : 'linux64';
  const name = `ffmpeg-n9.1-latest-${target}-gpl-9.1.tar.xz`;
  const url = `https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/${name}`;
  const digest = createHash('sha256').update(bytes).digest('hex');

  const app = await electron.launch({ args: launchArgs(userData) });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });
    await app.evaluate(
      (_, { asset, encoded }) => {
        let attempts = 0;
        globalThis.fetch = async (input) => {
          const request = String(input);
          if (request.startsWith('https://api.github.com/')) {
            return Response.json({ tag_name: 'latest', assets: [asset] });
          }
          if (request === asset.browser_download_url) {
            attempts += 1;
            if (attempts === 2) {
              return new Response('bad download');
            }
            const data = Buffer.from(encoded, 'base64');
            return new Response(
              new ReadableStream({
                start(controller) {
                  controller.enqueue(data.subarray(0, 1));
                  setTimeout(() => {
                    controller.enqueue(data.subarray(1));
                    controller.close();
                  }, 300);
                },
              })
            );
          }
          return new Response(null, { status: 503 });
        };
      },
      {
        asset: {
          name,
          browser_download_url: url,
          digest: `sha256:${digest}`,
          size: bytes.length,
        },
        encoded: bytes.toString('base64'),
      }
    );

    const settings = window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Settings' });
    await settings.click();
    const install = window.getByRole('button', {
      name: 'Install…',
      exact: true,
    });
    const update = window.getByRole('button', {
      name: 'Check for updates…',
      exact: true,
    });
    const installer = window.getByRole('dialog', { name: 'Set up FFmpeg' });
    const download = installer.getByRole('button', {
      name: 'Download and install',
    });
    const done = installer.getByRole('button', { name: 'Done' });
    await install.click();
    await expect(
      installer.getByRole('radio', { name: /BtbN.*9.1/ })
    ).toBeChecked();
    await expect(
      installer.getByText(/Could not retrieve builds from Martin Riedl/)
    ).toBeVisible();
    await download.click();
    await expect(installer.getByRole('progressbar')).toBeVisible();
    await expect(done).toBeVisible();
    expect((await readStatus(window)).ffmpeg.path).toBe(ffmpeg);
    await done.click();

    await update.click();
    await expect(
      installer.getByText('Installed version', { exact: true })
    ).toBeVisible();
    await installer.getByRole('button', { name: 'Close' }).click();
    expect((await readStatus(window)).ffmpeg.path).toBe(ffmpeg);

    const source = window.getByRole('button', { name: 'FFmpeg source' });
    await source.click();
    await window
      .getByRole('option', { name: 'Use Take-provided ffmpeg and ffprobe' })
      .click();
    await expect(source).toHaveText('Use Take-provided ffmpeg and ffprobe');

    const installed = await readStatus(window);
    expect(installed.ffmpeg.path).toContain(
      join('bin', `linux-${process.arch}`)
    );
    expect(installed.ffmpeg.managed).toBe(true);
    expect(installed.ffprobe.managed).toBe(true);
    await expect
      .poll(async () => {
        const stored = JSON.parse(
          await readFile(join(userData, 'settings.json'), 'utf8')
        ) as AppSettings;
        return stored.ffmpegConfiguration;
      })
      .toMatchObject({
        source: 'managed',
        managedPaths: {
          ffmpeg: installed.ffmpeg.path,
          ffprobe: installed.ffprobe.path,
        },
        systemPaths: { ffmpeg, ffprobe },
      });

    await update.click();
    await expect(
      installer.getByText('Installed version', { exact: true })
    ).toBeVisible();
    await expect(
      installer.getByText(/keep the installed version/)
    ).toBeVisible();
    const sameBuild = installer
      .getByRole('group', { name: 'Same version' })
      .getByRole('radio', { name: /BtbN.*9.1/ });
    await expect(sameBuild).not.toBeChecked();
    await expect(download).toBeDisabled();
    await sameBuild.check();
    const reinstall = installer.getByRole('button', {
      name: 'Download and reinstall',
    });
    await reinstall.click();
    await expect(installer.getByRole('alert')).toContainText(
      'SHA-256 checksum did not match'
    );
    expect(await readStatus(window)).toEqual(installed);
    const retry = installer.getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    await installer.getByRole('button', { name: 'Back' }).click();
    await expect(sameBuild).toBeChecked();
    await reinstall.click();
    await expect(done).toBeVisible();
  } finally {
    await app.close();
  }
});
