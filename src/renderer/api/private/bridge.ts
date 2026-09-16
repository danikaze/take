import type { AppBridge } from '@shared/api';

/**
 * The preload bridge (`window.appApi`), guarded so calling the API before the
 * preload ran fails loudly instead of with an opaque `undefined` error.
 */
export function bridge(): AppBridge {
  if (!window.appApi) {
    throw new Error(
      'window.appApi is not available — was the preload script loaded?'
    );
  }
  return window.appApi;
}
