import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { _electron as electron, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { createUserDataDir, launchArgs } from './launch';

/**
 * Real-file fixtures (`tests/assets/`, also served to `PanelVideo`'s
 * `WithVideoElement` Storybook story via `.storybook/main.ts`'s
 * `staticDirs`) covering the containers/codecs the Preview panel's real
 * `<video>` element should decode with no ffmpeg/ffprobe involved — h264 in
 * both its MP4 home and the app's flagship MKV container, HEVC (browser
 * support elsewhere is inconsistent, but this Electron build decodes it —
 * see AGENTS.md roadmap 3.10), and the two codecs YouTube actually ships
 * (VP9, AV1).
 */
const VIDEO_FIXTURES = [
  { file: 'sample-h264.mp4', mime: 'video/mp4' },
  { file: 'sample-h264.mkv', mime: 'video/x-matroska' },
  { file: 'sample-h265.mp4', mime: 'video/mp4' },
  { file: 'sample-vp9.webm', mime: 'video/webm' },
  { file: 'sample-av1.webm', mime: 'video/webm' },
] as const;

/** The fixture the full transport-control test exercises. */
const PRIMARY_FIXTURE = VIDEO_FIXTURES[0];

/** Real duration of every fixture (all encoded from the same 6s source). */
const FIXTURE_DURATION_SECONDS = 6;

/**
 * Structural stand-in for `HTMLVideoElement`'s fields this file reads — the
 * node tsconfig has no DOM lib (see `app.spec.ts`'s `CaretInput` for the
 * same pattern), so a real `<video>` element read back via
 * `locator.evaluate` is cast through this instead of the DOM type.
 */
type VideoElementLike = {
  duration: number;
  currentTime: number;
  paused: boolean;
  volume: number;
  videoWidth: number;
};

/**
 * Drops bytes onto the Workspace's empty-state drop zone as a browser `File`
 * (via a synthetic `DataTransfer`) — the same browser-native path a user
 * dragging a real file in takes, no ffmpeg/IPC involved (see `loadRealMedia`
 * in `state/workspace.ts`).
 *
 * @param window - The app window.
 * @param base64 - The file's content, base64-encoded.
 * @param name - The file name (its extension is what the drop zone gates on).
 * @param mime - The `File`'s MIME type.
 */
async function dropBytes(
  window: Page,
  base64: string,
  name: string,
  mime: string
): Promise<void> {
  const dropZone = window.getByText('Drop a video here to start working');
  await dropZone.waitFor({ state: 'visible' });
  // `File`/`DataTransfer` are DOM-only globals, unavailable under the node
  // tsconfig — this callback only ever runs in the (browser) page, so a
  // loose structural cast on `globalThis` stands in for the DOM lib type.
  const dataTransfer = await window.evaluateHandle(
    ({ base64, name, mime }) => {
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
  await dropZone.dispatchEvent('drop', { dataTransfer });
}

/**
 * Drops a real fixture file (read from disk) onto the drop zone — see
 * {@link dropBytes}.
 *
 * @param window - The app window.
 * @param fixture - One of {@link VIDEO_FIXTURES}.
 */
async function dropFixture(
  window: Page,
  fixture: (typeof VIDEO_FIXTURES)[number]
): Promise<void> {
  const buffer = await readFile(
    path.join(__dirname, '..', 'assets', fixture.file)
  );
  await dropBytes(
    window,
    buffer.toString('base64'),
    fixture.file,
    fixture.mime
  );
}

test.describe('real <video> playback (no ffmpeg/ffprobe involved)', () => {
  test('drives play/pause, seek, frame-step and volume on a real element', async () => {
    const app = await electron.launch({
      args: launchArgs(await createUserDataDir()),
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });

    await dropFixture(window, PRIMARY_FIXTURE);
    await expect(
      window.getByRole('heading', { name: 'Preview' })
    ).toBeVisible();

    const video = window.locator('video');
    await expect(video).toBeAttached();
    // The Streams panel has nothing to show: no ffprobe ran for a real file.
    await expect(window.getByText('No streams match')).toBeVisible();

    // Real duration, reported by the element itself (`loadedmetadata`),
    // fills the timecode/seek-bar bound — not a stale/mock value.
    await expect(
      window.getByText(/00:00:00\.000 \/ 00:00:06\.\d{3}/)
    ).toBeVisible();
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).duration
        )
      )
      .toBeCloseTo(FIXTURE_DURATION_SECONDS, 1);

    const playButton = window.getByRole('button', { name: /^(Play|Pause)$/ });
    await playButton.click();
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).paused
        )
      )
      .toBe(false);
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).currentTime
        )
      )
      .toBeGreaterThan(0);

    await playButton.click();
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).paused
        )
      )
      .toBe(true);

    // Seeking (paused) moves the REAL element, not just the UI's timecode.
    const seekBar = window.getByRole('slider').first();
    const seekBox = await seekBar.boundingBox();
    if (!seekBox) throw new Error('seek bar has no layout box');
    await window.mouse.click(
      seekBox.x + seekBox.width / 2,
      seekBox.y + seekBox.height / 2
    );
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).currentTime
        )
      )
      .toBeGreaterThan(FIXTURE_DURATION_SECONDS / 2 - 1);

    // Frame-step must move by a SINGLE frame, not get swallowed by the
    // playing-drift tolerance (see AGENTS.md roadmap 3.10 — this regressed
    // once during development).
    const before = await video.evaluate(
      (element) => (element as unknown as VideoElementLike).currentTime
    );
    await window.getByRole('button', { name: 'Next frame' }).click();
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).currentTime
        )
      )
      .toBeGreaterThan(before);
    const after = await video.evaluate(
      (element) => (element as unknown as VideoElementLike).currentTime
    );
    expect(after - before).toBeLessThan(0.2);

    // Volume: the slider drives the real element's volume (0-100 → 0-1).
    const volumeBar = window.getByLabel('Volume');
    const volumeBox = await volumeBar.boundingBox();
    if (!volumeBox) throw new Error('volume bar has no layout box');
    await window.mouse.click(
      volumeBox.x + volumeBox.width * 0.2,
      volumeBox.y + volumeBox.height / 2
    );
    await expect
      .poll(() =>
        video.evaluate(
          (element) => (element as unknown as VideoElementLike).volume
        )
      )
      .toBeLessThan(0.7);

    await app.close();
  });

  for (const fixture of VIDEO_FIXTURES) {
    test(`decodes ${fixture.file}`, async () => {
      const app = await electron.launch({
        args: launchArgs(await createUserDataDir()),
      });
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 800 });

      await dropFixture(window, fixture);
      const video = window.locator('video');
      await expect(video).toBeAttached();

      // A container/codec the element can't decode never reaches
      // `loadedmetadata` (or fires `error` instead) — polling `duration`
      // catches both: it stays `NaN` until real decode succeeds.
      await expect
        .poll(
          () =>
            video.evaluate(
              (element) => (element as unknown as VideoElementLike).duration
            ),
          { message: `${fixture.file} never reported a real duration` }
        )
        .toBeCloseTo(FIXTURE_DURATION_SECONDS, 1);
      await expect
        .poll(() =>
          video.evaluate(
            (element) => (element as unknown as VideoElementLike).videoWidth
          )
        )
        .toBeGreaterThan(0);

      await app.close();
    });
  }
});

test.describe('rejecting non-video drops', () => {
  test('a non-video file is rejected with a dialog, never loaded', async () => {
    const app = await electron.launch({
      args: launchArgs(await createUserDataDir()),
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });

    // Content doesn't matter — the drop zone gates on the file's extension
    // (see `isVideoFileName`, `@shared/utils/video-file`), not its bytes.
    const garbage = Buffer.from([1, 2, 3, 4]).toString('base64');
    await dropBytes(window, garbage, 'vacation-photo.png', 'image/png');

    await expect(
      window.getByRole('heading', { name: 'Unsupported file' })
    ).toBeVisible();
    await expect(window.getByRole('dialog')).toContainText(
      'vacation-photo.png'
    );

    // Rejected — never flips into the "loaded" workspace.
    await expect(
      window.getByText('Drop a video here to start working')
    ).toBeVisible();
    await expect(window.getByRole('heading', { name: 'Preview' })).toHaveCount(
      0
    );
    await expect(window.locator('video')).toHaveCount(0);

    // Dismissing returns to normal, ready to accept another drop.
    await window.getByRole('button', { name: 'OK' }).click();
    await expect(window.getByRole('dialog')).toHaveCount(0);

    await app.close();
  });

  for (const [name, mime] of [
    ['archive.zip', 'application/zip'],
    ['document.pdf', 'application/pdf'],
  ] as const) {
    test(`rejects ${name}`, async () => {
      const app = await electron.launch({
        args: launchArgs(await createUserDataDir()),
      });
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 800 });

      await dropBytes(window, Buffer.from([1]).toString('base64'), name, mime);
      await expect(
        window.getByRole('heading', { name: 'Unsupported file' })
      ).toBeVisible();
      await expect(
        window.getByRole('heading', { name: 'Preview' })
      ).toHaveCount(0);

      await app.close();
    });
  }
});

test.describe('undecodable-but-correctly-extensioned file', () => {
  test('a corrupt .mp4 shows a playback-error dialog and closes the file', async () => {
    const app = await electron.launch({
      args: launchArgs(await createUserDataDir()),
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });

    // `corrupted.mp4` (tests/assets/) is a truncated copy of sample-h264.mp4
    // — a real container header with no playable data, so it passes the
    // drop zone's extension gate (`isVideoFileName` only checks the name)
    // but the `<video>` element itself can't decode it.
    const buffer = await readFile(
      path.join(__dirname, '..', 'assets', 'corrupted.mp4')
    );
    await dropBytes(
      window,
      buffer.toString('base64'),
      'corrupted.mp4',
      'video/mp4'
    );

    await expect(
      window.getByRole('heading', { name: 'Playback error' })
    ).toBeVisible({ timeout: 10_000 });
    await expect(window.getByRole('dialog')).toContainText('corrupted.mp4');

    // Dismissing (any way — OK here) closes the file: nothing plays, so
    // there's nothing to stay loaded for.
    await window.getByRole('button', { name: 'OK' }).click();
    await expect(window.getByRole('dialog')).toHaveCount(0);
    await expect(
      window.getByText('Drop a video here to start working')
    ).toBeVisible();
    await expect(window.locator('video')).toHaveCount(0);

    await app.close();
  });

  test("dismissing via the dialog's own close button also closes the file", async () => {
    const app = await electron.launch({
      args: launchArgs(await createUserDataDir()),
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });

    const buffer = await readFile(
      path.join(__dirname, '..', 'assets', 'corrupted.mp4')
    );
    await dropBytes(
      window,
      buffer.toString('base64'),
      'corrupted.mp4',
      'video/mp4'
    );
    await expect(
      window.getByRole('heading', { name: 'Playback error' })
    ).toBeVisible({ timeout: 10_000 });

    await window.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(window.getByRole('dialog')).toHaveCount(0);
    await expect(
      window.getByText('Drop a video here to start working')
    ).toBeVisible();

    await app.close();
  });
});
