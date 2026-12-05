import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';

import { createUserDataDir, launchArgs } from './launch';

test('restores the window size and position after relaunch', async () => {
  const userData = await createUserDataDir();
  const args = launchArgs(userData);
  const first = await electron.launch({ args });
  const savedBounds = await (async () => {
    try {
      const page = await first.firstWindow();
      const window = await first.browserWindow(page);
      const bounds = await window.evaluate((win) => {
        const { x, y } = win.getBounds();
        win.setBounds({ x: x + 20, y: y + 20, width: 980, height: 700 });
        return win.getBounds();
      });
      await expect
        .poll(async () =>
          JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8'))
        )
        .toMatchObject({ windowBounds: bounds });
      return bounds;
    } finally {
      await first.close();
    }
  })();

  const second = await electron.launch({ args });
  try {
    const window = await second.browserWindow(await second.firstWindow());
    expect(await window.evaluate((win) => win.getBounds())).toEqual(
      savedBounds
    );
  } finally {
    await second.close();
  }
});

test('places a saved off-screen window on a connected display', async () => {
  const size = { width: 980, height: 700 };
  const seed = { windowBounds: { x: -100_000, y: -100_000, ...size } };
  const userData = await createUserDataDir({ startupMode: 'welcome', ...seed });

  const app = await electron.launch({ args: launchArgs(userData) });
  try {
    const window = await app.browserWindow(await app.firstWindow());
    const bounds = await window.evaluate((win) => win.getBounds());
    expect(bounds).toMatchObject(size);
    const workAreas = await app.evaluate(({ screen }) =>
      screen.getAllDisplays().map(({ workArea }) => workArea)
    );
    expect(
      workAreas.some(
        ({ x, y, width, height }) =>
          bounds.x < x + width &&
          bounds.x + bounds.width > x &&
          bounds.y < y + height &&
          bounds.y + bounds.height > y
      )
    ).toBe(true);
  } finally {
    await app.close();
  }
});
