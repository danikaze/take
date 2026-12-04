import { StrictMode } from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { createRoot } from 'react-dom/client';

import { loadAppUpdates } from '@renderer/state/app-updates';
import { loadFfmpegStatus } from '@renderer/state/ffmpeg';
import { loadJobs } from '@renderer/state/jobs';
import { loadLogs, log, logUncaughtErrors } from '@renderer/state/logs';
import { loadSettings } from '@renderer/state/settings';
import { restoreWorkspaceOnStartup } from '@renderer/state/workspace';

import App from './app';
import { AppConstantsProvider } from './shared/app-constants';

import './assets/main.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

// First, so nothing that goes wrong while booting goes unlogged: uncaught
// errors reach the application log (see `state/logs.ts`), and the log
// mirror the Logs screen shows starts — not awaited, the first paint
// doesn't depend on it.
logUncaughtErrors();
void loadLogs().catch((error: unknown) => {
  log.error('Failed to load the application log', error);
});

// The settings load BEFORE the first render (see `state/settings.ts`): the
// stored theme class and layout are then in place for the very first paint.
// The jobs mirror starts alongside (see `state/jobs.ts`: subscribe, then
// hydrate) so the nav-rail badge is right from the first paint too. Two
// fast IPC round trips, in parallel, well within the window's ready-to-show.
// A `loadJobs` failure is logged rather than awaited into this `Promise.all`
// unguarded: the jobs mirror starting late/empty shouldn't leave the whole
// app on a blank screen when settings — which the first paint actually
// depends on — loaded fine. The ffmpeg mirror (see `state/ffmpeg.ts`) is
// started here too but deliberately NOT awaited: its first answer waits for
// main's launch resolution (binary probes, maybe a login-shell lookup),
// and the status bar simply shows no warning until it lands.
void loadFfmpegStatus().catch((error: unknown) => {
  log.error('Failed to load the ffmpeg status', error);
});
void loadAppUpdates().catch((error: unknown) => {
  log.error('Failed to load Take update status', error);
});
await Promise.all([
  loadSettings().catch((error: unknown) => {
    log.error('Failed to load settings at startup', error);
  }),
  loadJobs().catch((error: unknown) => {
    log.error('Failed to load the initial job list', error);
  }),
]);
await restoreWorkspaceOnStartup().catch((error: unknown) => {
  log.error('Failed to restore the workspace at startup:', error);
});

createRoot(rootElement).render(
  <StrictMode>
    <AppConstantsProvider>
      {/* Keep one manager per window, including while a native file drag outlives a panel. */}
      <DndProvider backend={HTML5Backend} context={window}>
        <App />
      </DndProvider>
    </AppConstantsProvider>
  </StrictMode>
);
