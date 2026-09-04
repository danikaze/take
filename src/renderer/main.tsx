import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './app';
import { AppConstantsProvider } from './shared/app-constants';

import './assets/main.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <AppConstantsProvider>
      <App />
    </AppConstantsProvider>
  </StrictMode>
);
