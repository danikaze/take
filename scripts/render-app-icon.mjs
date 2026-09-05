/**
 * Renders the OS app icon — `resources/icon.png`, 1024×1024 — from the master
 * artwork `src/renderer/assets/app-icon.svg`, laid out on the macOS icon
 * grid: the tile fills 824 of the 1024 px and the rest is transparent margin,
 * so the dock shows it at the same size as every other app (Windows and
 * Linux accept the same PNG). electron-builder derives the `.icns`/`.ico`
 * from it (`icon` in electron-builder.yml) and the main process imports it
 * for the Linux window icon and the dev-mode macOS dock icon.
 *
 * Runs INSIDE Electron — a hidden window rasterizes the SVG through a
 * `<canvas>` — so it needs no image tooling beyond what `npm install` already
 * provides:
 *
 *   npm run icon:render
 *
 * `ELECTRON_RUN_AS_NODE` must NOT be set: it turns the Electron binary into
 * plain Node, where `electron` exports only the binary's path.
 */
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import electron from 'electron';

const CANVAS_SIZE = 1024;
const TILE_SIZE = 824;

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = resolve(root, 'src/renderer/assets/app-icon.svg');
const TARGET = resolve(root, 'resources/icon.png');

const { app, BrowserWindow } = electron;
if (!app) {
  throw new Error(
    'Run inside Electron — `npm run icon:render` — with ELECTRON_RUN_AS_NODE unset.'
  );
}

/**
 * The browser-side script: draws the SVG (as a data URL) centered on a
 * transparent canvas and resolves to the canvas' PNG data URL.
 */
const rasterize = (svgDataUrl) => `
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = ${CANVAS_SIZE};
      canvas.height = ${CANVAS_SIZE};
      const offset = (${CANVAS_SIZE} - ${TILE_SIZE}) / 2;
      canvas
        .getContext('2d')
        .drawImage(image, offset, offset, ${TILE_SIZE}, ${TILE_SIZE});
      resolve(canvas.toDataURL('image/png'));
    };
    image.onerror = () => reject(new Error('The SVG failed to load'));
    image.src = ${JSON.stringify(svgDataUrl)};
  })
`;

async function render() {
  const svg = readFileSync(SOURCE, 'utf8');
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const window = new BrowserWindow({ show: false });
  await window.loadURL('about:blank');
  const pngDataUrl = await window.webContents.executeJavaScript(
    rasterize(svgDataUrl)
  );
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, Buffer.from(pngDataUrl.split(',')[1], 'base64'));
  console.log(
    `Rendered ${TARGET} (${CANVAS_SIZE}×${CANVAS_SIZE}, tile ${TILE_SIZE} px)`
  );
}

app
  .whenReady()
  .then(render)
  .then(
    () => app.exit(0),
    (error) => {
      console.error(error);
      app.exit(1);
    }
  );
