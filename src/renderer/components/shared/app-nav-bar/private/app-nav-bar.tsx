import { clsx } from 'clsx';
import type { FC } from 'react';

import { Badge } from '@renderer/components/ui/badge';
import {
  JobsIcon,
  SettingsIcon,
  WorkspaceIcon,
} from '@renderer/components/ui/icons';

/**
 * A navigable screen, as the nav rail knows it. Structurally identical to the
 * state layer's `ScreenName` (`state/navigation.ts`) — kept separate because
 * `shared/` components are props-only and may not import from `state/`
 * (AGENTS.md "UI architecture"); structural typing connects the two at the
 * app shell.
 */
export type AppNavBarScreen = 'workspace' | 'jobs' | 'settings';

/** Props for {@link AppNavBar}. */
export type AppNavBarProps = {
  /** The screen currently shown, highlighted in the rail. */
  activeScreen: AppNavBarScreen;
  /** Called with the target screen when a rail entry is clicked. */
  onNavigate: (screen: AppNavBarScreen) => void;
  /**
   * Number of pending/running jobs, shown as a badge on the Jobs entry.
   * Zero or omitted hides the badge.
   */
  jobsCount?: number;
};

/** One nav rail entry: the screen it opens, its label, and its icon. */
type RailEntry = {
  screen: AppNavBarScreen;
  label: string;
  Icon: typeof WorkspaceIcon;
};

const RAIL_ENTRIES: readonly RailEntry[] = [
  { screen: 'workspace', label: 'Workspace', Icon: WorkspaceIcon },
  { screen: 'jobs', label: 'Jobs', Icon: JobsIcon },
  { screen: 'settings', label: 'Settings', Icon: SettingsIcon },
];

/**
 * The vertical navigation rail on the app's left edge: one icon+label button
 * per screen, active screen marked with an accent bar, and a jobs-count badge
 * on the Jobs entry.
 *
 * @param props - {@link AppNavBarProps}.
 * @returns The rendered nav rail.
 */
export const AppNavBar: FC<AppNavBarProps> = ({
  activeScreen,
  onNavigate,
  jobsCount = 0,
}) => {
  return (
    <nav className="flex w-19 flex-col gap-0.5 border-r border-line bg-panel pt-2">
      {RAIL_ENTRIES.map(({ screen, label, Icon }) => {
        const isActive = screen === activeScreen;
        return (
          <button
            key={screen}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onNavigate(screen)}
            className={clsx(
              'relative flex flex-col items-center gap-1 border-l-3 px-1 py-2.5 text-[11px]',
              isActive
                ? 'border-accent bg-app text-ink'
                : 'border-transparent text-ink-soft hover:text-ink'
            )}
          >
            <Icon size={17} />
            {label}
            {screen === 'jobs' && (
              <Badge count={jobsCount} className="absolute top-1 right-3.5" />
            )}
          </button>
        );
      })}
    </nav>
  );
};
