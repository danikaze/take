import { copyFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';

import { openFromPicker } from './dialogs';
import { assetPath } from './drop';
import { createUserDataDir, launchArgs } from './launch';
import { createTempDir } from './temp-dir';

test('resumes the open file with history disabled, until it is closed', async () => {
  const userDataDir = await createUserDataDir({ recentFileLimit: 0 });
  const args = launchArgs(userDataDir);
  const app = await electron.launch({ args });
  try {
    const window = await app.firstWindow();
    await openFromPicker(app, window, assetPath('sample-h264.mp4'));
    await expect(
      window.getByRole('button', { name: 'Close file' })
    ).toBeVisible();
  } finally {
    await app.close();
  }

  const restarted = await electron.launch({ args });
  try {
    const window = await restarted.firstWindow();
    const closeFile = window.getByRole('button', { name: 'Close file' });
    await expect(closeFile).toBeVisible();
    await closeFile.click();
    await expect(window.getByRole('heading', { name: 'Take' })).toBeVisible();
  } finally {
    await restarted.close();
  }

  const afterClose = await electron.launch({ args });
  try {
    const window = await afterClose.firstWindow();
    await expect(window.getByRole('heading', { name: 'Take' })).toBeVisible();
  } finally {
    await afterClose.close();
  }
});

test('opens Welcome once after detecting a system FFmpeg version change', async () => {
  test.skip(process.platform === 'win32', 'uses executable shell fixtures');
  const binDir = await createTempDir('system-ffmpeg');
  const paths = {
    ffmpeg: join(binDir, 'ffmpeg'),
    ffprobe: join(binDir, 'ffprobe'),
  };
  await Promise.all([
    writeFile(paths.ffmpeg, "#!/bin/sh\nprintf 'ffmpeg version 9.1\\n'\n", {
      mode: 0o755,
    }),
    writeFile(paths.ffprobe, "#!/bin/sh\nprintf 'ffprobe version 9.1\\n'\n", {
      mode: 0o755,
    }),
  ]);
  const userDataDir = await createUserDataDir({
    resumeFilePath: assetPath('sample-h264.mp4'),
    ffmpegConfiguration: {
      source: 'system',
      managedPaths: { ffmpeg: '', ffprobe: '' },
      systemPaths: paths,
      lastSystemPair: JSON.stringify([
        [paths.ffmpeg, '9.0'],
        [paths.ffprobe, '9.0'],
      ]),
    },
  });
  const args = launchArgs(userDataDir);
  const app = await electron.launch({ args });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('heading', { name: 'Take' })).toBeVisible();
    await expect(
      window.getByText(
        /Take detected ffmpeg 9\.1 and ffprobe 9\.1 and will use them/
      )
    ).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Close file' })
    ).toHaveCount(0);
  } finally {
    await app.close();
  }

  const restarted = await electron.launch({ args });
  try {
    const window = await restarted.firstWindow();
    await expect(
      window.getByRole('button', { name: 'Close file' })
    ).toBeVisible();
    await expect(
      window.getByText(/Your system FFmpeg installation changed/)
    ).toHaveCount(0);
  } finally {
    await restarted.close();
  }
});

test('falls back to Welcome for a missing file and supports choosing Welcome', async () => {
  const mediaDir = await createTempDir('resume-missing');
  const path = join(mediaDir, 'missing.mp4');
  const userDataDir = await createUserDataDir({
    resumeFilePath: path,
    recentFilePaths: [path],
  });
  const args = launchArgs(userDataDir);
  const app = await electron.launch({ args });
  try {
    const window = await app.firstWindow();
    await expect(window.getByRole('heading', { name: 'Take' })).toBeVisible();
    await expect(window.getByRole('dialog')).toHaveCount(0);
    await expect(
      window.getByRole('button', { name: /missing\.mp4/ })
    ).toBeDisabled();

    await openFromPicker(app, window, assetPath('sample-h264.mp4'));
    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Settings' })
      .click();
    const startup = window.getByRole('button', { name: 'On startup' });
    await expect(startup).toHaveText('Resume open file');
    await startup.click();
    await window.getByRole('option', { name: 'Welcome screen' }).click();
    await expect(startup).toHaveText('Welcome screen');
    await expect(
      window.getByRole('button', { name: 'Close file' })
    ).toBeVisible();
  } finally {
    await app.close();
  }

  const restarted = await electron.launch({ args });
  try {
    const window = await restarted.firstWindow();
    await expect(window.getByRole('heading', { name: 'Take' })).toBeVisible();
  } finally {
    await restarted.close();
  }
});

test('scrolls recent files without scrolling Welcome', async () => {
  const mediaDir = await createTempDir('welcome-scroll');
  const recentFilePaths = Array.from({ length: 20 }, (_, index) =>
    join(mediaDir, `film-${index}.mp4`)
  );
  const userDataDir = await createUserDataDir({
    recentFileLimit: recentFilePaths.length,
    recentFilePaths,
  });
  const app = await electron.launch({ args: launchArgs(userDataDir) });
  try {
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 960, height: 600 });
    const list = window.getByRole('list', { name: 'Recent files' });
    await expect(list.getByRole('listitem')).toHaveCount(
      recentFilePaths.length
    );
    const scrollTop = await list.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
      return element.scrollTop;
    });
    expect(scrollTop).toBeGreaterThan(0);
    expect(
      await window
        .getByRole('main')
        .evaluate((element) => element.scrollHeight === element.clientHeight)
    ).toBe(true);
    await expect(
      window.getByRole('heading', { name: 'Recent files' })
    ).toBeInViewport();
  } finally {
    await app.close();
  }
});

test('reopens recent files and keeps missing entries across restarts', async () => {
  const userDataDir = await createUserDataDir();
  const mediaDir = await createTempDir('welcome');
  const first = join(mediaDir, 'first.mp4');
  const second = join(mediaDir, 'second.mp4');
  await Promise.all(
    [first, second].map((path) => copyFile(assetPath('sample-h264.mp4'), path))
  );

  const app = await electron.launch({ args: launchArgs(userDataDir) });
  try {
    const window = await app.firstWindow();
    const closeFile = window.getByRole('button', { name: 'Close file' });
    const list = window.getByRole('list');
    await expect(window.getByText('No recent files.')).toBeVisible();
    await openFromPicker(app, window, first);
    await closeFile.click();
    await openFromPicker(app, window, second);
    await closeFile.click();

    const newest = list.getByRole('button').first();
    await expect(newest.getByText('1.', { exact: true })).toBeVisible();
    const fileName = newest.getByText('second.mp4', { exact: true });
    const filePath = newest.getByText(second, { exact: true });
    await expect(fileName).toBeVisible();
    await expect(filePath).toBeVisible();
    expect((await fileName.boundingBox())?.x).toBe(
      (await filePath.boundingBox())?.x
    );
    await expect(
      list.getByRole('button').nth(1).getByText('2.', { exact: true })
    ).toBeVisible();
    await list.getByRole('button', { name: /first\.mp4/ }).click();
    await expect(closeFile).toBeVisible();
    await closeFile.click();
    await expect(newest.getByText('first.mp4', { exact: true })).toBeVisible();
    await expect(newest.getByText('1.', { exact: true })).toBeVisible();
    await expect(list.getByRole('button')).toHaveCount(2);
  } finally {
    await app.close();
  }

  await unlink(first);
  const restarted = await electron.launch({ args: launchArgs(userDataDir) });
  try {
    const window = await restarted.firstWindow();
    const list = window.getByRole('list');
    const firstRow = list.getByRole('button', { name: /first\.mp4/ });
    await expect(firstRow).toBeDisabled();
    await expect(firstRow).toHaveCSS('text-decoration-line', 'line-through');
    await expect(firstRow).toHaveCSS('opacity', '0.5');
    await expect(
      list.getByRole('button', { name: /second\.mp4/ })
    ).toBeEnabled();

    const screens = window.getByRole('navigation', { name: 'Screens' });
    await screens.getByRole('button', { name: 'Settings' }).click();
    const limit = window.getByRole('textbox', { name: 'Recent files' });
    await expect(limit).toHaveValue('10');
    await limit.fill('1');
    await limit.fill('11');
    await limit.press('Enter');
    await screens.getByRole('button', { name: 'Workspace' }).click();
    await expect(list.getByRole('button')).toHaveCount(2);

    await screens.getByRole('button', { name: 'Settings' }).click();
    await limit.fill('1');
    await screens.getByRole('button', { name: 'Workspace' }).click();
    await expect(list.getByRole('button')).toHaveCount(1);
    await expect(firstRow).toBeVisible();
  } finally {
    await restarted.close();
  }
});
