import { clsx } from 'clsx';
import type { FC, ReactNode } from 'react';

import { Badge } from '@renderer/components/ui/badge';
import {
  AboutIcon,
  JobsIcon,
  LogsIcon,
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
export type AppNavBarScreen =
  'workspace' | 'jobs' | 'settings' | 'logs' | 'about';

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
  /** Whether a newer Take release is available. */
  updateAvailable?: boolean;
};

/** One nav rail entry: the screen it opens, its label, and its icon. */
type RailEntry = {
  screen: AppNavBarScreen;
  label: string;
  Icon: typeof WorkspaceIcon;
};

/** The working screens, at the rail's top. */
const RAIL_ENTRIES: readonly RailEntry[] = [
  { screen: 'workspace', label: 'Workspace', Icon: WorkspaceIcon },
  { screen: 'jobs', label: 'Jobs', Icon: JobsIcon },
  { screen: 'settings', label: 'Settings', Icon: SettingsIcon },
];

/**
 * The info slot at the rail's BOTTOM, away from the working screens (per the
 * wireframe): the application log, then About.
 */
const RAIL_FOOTER_ENTRIES: readonly RailEntry[] = [
  { screen: 'logs', label: 'Logs', Icon: LogsIcon },
  { screen: 'about', label: 'About', Icon: AboutIcon },
];

/**
 * The vertical navigation rail on the app's left edge: one icon+label button
 * per screen — the working screens at the top, Logs and About in the bottom
 * info slot — with the active screen marked by an accent bar and a jobs-count
 * badge on the Jobs entry.
 *
 * @param props - {@link AppNavBarProps}.
 * @returns The rendered nav rail.
 */
export const AppNavBar: FC<AppNavBarProps> = ({
  activeScreen,
  onNavigate,
  jobsCount = 0,
  updateAvailable = false,
}) => {
  /** Renders one rail entry as its button. */
  const renderEntry = ({ screen, label, Icon }: RailEntry): ReactNode => {
    const isActive = screen === activeScreen;
    const showUpdate = screen === 'about' && updateAvailable;
    return (
      <button
        key={screen}
        type="button"
        aria-current={isActive ? 'page' : undefined}
        aria-description={showUpdate ? 'Update available' : undefined}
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
        {showUpdate && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-3.5 flex size-4 items-center justify-center rounded-full bg-accent text-xs leading-none font-bold text-white"
          >
            ↑
          </span>
        )}
      </button>
    );
  };

  return (
    // w-19 (76px) is mirrored by NAV_RAIL_WIDTH in @shared/constants — the
    // window's minWidth derives from it; change both together. flex-none:
    // a screen with wide content (the Logs screen's long lines) must never
    // squeeze the rail below that width.
    <nav
      aria-label="Screens"
      className="flex w-19 flex-none flex-col gap-0.5 border-r border-line bg-panel py-2"
    >
      {RAIL_ENTRIES.map(renderEntry)}
      <span className="grow" />
      {RAIL_FOOTER_ENTRIES.map(renderEntry)}
    </nav>
  );
};
