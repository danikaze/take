import { useEffect, useState } from 'react';
import type { FC, ReactNode } from 'react';

import { AppNavBar } from '@renderer/components/shared/app-nav-bar';
import { AppStatusBar } from '@renderer/components/shared/app-status-bar';
import type { AppStatusBarProps } from '@renderer/components/shared/app-status-bar';
import { AppTopBar } from '@renderer/components/shared/app-top-bar';
import { DiscardChangesDialog } from '@renderer/components/shared/discard-changes-dialog';
import { FfmpegInstallDialog } from '@renderer/components/shared/ffmpeg-install-dialog';
import { OpenMediaErrorDialog } from '@renderer/components/shared/open-media-error-dialog';
import { Button } from '@renderer/components/ui/button';
import { Dialog } from '@renderer/components/ui/dialog';
import { ScreenErrorBoundary } from '@renderer/screen-error-boundary';
import { AboutScreen } from '@renderer/screens/about-screen';
import { JobsScreen } from '@renderer/screens/jobs-screen';
import { LogsScreen } from '@renderer/screens/logs-screen';
import { SettingsScreen } from '@renderer/screens/settings-screen';
import { WelcomeScreen } from '@renderer/screens/welcome-screen';
import { WorkspaceScreen } from '@renderer/screens/workspace-screen';
import { useAppConstants } from '@renderer/shared/app-constants';
import { ShortcutManager } from '@renderer/shortcut-manager';
import { useAppInfo } from '@renderer/state/app-info';
import { useAppUpdateStatus } from '@renderer/state/app-updates';
import {
  useActiveFfmpegUpdate,
  useFfmpegAvailability,
  useFfmpegResolution,
  useFfmpegStatus,
} from '@renderer/state/ffmpeg';
import {
  backToFfmpegSelection,
  cancelInstall,
  chooseExistingFfmpeg,
  closeFfmpegInstaller,
  installFfmpeg,
  openFfmpegInstaller,
  openFfmpegManager,
  refreshFfmpegBuilds,
  useFfmpegInstallStep,
  useInstallAndUse,
  selectInstalledFfmpeg,
} from '@renderer/state/ffmpeg-install';
import { useJobsBadgeCount, useJobsSummary } from '@renderer/state/jobs';
import { useNavigation } from '@renderer/state/navigation';
import type { ScreenName } from '@renderer/state/navigation';
import { useThemeClass } from '@renderer/state/settings';
import {
  showMediaFolder,
  useLoadedMedia,
  useMediaOpenFailure,
  usePendingMediaRequest,
} from '@renderer/state/workspace';
import { BINARY_NAMES, isFfmpegReady } from '@shared/api';
import { fileBaseName } from '@shared/utils/file-path';
import { formatFfmpegWarning, formatJobsStatus } from '@shared/utils/format';

/**
 * Views that do not depend on which media file is open.
 */
const SCREEN_VIEWS: Record<Exclude<ScreenName, 'workspace'>, ReactNode> = {
  jobs: <JobsScreen />,
  settings: <SettingsScreen />,
  logs: <LogsScreen />,
  about: <AboutScreen />,
};

/**
 * The app shell: top bar (loaded-file chip, Open media…), nav rail, status
 * bar, and the active screen between them. Screen switching is the
 * navigation atom (no router — see AGENTS.md "State management"). Also
 * home of the ONE "discard unsaved changes?" dialog: every way of opening or
 * closing media (top bar, drop, keyboard shortcut) funnels into the
 * workspace state's pending media request, and the shell renders it —
 * whichever screen is active. Same for the ONE "could not open" dialog, fed
 * by the state's last failed open (a vanished file, a folder, …). While the
 * ffmpeg/ffprobe binaries are unresolved (roadmap 4.6), the status bar
 * swaps its jobs summary for a warning that opens the FFmpeg installer.
 *
 * @returns The rendered app.
 */
const App: FC = () => {
  useThemeClass();
  const { activeScreen, navigate } = useNavigation();
  const { media, pickAndOpenMedia, closeFile, isDemoVideo } = useLoadedMedia();
  const pendingRequest = usePendingMediaRequest();
  const openFailure = useMediaOpenFailure();
  const badgeCount = useJobsBadgeCount();
  const updateStatus = useAppUpdateStatus();
  const ffmpegAvailability = useFfmpegAvailability();
  const ffmpegStatus = useFfmpegStatus();
  const ffmpegUpdate = useActiveFfmpegUpdate();
  const { productName, appVersion } = useAppConstants();
  const appInfo = useAppInfo();
  const ffmpegWarning =
    ffmpegAvailability === 'missing' && ffmpegStatus
      ? formatFfmpegWarning(ffmpegStatus)
      : undefined;

  useEffect(() => {
    const title = `${productName} v${appVersion}${appInfo?.isPortable ? ' (portable)' : ''}`;
    document.title = title;
  }, [productName, appVersion, appInfo?.isPortable]);

  // Chromium's default for a file dropped where nothing handles it is to
  // NAVIGATE the window to that file. The Workspace handles its own drops
  // (its handlers call `preventDefault`, so `defaultPrevented` is already set
  // when the event bubbles up here); everywhere else this swallows the drop
  // and shows the "not allowed" cursor. Main denies `will-navigate` as the
  // backstop (see `src/main/index.ts`).
  useEffect(() => {
    const swallowStrayDrop = (event: DragEvent): void => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (!event.dataTransfer) return;
      event.dataTransfer.dropEffect = 'none';
    };
    document.addEventListener('dragover', swallowStrayDrop);
    document.addEventListener('drop', swallowStrayDrop);
    return () => {
      document.removeEventListener('dragover', swallowStrayDrop);
      document.removeEventListener('drop', swallowStrayDrop);
    };
  }, []);

  return (
    <div className="flex h-screen flex-col bg-app text-ink">
      <ShortcutManager
        hasMedia={media !== undefined}
        canOpenMedia={ffmpegAvailability === 'ready'}
      />
      <AppTopBar
        title={productName}
        file={media?.file}
        onShowFolder={isDemoVideo ? undefined : showMediaFolder}
        onOpenMedia={() => void pickAndOpenMedia()}
        openMediaDisabled={ffmpegAvailability !== 'ready'}
        onCloseFile={closeFile}
      />
      <div className="flex min-h-0 grow">
        <AppNavBar
          activeScreen={activeScreen.screen}
          onNavigate={(screen) => navigate({ screen })}
          jobsCount={badgeCount}
          updateAvailable={'version' in updateStatus}
        />
        <main className="min-w-0 grow overflow-y-auto">
          <ScreenErrorBoundary navigation={activeScreen}>
            {activeScreen.screen === 'workspace' ? (
              media ? (
                <WorkspaceScreen media={media} />
              ) : (
                <WelcomeScreen />
              )
            ) : (
              SCREEN_VIEWS[activeScreen.screen]
            )}
          </ScreenErrorBoundary>
        </main>
      </div>
      <AppJobsStatusBar
        file={media?.file}
        onShowFolder={isDemoVideo ? undefined : showMediaFolder}
        onJobsClick={() => navigate({ screen: 'jobs' })}
        warning={ffmpegWarning}
        onWarningClick={openFfmpegInstaller}
        update={
          ffmpegUpdate
            ? {
                text: `FFmpeg ${ffmpegUpdate} available`,
                onClick: openFfmpegManager,
              }
            : undefined
        }
      />
      <AppFfmpegInstaller />
      {pendingRequest.request && media && (
        <DiscardChangesDialog
          open
          action={pendingRequest.request.type === 'close' ? 'close' : 'open'}
          fileName={media.file.name}
          nextFileName={
            pendingRequest.request.type === 'open'
              ? fileBaseName(pendingRequest.request.path)
              : undefined
          }
          hasStagedChanges={pendingRequest.hasStagedChanges}
          hasUnsavedEdits={pendingRequest.hasUnsavedEdits}
          onConfirm={pendingRequest.confirm}
          onCancel={pendingRequest.cancel}
        />
      )}
      {openFailure.failure && (
        <OpenMediaErrorDialog
          open
          fileName={openFailure.failure.fileName}
          kind={openFailure.failure.error.kind}
          onClose={openFailure.dismiss}
        />
      )}
      <QuitConfirmation />
    </div>
  );
};

/** Displays the pending native quit request in Take's dialog. */
const QuitConfirmation: FC = () => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let useSnapshot = true;
    const unsubscribe = window.appApi.events.on(
      'app.quitRequested',
      (value) => {
        useSnapshot = false;
        setOpen(value);
      }
    );
    void window.appApi.app.isQuitRequested().then((value) => {
      if (useSnapshot) setOpen(value);
    });
    return () => {
      useSnapshot = false;
      unsubscribe();
    };
  }, []);

  const keepEditing = () => void window.appApi.app.resolveQuitRequest(false);
  return (
    <Dialog
      open={open}
      onClose={keepEditing}
      title="Quit with unapplied changes?"
      actions={[
        { label: 'Keep editing', onClick: keepEditing },
        {
          label: 'Discard and quit',
          type: 'danger',
          onClick: () => void window.appApi.app.resolveQuitRequest(true),
        },
      ]}
    >
      <p className="text-sm">
        Quitting will discard your unapplied stream and subtitle edits.
      </p>
    </Dialog>
  );
};

/** Keeps progress subscriptions in the status bar below the active screen. */
const AppJobsStatusBar: FC<Omit<AppStatusBarProps, 'jobsStatus'>> = (props) => {
  const { runningCount, pendingCount, runningPercent } = useJobsSummary();
  return (
    <AppStatusBar
      {...props}
      jobsStatus={formatJobsStatus(runningCount, pendingCount, runningPercent)}
    />
  );
};

const AppFfmpegInstaller: FC = () => {
  const resolution = useFfmpegResolution();
  const ffmpegInstallStep = useFfmpegInstallStep();
  const installAndUse = useInstallAndUse();
  const managed = resolution?.managed;
  const currentVersion =
    managed?.ffmpeg.version === managed?.ffprobe.version
      ? managed?.ffmpeg.version
      : undefined;
  const hasOverride =
    resolution &&
    BINARY_NAMES.some(
      (name) => resolution.system[name].source === 'configured'
    );
  const existingActions = installAndUse && (
    <>
      {resolution && isFfmpegReady(resolution.system) && (
        <Button onClick={() => void selectInstalledFfmpeg('system')}>
          Use system tools
        </Button>
      )}
      {hasOverride && isFfmpegReady(resolution.detected) && (
        <Button onClick={() => void selectInstalledFfmpeg('detected')}>
          Use detected system tools
        </Button>
      )}
      {managed && isFfmpegReady(managed) && (
        <Button onClick={() => void selectInstalledFfmpeg('managed')}>
          Use Take’s tools
        </Button>
      )}
      <Button onClick={() => void chooseExistingFfmpeg()}>
        Use existing tools
      </Button>
    </>
  );
  return (
    <FfmpegInstallDialog
      state={ffmpegInstallStep}
      currentVersion={currentVersion}
      onClose={closeFfmpegInstaller}
      onInstall={(build) => void installFfmpeg(build)}
      onCancel={() => void cancelInstall()}
      onBack={backToFfmpegSelection}
      onRefresh={refreshFfmpegBuilds}
      existingActions={existingActions}
      installAndUse={installAndUse}
    />
  );
};

export default App;
