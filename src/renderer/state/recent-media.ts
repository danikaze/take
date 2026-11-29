import { useEffect, useState } from 'react';

import { listRecentMediaFiles } from '@renderer/api';
import type { RecentMediaFile } from '@shared/api';

import { log } from './logs';

/**
 * Checks the recent media paths when Welcome opens or the window regains focus.
 *
 * @returns The checked history, a loading state, or an error state.
 */
export function useRecentMediaFiles(): RecentMediaFile[] | 'loading' | 'error' {
  const [files, setFiles] = useState<RecentMediaFile[] | 'loading' | 'error'>(
    'loading'
  );

  useEffect(() => {
    let request = 0;
    const refresh = async (): Promise<void> => {
      const current = ++request;
      try {
        const files = await listRecentMediaFiles();
        if (current === request) {
          setFiles(files);
        }
      } catch (error) {
        if (current === request) {
          log.warn('Could not load recent files:', error);
          setFiles('error');
        }
      }
    };
    const onFocus = () => void refresh();
    void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      request += 1;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return files;
}
