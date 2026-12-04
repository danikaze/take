import { useState } from 'react';
import type { FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { AboutIcon, RetryIcon } from '@renderer/components/ui/icons';
import { Spinner } from '@renderer/components/ui/spinner';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { useAppConstants } from '@renderer/shared/app-constants';
import {
  checkForAppUpdates,
  downloadAppUpdate,
  restartForAppUpdate,
  useAppUpdateStatus,
} from '@renderer/state/app-updates';

export const AppUpdateControls: FC = () => {
  const status = useAppUpdateStatus();
  const { productName } = useAppConstants();
  const [actionError, setActionError] = useState('');

  const available = status.state === 'available';
  const ready = status.state === 'ready';
  const checking = status.state === 'checking';
  const message = {
    idle: '',
    checking: '',
    current: '',
    available: available ? status.message : undefined,
    manual: '',
    downloading: 'Downloading update…',
    ready:
      ready && status.waitingForJobs
        ? 'Wait for active jobs to finish before restarting.'
        : 'Update ready to install.',
    restarting: 'Preparing to restart…',
    error: status.state === 'error' ? status.message : '',
  }[status.state];

  async function act(action: () => Promise<void>) {
    setActionError('');
    try {
      await action();
    } catch {
      setActionError('Could not complete the update action.');
    }
  }

  return (
    <div className="mt-4">
      <div role="status" className="text-xs text-ink-soft">
        {status.state === 'idle' && (
          <div className="flex items-center justify-center gap-1.5">
            <span>No update check this session</span>
            <Tooltip content="Check for updates">
              <Button
                variant="ghost"
                size="sm"
                square
                ariaLabel="Check for updates"
                onClick={() => void act(checkForAppUpdates)}
              >
                <RetryIcon size={15} />
              </Button>
            </Tooltip>
          </div>
        )}
        {checking && (
          <p className="flex items-center justify-center gap-1.5">
            <Spinner size={12} /> Checking for updates...
          </p>
        )}
        {status.state === 'current' && (
          <p>
            <strong className="font-bold text-ink">{productName}</strong> is up
            to date
          </p>
        )}
        {'version' in status && (
          <p className="flex items-center justify-center gap-1.5 text-ink">
            <AboutIcon size={17} /> A new version v{status.version} is available
          </p>
        )}
        {(actionError || message) && (
          <p className="mt-1">{actionError || message}</p>
        )}
      </div>
      {(available || ready || status.state === 'manual') && (
        <div className="mt-2 flex justify-center">
          {(available || ready) && (
            <Button
              size="sm"
              onClick={() =>
                void act(ready ? restartForAppUpdate : downloadAppUpdate)
              }
            >
              {ready ? 'Restart to update' : 'Download update'}
            </Button>
          )}
          {status.state === 'manual' && (
            <a
              href={status.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-line bg-panel px-2 py-0.5 text-xs text-ink hover:border-ink-soft"
            >
              {status.directDownload
                ? 'Download update'
                : 'Open release downloads'}
            </a>
          )}
        </div>
      )}
    </div>
  );
};
