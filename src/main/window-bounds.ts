import { isDeepStrictEqual } from 'node:util';

import { screen } from 'electron';
import type { BrowserWindow, Rectangle } from 'electron';

import { log } from '@main/logs';
import { readWindowBounds, writeWindowBounds } from '@main/settings';
import { WINDOW_MIN_HEIGHT, WINDOW_MIN_WIDTH } from '@shared/constants';

/**
 * Reads the saved size and restores the position if the window intersects a
 * connected display's usable area.
 *
 * @returns Bounds to override the window's default placement and size.
 */
export function restoreWindowBounds(): Partial<Rectangle> {
  try {
    const bounds = readWindowBounds();
    if (!bounds) return {};

    const { x, y, width, height } = bounds;
    if (
      !Number.isSafeInteger(width) ||
      !Number.isSafeInteger(height) ||
      width <= 0 ||
      height <= 0
    ) {
      return {};
    }

    const size = {
      width: Math.max(width, WINDOW_MIN_WIDTH),
      height: Math.max(height, WINDOW_MIN_HEIGHT),
    };
    const isVisible =
      Number.isSafeInteger(x) &&
      Number.isSafeInteger(y) &&
      screen
        .getAllDisplays()
        .some(
          ({ workArea }) =>
            x < workArea.x + workArea.width &&
            x + width > workArea.x &&
            y < workArea.y + workArea.height &&
            y + height > workArea.y
        );
    return isVisible ? { x, y, ...size } : size;
  } catch (error) {
    log.warn('Failed to restore the window bounds:', error);
    return {};
  }
}

/**
 * Updates the saved normal bounds during moves and resizes.
 *
 * @param window - The app window to track.
 * @returns A function to capture the current bounds before the window closes.
 */
export function trackWindowBounds(window: BrowserWindow): () => void {
  let lastSaved: Rectangle | undefined;

  const save = () => {
    try {
      const bounds = window.getNormalBounds();
      if (isDeepStrictEqual(bounds, lastSaved)) return;
      writeWindowBounds(bounds);
      lastSaved = bounds;
    } catch (error) {
      log.warn('Failed to save the window bounds:', error);
    }
  };
  window.on('move', save);
  window.on('resize', save);
  return save;
}
