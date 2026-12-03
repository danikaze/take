import { showPathFolder } from '@renderer/api';

import { log } from './logs';

/** Opens the directory for an absolute path, logging any OS error. */
export function openPathFolder(path: string): void {
  void showPathFolder(path).catch((error: unknown) => {
    log.warn('Could not open the folder for path:', path, error);
  });
}
