import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { openFromPicker } from './dialogs';
import { assetPath } from './drop';
import { createUserDataDir, launchArgs } from './launch';

async function openShortcuts(window: Page): Promise<void> {
  await window
    .getByRole('navigation', { name: 'Screens' })
    .getByRole('button', { name: 'Settings' })
    .click();
  await window
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'Shortcuts' })
    .click();
}

test('dispatches playback shortcuts and persists edited and disabled bindings', async () => {
  const args = launchArgs(await createUserDataDir());
  const app = await electron.launch({ args });
  try {
    const window = await app.firstWindow();
    await window.addInitScript(() => {
      Object.defineProperty(globalThis.navigator, 'keyboard', {
        value: {
          getLayoutMap: async () =>
            new Map([
              ['Digit1', '1'],
              ['BracketLeft', '['],
            ]),
        },
      });
    });
    await window.reload();
    await openFromPicker(app, window, assetPath('sample-h264.mp4'));
    const video = window.locator('video');
    const paused = () =>
      video.evaluate(
        (element) => (element as unknown as { paused: boolean }).paused
      );
    const time = () =>
      video.evaluate(
        (element) => (element as unknown as { currentTime: number }).currentTime
      );

    await expect(
      window.getByText(/00:00:00\.000 \/ 00:00:06\.\d{3}/)
    ).toBeVisible();
    await window.getByRole('heading', { name: 'Preview' }).click();
    await window.keyboard.press('Space');
    await expect.poll(paused).toBe(false);
    await window.keyboard.press('Space');
    await expect.poll(paused).toBe(true);
    await window.keyboard.press('End');
    await expect.poll(time).toBeGreaterThan(5.9);
    await window.keyboard.press('Home');
    await expect.poll(time).toBe(0);
    await window.keyboard.press('ArrowRight');
    await expect.poll(time).toBeCloseTo(5, 1);
    await window.keyboard.press('ArrowLeft');
    await expect.poll(time).toBe(0);
    await window.keyboard.press('ControlOrMeta+ArrowRight');
    await expect.poll(time).toBeGreaterThan(5.9);
    await window.keyboard.press('ControlOrMeta+ArrowLeft');
    await expect.poll(time).toBe(0);
    await window.keyboard.press('Alt+ArrowRight');
    await expect.poll(time).toBeGreaterThan(0);
    await window.keyboard.press('Alt+ArrowLeft');
    await expect.poll(time).toBeCloseTo(0, 1);
    const volume = () =>
      video.evaluate(
        (element) => (element as unknown as { volume: number }).volume
      );
    await window.keyboard.press('ArrowUp');
    await expect.poll(volume).toBeCloseTo(0.85, 2);
    await window.keyboard.press('ArrowDown');
    await expect.poll(volume).toBeCloseTo(0.8, 2);
    await window.keyboard.press('M');
    await expect(window.getByRole('button', { name: 'Unmute' })).toBeVisible();
    await window.keyboard.press('M');
    await expect(window.getByRole('button', { name: 'Mute' })).toBeVisible();

    await window.keyboard.press('2');
    await expect(window.getByRole('heading', { name: 'Jobs' })).toBeVisible();
    await window.keyboard.press('End');
    await window.keyboard.press('1');
    await expect.poll(time).toBe(0);

    await openShortcuts(window);
    const shortcutTable = window.getByRole('table', {
      name: 'Keyboard shortcuts',
    });
    await expect(
      shortcutTable.getByRole('columnheader', { name: 'Command' })
    ).toHaveCSS('position', 'sticky');
    await expect(
      shortcutTable.getByRole('columnheader', { name: 'Key' })
    ).toHaveCSS('position', 'sticky');
    const commandFilter = window.getByPlaceholder('Filter commands…');
    const groupNames = [
      'Global operations',
      'Screen selection',
      'Workspace panels',
      'Playback',
      'Track selection',
      'Timeline',
      'Subtitle editing',
    ];
    await expect(shortcutTable.locator('th[scope="rowgroup"]')).toHaveText(
      groupNames
    );
    await commandFilter.fill('Snap cues');
    await expect(shortcutTable.locator('th[scope="rowgroup"]')).toHaveText([
      'Timeline',
    ]);
    await expect(
      shortcutTable.getByRole('button', { name: 'Toggle Snap cues: G' })
    ).toBeVisible();
    await commandFilter.fill('Screen selection');
    await expect(shortcutTable.locator('th[scope="rowgroup"]')).toHaveText([
      'Screen selection',
    ]);
    await expect(shortcutTable.locator('th[scope="row"]')).toHaveCount(5);
    await commandFilter.fill('VOLUME');
    await expect(shortcutTable.locator('th[scope="row"]')).toHaveCount(2);
    await commandFilter.fill('sPaCe');
    await expect(
      shortcutTable.getByRole('rowheader', { name: 'Play/pause', exact: true })
    ).toBeVisible();
    await commandFilter.clear();
    await window.getByRole('button', { name: 'Play/pause: Space' }).click();
    await expect(
      window.getByText('Press a key…', { exact: true })
    ).toBeVisible();
    const filter = window.getByRole('searchbox');
    await filter.press('2');
    await expect(filter).toHaveValue('2');
    await expect(shortcutTable).toBeVisible();
    await filter.clear();
    const playBinding = window.getByRole('button', {
      name: 'Play/pause: Space',
    });
    await filter.click();
    await expect(playBinding).toBeVisible();
    await playBinding.click();
    await window.keyboard.press('K');
    await window.keyboard.press('Escape');
    await expect(playBinding).toBeVisible();
    await playBinding.click();
    await window.keyboard.press('Tab');
    await expect(
      window.getByRole('button', {
        name: 'Play/pause: Tab, listening for a shortcut',
      })
    ).toBeFocused();
    await window.getByRole('button', { name: 'Jump back: Left' }).click();
    await window.keyboard.press('ArrowRight');
    await expect(
      window.getByRole('img', { name: 'Key already assigned to Jump forward' })
    ).toBeVisible();
    await filter.click();
    await expect(
      window.getByRole('button', { name: 'Jump back: Left' })
    ).toBeVisible();
    const jumpBackRow = shortcutTable.getByRole('row').filter({
      has: window.getByRole('rowheader', {
        name: 'Jump back',
        exact: true,
      }),
    });
    const assignedHeight = (await jumpBackRow.boundingBox())!.height;
    await window
      .getByRole('button', { name: 'Clear Jump back shortcut' })
      .click();
    await expect(
      window.getByRole('button', { name: 'Jump back: Unassigned' })
    ).toBeVisible();
    await expect
      .poll(async () => (await jumpBackRow.boundingBox())!.height)
      .toBe(assignedHeight);
    await window.getByRole('button', { name: 'Jump forward: Right' }).click();
    await window.keyboard.press('Shift+Digit1');
    const shiftedBinding = window.getByRole('button', {
      name: 'Jump forward: Shift + 1, listening for a shortcut',
    });
    await expect(shiftedBinding).toBeVisible();
    await expect(shiftedBinding).toHaveText(/Shift\s*\+\s*1/);
    await filter.click();
    await window.getByRole('button', { name: 'Go to beginning: Home' }).click();
    await window.keyboard.press('Shift+BracketLeft');
    await expect(
      window.getByRole('button', {
        name: 'Go to beginning: Shift + [, listening for a shortcut',
      })
    ).toBeVisible();
    await filter.click();
    await filter.fill('TAB');
    await expect(
      window.getByRole('button', { name: 'Play/pause: Tab' })
    ).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Go to end: End' })
    ).toHaveCount(0);

    await window
      .getByRole('navigation', { name: 'Screens' })
      .getByRole('button', { name: 'Workspace' })
      .click();
    await window.getByRole('heading', { name: 'Preview' }).click();
    await window.keyboard.press('Shift+Digit1');
    await expect.poll(time).toBeCloseTo(5, 1);
    // The same physical key must still trigger the saved command if the
    // layout map has no entry and the key now produces a different symbol.
    await window.evaluate(async () => {
      const browser = globalThis as unknown as {
        navigator: {
          keyboard: { getLayoutMap(): Promise<Map<string, string>> };
        };
        dispatchEvent(event: Event): boolean;
      };
      browser.navigator.keyboard.getLayoutMap = async () => new Map();
      browser.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    });
    const keyboard = await window.context().newCDPSession(window);
    const shiftedKey = { code: 'BracketLeft', key: '^', modifiers: 8 };
    await keyboard.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      ...shiftedKey,
    });
    await keyboard.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      ...shiftedKey,
    });
    await expect.poll(time).toBe(0);
    await window.keyboard.press('Tab');
    await expect.poll(paused).toBe(false);
  } finally {
    await app.close();
  }

  const restarted = await electron.launch({ args });
  try {
    const window = await restarted.firstWindow();
    await openShortcuts(window);
    await expect(
      window.getByRole('button', { name: 'Play/pause: Tab' })
    ).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Jump back: Unassigned' })
    ).toBeVisible();
    await window.getByRole('button', { name: 'Play/pause: Tab' }).click();
    await window.keyboard.press('K');
    await window.getByRole('button', { name: 'Reset to defaults' }).click();
    await expect(
      window.getByRole('button', { name: 'Play/pause: Space' })
    ).toBeVisible();
    await expect(
      window.getByRole('button', { name: 'Jump back: Left' })
    ).toBeVisible();
  } finally {
    await restarted.close();
  }
});
