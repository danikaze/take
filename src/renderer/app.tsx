import { useEffect } from 'react';
import type { FC, ReactNode } from 'react';

import { AppNavBar } from '@renderer/components/shared/app-nav-bar';
import { AppStatusBar } from '@renderer/components/shared/app-status-bar';
import { AppTopBar } from '@renderer/components/shared/app-top-bar';
import { AboutScreen } from '@renderer/screens/about-screen';
import { JobsScreen } from '@renderer/screens/jobs-screen';
import { SettingsScreen } from '@renderer/screens/settings-screen';
import { WorkspaceScreen } from '@renderer/screens/workspace-screen';
import { useAppConstants } from '@renderer/shared/app-constants';
import { useJobsSummary } from '@renderer/state/jobs';
import { useNavigation } from '@renderer/state/navigation';
import type { ScreenName } from '@renderer/state/navigation';
import { useThemeClass } from '@renderer/state/settings';
import { useLoadedMedia } from '@renderer/state/workspace';
import { formatJobsStatus } from '@shared/utils/format';

/**
 * The active screen's view per screen name. Static JSX is fine while no
 * screen takes parameters; a screen that grows some (see
 * `state/navigation.ts`) graduates to a function of its `ActiveScreen`
 * variant.
 */
const SCREEN_VIEWS: Record<ScreenName, ReactNode> = {
  workspace: <WorkspaceScreen />,
  jobs: <JobsScreen />,
  settings: <SettingsScreen />,
  about: <AboutScreen />,
};

/**
 * The app shell: top bar (loaded-file chip, Open media…), nav rail, status
 * bar, and the active screen between them. Screen switching is the
 * navigation atom (no router — see AGENTS.md "State management").
 *
 * @returns The rendered app.
 */
const App: FC = () => {
  useThemeClass();
  const { activeScreen, navigate } = useNavigation();
  const { media, loadDemoMedia, closeFile } = useLoadedMedia();
  const { badgeCount, runningCount, pendingCount } = useJobsSummary();
  const { productName } = useAppConstants();

  // The title's single source of truth is electron-builder.yml's productName
  // (see AGENTS.md "App identity & build info"), reaching the renderer as a
  // preload-baked constant: index.html ships an empty <title>, and this
  // effect fills it on the first render.
  useEffect(() => {
    document.title = productName;
  }, [productName]);

  return (
    <div className="flex h-screen flex-col bg-app text-ink">
      <AppTopBar
        title={productName}
        file={media?.file}
        onOpenMedia={loadDemoMedia}
        onCloseFile={closeFile}
      />
      <div className="flex min-h-0 grow">
        <AppNavBar
          activeScreen={activeScreen.screen}
          onNavigate={(screen) => navigate({ screen })}
          jobsCount={badgeCount}
        />
        <main className="min-w-0 grow overflow-y-auto">
          {SCREEN_VIEWS[activeScreen.screen]}
        </main>
      </div>
      <AppStatusBar
        file={media?.file}
        jobsStatus={formatJobsStatus(runningCount, pendingCount)}
        onJobsClick={() => navigate({ screen: 'jobs' })}
      />
    </div>
  );
};

export default App;
