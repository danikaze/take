import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { JSHandle, Locator } from '@playwright/test';

import { createTempDir } from './temp-dir';

/**
 * Structural stand-ins for the DOM globals the page-side callbacks below
 * touch — the node tsconfig has no DOM lib, and the callbacks only ever run
 * in the (browser) page, so loose casts on `globalThis` stand in for the
 * real types (see `app.spec.ts`'s `CaretInput` for the same pattern).
 */
type FileInputLike = {
  type: string;
  hidden: boolean;
  files: ArrayLike<File>;
  setAttribute(name: string, value: string): void;
  remove(): void;
};
type DataTransferLike = { items: { add(file: File): void } };
type DocumentLike = {
  createElement(tag: 'input'): FileInputLike;
  body: { append(node: FileInputLike): void };
};

/** Marks the throwaway file input {@link createFileDataTransfer} plants in the page. */
const DROP_SOURCE_ATTRIBUTE = 'data-e2e-drop-source';

/**
 * Absolute path of a fixture in `tests/assets`.
 *
 * @param fileName - The fixture's file name.
 * @returns Its absolute path.
 */
export function assetPath(fileName: string): string {
  return path.join(__dirname, '..', 'assets', fileName);
}

/**
 * Builds, in the page, a `DataTransfer` carrying the file at `filePath` as
 * a `File` BACKED BY THAT PATH — what a real OS drag-and-drop delivers, and
 * what the preload's `getPathForFile` resolves so the app can open the file
 * by path (roadmap 5.9); a `File` built in memory by script has no path and
 * is rejected as unopenable. The only route to such a `File` from a test is
 * a hidden `<input type="file">` filled through Playwright's
 * `setInputFiles` (the browser attaches the real path), whose `files` are
 * moved into a script-made `DataTransfer` for `dispatchEvent`.
 *
 * @param target - Any element of the page (only its page matters).
 * @param filePath - Absolute path or ordered paths to carry.
 * @returns A handle to the `DataTransfer`, for `dispatchEvent` options.
 */
export async function createFileDataTransfer(
  target: Locator,
  filePath: string | string[]
): Promise<JSHandle> {
  const page = target.page();
  await page.evaluate((attribute) => {
    const { document } = globalThis as unknown as { document: DocumentLike };
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('multiple', '');
    input.hidden = true;
    input.setAttribute(attribute, '');
    document.body.append(input);
  }, DROP_SOURCE_ATTRIBUTE);
  const input = page.locator(`input[${DROP_SOURCE_ATTRIBUTE}]`);
  await input.setInputFiles(filePath);
  return input.evaluateHandle((element) => {
    const { DataTransfer } = globalThis as unknown as {
      DataTransfer: new () => DataTransferLike;
    };
    const source = element as unknown as FileInputLike;
    const dataTransfer = new DataTransfer();
    for (const file of Array.from(source.files)) dataTransfer.items.add(file);
    source.remove();
    return dataTransfer;
  });
}

/**
 * Drops the file at `filePath` onto `target` as a browser `File` backed by
 * that path — the same path a user dragging a real file in takes (see
 * `openDroppedFile` in `state/workspace.ts`). Fires `dragenter` first, then
 * `drop`, like a real drag. `target` may be any element INSIDE a drop target
 * (the events bubble) — the empty state's drop zone text, or a panel heading
 * of the loaded workspace.
 *
 * @param target - Where to drop.
 * @param filePath - Absolute path or ordered paths to drop.
 */
export async function dropFile(
  target: Locator,
  filePath: string | string[]
): Promise<void> {
  await target.waitFor({ state: 'visible' });
  const dataTransfer = await createFileDataTransfer(target, filePath);
  await target.dispatchEvent('dragenter', { dataTransfer });
  await target.dispatchEvent('drop', { dataTransfer });
}

/**
 * Drops a real fixture file from `tests/assets` onto `target` — see
 * {@link dropFile}.
 *
 * @param target - Where to drop.
 * @param fileName - The fixture's file name in `tests/assets`.
 */
export async function dropAsset(
  target: Locator,
  fileName: string
): Promise<void> {
  await dropFile(target, assetPath(fileName));
}

/**
 * Drops arbitrary bytes onto `target` under a chosen file name — written to
 * a fresh directory of the e2e temp folder first (`temp-dir.ts`), since a dropped
 * `File` must be backed by a real path (see {@link createFileDataTransfer}).
 * For the drop zone's extension gate, which reads only the name.
 *
 * @param target - Where to drop.
 * @param bytes - The file's content.
 * @param name - The file name (its extension is what the drop gate checks).
 */
export async function dropBytes(
  target: Locator,
  bytes: Uint8Array,
  name: string
): Promise<void> {
  const directory = await createTempDir('drop');
  const filePath = path.join(directory, name);
  await writeFile(filePath, bytes);
  await dropFile(target, filePath);
}
