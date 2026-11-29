import { _electron as electron, expect, test } from '@playwright/test';
import type { ElectronApplication, Page } from '@playwright/test';

import { isFfmpegReady } from '@shared/api';
import type { AppApi } from '@shared/api';

import { openFromPicker } from './dialogs';
import { assetPath, dropBytes } from './drop';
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
  'sample-h264.mp4',
  'sample-h264.mkv',
  'sample-h265.mp4',
  'sample-vp9.webm',
  'sample-av1.webm',
  // Two audio + three subtitle tracks and cover art (roadmap 5.6's probe
  // asset): the element must still play its h264/aac and ignore the rest.
  'sample-multitrack.mkv',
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
  muted: boolean;
  videoWidth: number;
};

/**
 * The Welcome drop target, which requires both media tools to be available.
 *
 * @param window - The app window.
 * @returns The drop zone's prompt text, inside the drop target.
 */
const dropZone = (window: Page) =>
  window.getByText('Drop a video here to start working');

/** Skips tests of the Welcome drop target when setup takes its place. */
async function requireDropZone(
  app: ElectronApplication,
  window: Page
): Promise<void> {
  const status = await window.evaluate(() => {
    const { appApi } = globalThis as unknown as { appApi: AppApi };
    return appApi.ffmpeg.getStatus();
  });
  if (!isFfmpegReady(status)) {
    await app.close();
    test.skip(true, 'The Welcome drop area requires ffmpeg and ffprobe');
  }
}

test.describe('real <video> playback (no ffmpeg/ffprobe involved)', () => {
  test('drives play/pause, seek, frame-step and volume on a real element', async () => {
    const app = await electron.launch({
      args: launchArgs(await createUserDataDir()),
    });
    const window = await app.firstWindow();
    await window.setViewportSize({ width: 1280, height: 800 });

    // Main serves the open file through the app's own `take-media://`
    // protocol; the element must seek through PARTIAL responses (206), or a
    // long file would be read whole on every seek. Watched over CDP, since
    // the request never surfaces in the page.
    const cdp = await window.context().newCDPSession(window);
    await cdp.send('Network.enable');
    const mediaStatuses: number[] = [];
    cdp.on('Network.responseReceived', ({ response }) => {
      if (!response.url.startsWith('take-media://')) return;
      mediaStatuses.push(response.status);
    });

    await openFromPicker(app, window, assetPath(PRIMARY_FIXTURE));
    await expect(
      window.getByRole('heading', { name: 'Preview' })
    ).toBeVisible();

    const video = window.locator('video');
    await expect(video).toBeAttached();
    await expect(video).toHaveAttribute('src', /^take-media:\/\/file\//);
    // The element plays whether or not ffprobe resolves on this machine (the
    // Streams panel's rows are `media-probe.spec.ts`'s business).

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
    expect(mediaStatuses).toContain(206);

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
    const readMuted = () =>
      video.evaluate(
        (element) => (element as unknown as VideoElementLike).muted
      );
    const initialVolume = await volumeBar.inputValue();
    await window.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect.poll(readMuted).toBe(true);
    await expect(volumeBar).toHaveValue(initialVolume);

    await window.mouse.click(
      volumeBox.x + volumeBox.width * 0.2,
      volumeBox.y + volumeBox.height / 2
    );
    await expect.poll(readMuted).toBe(false);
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
    test(`decodes ${fixture}`, async () => {
      const app = await electron.launch({
        args: launchArgs(await createUserDataDir()),
      });
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1280, height: 800 });

      await openFromPicker(app, window, assetPath(fixture));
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
          { message: `${fixture} never reported a real duration` }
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
    await requireDropZone(app, window);
    await window.setViewportSize({ width: 1280, height: 800 });

    // Content doesn't matter — the drop zone gates on the file's extension
    // (see `isVideoFileName`, `@shared/utils/video-file`), not its bytes.
    await dropBytes(
      dropZone(window),
      Buffer.from([1, 2, 3, 4]),
      'vacation-photo.png'
    );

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

  // Subtitle and audio files too: they're added as a stream only onto a
  // LOADED video (`jobs-run.spec.ts`) — with none, there's nothing to add to.
  for (const name of [
    'archive.zip',
    'document.pdf',
    'subtitles.srt',
    'soundtrack.mp3',
  ]) {
    test(`rejects ${name}`, async () => {
      const app = await electron.launch({
        args: launchArgs(await createUserDataDir()),
      });
      const window = await app.firstWindow();
      await requireDropZone(app, window);
      await window.setViewportSize({ width: 1280, height: 800 });

      await dropBytes(dropZone(window), Buffer.from([1]), name);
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
    // with a real container header and no playable data.
    await openFromPicker(app, window, assetPath('corrupted.mp4'));

    await expect(
      window.getByRole('heading', { name: 'Playback error' })
    ).toBeVisible({ timeout: 10_000 });
    await expect(window.getByRole('dialog')).toContainText('corrupted.mp4');

    // Dismissing (any way — OK here) closes the file: nothing plays, so
    // there's nothing to stay loaded for.
    await window.getByRole('button', { name: 'OK' }).click();
    await expect(window.getByRole('dialog')).toHaveCount(0);
    await expect(
      window.getByRole('heading', { name: 'Recent files' })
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

    await openFromPicker(app, window, assetPath('corrupted.mp4'));
    await expect(
      window.getByRole('heading', { name: 'Playback error' })
    ).toBeVisible({ timeout: 10_000 });

    await window.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(window.getByRole('dialog')).toHaveCount(0);
    await expect(
      window.getByRole('heading', { name: 'Recent files' })
    ).toBeVisible();

    await app.close();
  });
});
