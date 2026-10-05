import { atom, useAtom } from 'jotai';

/**
 * Names of the app's top-level screens (one entry per component in
 * `src/renderer/screens/`, navigated via the nav rail).
 */
export type ScreenName = 'workspace' | 'jobs' | 'settings' | 'logs' | 'about';

/**
 * Base shape of the navigation state. Every screen's `ActiveScreen` variant
 * extends this with the parameters that screen needs (the desktop analogue of
 * a URL's `searchParams`) — see {@link ActiveScreen}.
 */
type ActiveScreenBase = {
  /** Which screen is active. */
  screen: ScreenName;
};

/** {@link ActiveScreen} variant: the Workspace screen. No parameters yet. */
export type WorkspaceActiveScreen = ActiveScreenBase & {
  /** Discriminant. */
  screen: 'workspace';
};

/**
 * {@link ActiveScreen} variant: the Jobs screen. No parameters yet (a
 * `highlightJobId` for "jump to this job" is the expected first addition).
 */
export type JobsActiveScreen = ActiveScreenBase & {
  /** Discriminant. */
  screen: 'jobs';
};

/**
 * {@link ActiveScreen} variant: the Settings screen, optionally opened AT a
 * section (the status bar's ffmpeg warning lands on "Advanced").
 */
export type SettingsActiveScreen = ActiveScreenBase & {
  /** Discriminant. */
  screen: 'settings';
  /**
   * Id of the section to scroll into view on arrival — one of the Settings
   * screen's section ids (`advanced`, …); an unknown or filtered-out id is
   * ignored. Absent = open the screen where it was.
   */
  section?: string;
};

/**
 * {@link ActiveScreen} variant: the Logs screen. No parameters (its filter
 * lives in `state/logs.ts`, surviving a screen switch).
 */
export type LogsActiveScreen = ActiveScreenBase & {
  /** Discriminant. */
  screen: 'logs';
};

/**
 * {@link ActiveScreen} variant: the About screen. Static — no parameters
 * expected.
 */
export type AboutActiveScreen = ActiveScreenBase & {
  /** Discriminant. */
  screen: 'about';
};

/**
 * The navigation state: which screen is active, plus that screen's
 * parameters. A discriminated union over `screen`, so narrowing is automatic:
 * `if (active.screen === 'jobs')` exposes exactly the Jobs parameters.
 *
 * There is deliberately no router (no URL exists in a packaged Electron app);
 * this object IS the app's "location" — see "State management" in AGENTS.md.
 */
export type ActiveScreen =
  | WorkspaceActiveScreen
  | JobsActiveScreen
  | SettingsActiveScreen
  | LogsActiveScreen
  | AboutActiveScreen;

/**
 * The single source of truth for navigation. Module-private: components go
 * through {@link useNavigation}; non-React code (IPC listeners, native menu
 * handlers) will get a dedicated helper when the need arrives.
 */
const activeScreenAtom = atom<ActiveScreen>({ screen: 'workspace' });

/** What {@link useNavigation} returns. */
export type Navigation = {
  /** The currently active screen and its parameters. */
  activeScreen: ActiveScreen;
  /** Navigates to a screen: `navigate({ screen: 'jobs' })`. */
  navigate: (to: ActiveScreen) => void;
};

/**
 * Navigation state hook — the only way components read or change the active
 * screen. Per the layer rules (AGENTS.md "UI architecture"), only `screens/`
 * and the app shell may call this; `shared/` and `ui/` receive the active
 * screen and a callback as props.
 *
 * @returns The current {@link ActiveScreen} and a `navigate` function.
 * @example
 * ```tsx
 * const { activeScreen, navigate } = useNavigation();
 * return (
 *   <AppNavBar
 *     activeScreen={activeScreen.screen}
 *     onNavigate={(screen) => navigate({ screen })}
 *   />
 * );
 * ```
 */
export function useNavigation(): Navigation {
  const [activeScreen, navigate] = useAtom(activeScreenAtom);
  return { activeScreen, navigate };
}
