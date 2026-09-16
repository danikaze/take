/// <reference types="vite/client" />
import type { AppBridge } from '@shared/api';

declare global {
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions -- must be an interface to merge with lib.dom.d.ts's global Window
  interface Window {
    /** Typed application API bridged by the preload script (methods + `events`). */
    appApi: AppBridge;
  }
}

export {};
