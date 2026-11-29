import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { Dialog } from '@renderer/components/ui/dialog';
import type { FfmpegInstallStep } from '@renderer/shared/ffmpeg-install-step';
import type { FfmpegBuild } from '@shared/api';

import {
  ChooseBuild,
  FetchingBuilds,
  InstallProgress,
  InstallResult,
  InstallStep,
} from './install-steps';

const STEPS = ['Fetching data', 'Version selection', 'Download', 'Result'];

type Props = {
  state: FfmpegInstallStep;
  currentVersion?: string;
  onClose: () => void;
  onInstall: (build: FfmpegBuild) => void;
  onCancel: () => void;
  onBack: () => void;
  onRefresh: () => void;
  existingActions?: ReactNode;
  installAndUse: boolean;
};

export const FfmpegInstallDialog: FC<Props> = ({
  state,
  currentVersion,
  onClose,
  onInstall,
  onCancel,
  onBack,
  onRefresh,
  existingActions,
  installAndUse,
}) => {
  let step: number;
  let content: ReactNode;
  switch (state.step) {
    case 'closed':
      return null;
    case 'fetching':
      step = 0;
      content = <FetchingBuilds existingActions={existingActions} />;
      break;
    case 'selection':
      step = 1;
      content = (
        <ChooseBuild
          catalog={state.catalog}
          selected={state.selected}
          currentVersion={currentVersion}
          onInstall={onInstall}
          existingActions={existingActions}
          installAndUse={installAndUse}
          onRefresh={onRefresh}
        />
      );
      break;
    case 'choosing-existing':
      step = 1;
      content = (
        <InstallStep>
          <p role="status">Select ffmpeg and ffprobe in the file picker.</p>
        </InstallStep>
      );
      break;
    case 'download':
      step = 2;
      content = (
        <InstallProgress
          progress={state.progress}
          cancelling={state.cancelling}
          onCancel={onCancel}
        />
      );
      break;
    case 'result':
      step = 3;
      content = (
        <InstallResult
          build={state.build}
          error={state.error}
          existingActions={existingActions}
          onRetry={onInstall}
          onBack={onBack}
          onClose={onClose}
        />
      );
      break;
    default:
      return state satisfies never;
  }

  return (
    <Dialog
      open
      title="Set up FFmpeg"
      className="flex h-[min(40rem,calc(100dvh-2rem))] max-w-3xl! flex-col overflow-hidden"
      onClose={onClose}
      hideCloseButton={
        state.step === 'download' || state.step === 'choosing-existing'
      }
    >
      <ol
        aria-label="Installation steps"
        className="relative mb-5 grid shrink-0 grid-cols-4 before:absolute before:inset-x-[12.5%] before:top-3 before:border-t before:border-line"
      >
        {STEPS.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? 'step' : undefined}
            className="relative flex flex-col items-center gap-1 text-center text-xs"
          >
            <span
              className={clsx(
                'grid size-6 place-items-center rounded-full border font-semibold',
                index <= step
                  ? 'border-accent bg-accent text-white'
                  : 'border-line bg-panel text-ink-soft'
              )}
            >
              {index + 1}
            </span>
            <span
              className={index === step ? 'font-semibold' : 'text-ink-soft'}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>
      {content}
    </Dialog>
  );
};
