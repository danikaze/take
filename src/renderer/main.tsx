import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { loadSettings } from '@renderer/state/settings';

import App from './app';
import { AppConstantsProvider } from './shared/app-constants';

import './assets/main.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

// The settings load BEFORE the first render (see `state/settings.ts`): the
// stored theme class and layout are then in place for the very first paint
// — one fast IPC round trip, well within the window's own ready-to-show.
await loadSettings();

createRoot(rootElement).render(
  <StrictMode>
    <AppConstantsProvider>
      <App />
    </AppConstantsProvider>
  </StrictMode>
);
