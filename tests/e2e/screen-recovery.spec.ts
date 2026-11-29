import { _electron as electron, expect, test } from '@playwright/test';

import { createUserDataDir, launchArgs } from './launch';

test('recovers a crashed screen and keeps the open workspace', async () => {
  const app = await electron.launch({
    args: launchArgs(await createUserDataDir()),
  });
  try {
    const page = await app.firstWindow();
    const nav = page.getByRole('navigation', { name: 'Screens' });
    const about = nav.getByRole('button', { name: 'About' });
    const main = page.getByRole('main');
    const error = main.getByRole('heading', {
      name: 'Something unexpected happened',
    });

    await page.getByRole('button', { name: 'Load demo file' }).click();
    await expect(
      page.getByRole('button', { name: 'Close file' })
    ).toBeVisible();

    // About reads the copyright year during render. Keep it broken through
    // React's error retries, then restore it before clicking Recover screen.
    const restoreDate = await page.evaluateHandle(() => {
      const original = Date.prototype.getFullYear;
      Date.prototype.getFullYear = () => {
        throw new Error('Test screen crash');
      };
      return () => {
        Date.prototype.getFullYear = original;
      };
    });
    await about.click();
    await expect(error).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(nav).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await restoreDate.evaluate((restore) => restore());
    await main.getByRole('button', { name: 'Recover screen' }).click();
    await expect(main.getByRole('heading', { name: 'Take' })).toBeVisible();

    const reportWindowError = () => {
      setTimeout(() => {
        throw new Error('Test uncaught renderer error');
      }, 0);
    };
    await page.evaluate(reportWindowError);
    await expect(error).toBeVisible();
    await about.click();
    await expect(main.getByRole('heading', { name: 'Take' })).toBeVisible();

    await page.evaluate(reportWindowError);
    await expect(error).toBeVisible();
    await nav.getByRole('button', { name: 'Workspace' }).click();
    await expect(main.getByRole('heading', { name: 'Streams' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Close file' })
    ).toBeVisible();
  } finally {
    await app.close();
  }
});
