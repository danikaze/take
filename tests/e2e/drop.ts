import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { JSHandle, Locator } from '@playwright/test';

/**
 * Builds, in the page, a `DataTransfer` carrying one `File` with the given
 * bytes — the payload of a synthetic drag/drop (see {@link dropBytes}).
 * `File`/`DataTransfer` are DOM-only globals, unavailable under the node
 * tsconfig — the callback only ever runs in the (browser) page, so a loose
 * structural cast on `globalThis` stands in for the DOM lib type.
 *
 * @param target - Any element of the page (only its page matters).
 * @param base64 - The file's content, base64-encoded.
 * @param name - The file name (its extension is what the drop gate checks).
 * @param mime - The `File`'s MIME type.
 * @returns A handle to the `DataTransfer`, for `dispatchEvent` options.
 */
export async function createFileDataTransfer(
  target: Locator,
  base64: string,
  name: string,
  mime: string
): Promise<JSHandle> {
  return target.evaluateHandle(
    (_element, { base64, name, mime }) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const file = new File([bytes], name, { type: mime });
      const browserGlobal = globalThis as unknown as {
        DataTransfer: new () => { items: { add: (file: File) => void } };
      };
      const dt = new browserGlobal.DataTransfer();
      dt.items.add(file);
      return dt;
    },
    { base64, name, mime }
  );
}

/**
 * Drops bytes onto `target` as a browser `File` — the same browser-native
 * path a user dragging a real file in takes, no ffmpeg/IPC involved (see
 * `openMedia` in `state/workspace.ts`). Fires `dragenter` first, then
 * `drop`, like a real drag. `target` may be any element INSIDE a drop target
 * (the events bubble) — the empty state's drop zone text, or a panel heading
 * of the loaded workspace.
 *
 * @param target - Where to drop.
 * @param base64 - The file's content, base64-encoded.
 * @param name - The file name (its extension is what the drop gate checks).
 * @param mime - The `File`'s MIME type.
 */
export async function dropBytes(
  target: Locator,
  base64: string,
  name: string,
  mime: string
): Promise<void> {
  await target.waitFor({ state: 'visible' });
  const dataTransfer = await createFileDataTransfer(target, base64, name, mime);
  await target.dispatchEvent('dragenter', { dataTransfer });
  await target.dispatchEvent('drop', { dataTransfer });
}

/**
 * Drops a real fixture file from `tests/assets` onto `target` — see
 * {@link dropBytes}.
 *
 * @param target - Where to drop.
 * @param fileName - The fixture's file name in `tests/assets`.
 * @param mime - The `File`'s MIME type.
 */
export async function dropAsset(
  target: Locator,
  fileName: string,
  mime: string
): Promise<void> {
  const buffer = await readFile(path.join(__dirname, '..', 'assets', fileName));
  await dropBytes(target, buffer.toString('base64'), fileName, mime);
}
