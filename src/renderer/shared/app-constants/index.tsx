import { createContext, useContext, useMemo } from 'react';
import type { FC, ReactNode } from 'react';

import type { AppConstants } from '@shared/api';

/**
 * Renderer-wide access to the static app constants (`AppConstants`) the
 * preload exposes as `window.appConstants`: a React context, so every
 * consumer — any layer, `ui` included — reads them through
 * {@link useAppConstants} instead of touching the global. The global is
 * deliberately NOT declared on `Window` (this module holds the one, cast,
 * read), so the type system itself funnels all access through the hook.
 *
 * Outside the real app no preload runs: {@link DEFAULT_APP_CONSTANTS} then
 * keeps renders deterministic regardless of the host system — Storybook's
 * decorator injects it with a toolbar-selected platform, and component tests
 * can pass their own `value`.
 */

/**
 * Deterministic stand-in constants for the preload-less environments
 * (Storybook, component tests): macOS, and OBVIOUSLY-fake identity — the
 * real product name's single source of truth is electron-builder.yml
 * (AGENTS.md "App identity & build info"), so nothing else may hardcode it,
 * placeholders included.
 */
export const DEFAULT_APP_CONSTANTS: AppConstants = {
  platform: 'darwin',
  electronVersion: '0.0.0',
  chromeVersion: '0.0.0',
  nodeVersion: '0.0.0',
  productName: 'Product Name',
  appVersion: '0.0.0',
  description: 'Product tagline',
  author: 'Product Author',
  commitHash: '123abcd',
  commitDate: '2026-09-01T12:34:56Z',
};

/** What {@link useAppConstants} returns: the injected constants plus values derived from them, once, here. */
export type AppConstantsValue = AppConstants & {
  /** Derived: `platform === 'darwin'`. */
  isMac: boolean;
  /** Derived: `platform === 'win32'`. */
  isWindows: boolean;
  /** Derived: `platform === 'linux'`. */
  isLinux: boolean;
  /** Display label of the primary command modifier key (see CODING_STANDARDS.md "UI copy"). */
  cmdOrControlKeySymbol: '⌘' | 'Ctrl';
};

/** Derives the context value from the raw constants — the ONLY place these derivations exist. */
function deriveAppConstantsValue(constants: AppConstants): AppConstantsValue {
  const isMac = constants.platform === 'darwin';
  return {
    ...constants,
    isMac,
    isWindows: constants.platform === 'win32',
    isLinux: constants.platform === 'linux',
    cmdOrControlKeySymbol: isMac ? '⌘' : 'Ctrl',
  };
}

/**
 * The preload-exposed global, read once at module load — the one place it is
 * touched (see the module doc). `undefined` where no preload ran.
 */
const BRIDGED_APP_CONSTANTS = (
  window as unknown as { appConstants?: AppConstants }
).appConstants;

/** Default covers components rendered without a provider (stray tests). */
const AppConstantsContext = createContext<AppConstantsValue>(
  deriveAppConstantsValue(DEFAULT_APP_CONSTANTS)
);

/** Props for {@link AppConstantsProvider}. */
export type AppConstantsProviderProps = {
  /**
   * Constants to inject instead of the preload-exposed ones — for Storybook
   * (decorator + platform toolbar) and component tests. The app's shell
   * omits it: the preload global is used, falling back to
   * {@link DEFAULT_APP_CONSTANTS} only where no preload ran.
   */
  value?: AppConstants;
  /** The tree that may consume {@link useAppConstants}. */
  children: ReactNode;
};

/**
 * Provides the app constants to the whole tree (mounted once around `App`;
 * Storybook's decorator wraps every story the same way). The value never
 * changes at runtime in the app — re-renders only happen when Storybook's
 * toolbar swaps the injected `value`.
 *
 * @param props - {@link AppConstantsProviderProps}.
 * @returns The provider element.
 */
export const AppConstantsProvider: FC<AppConstantsProviderProps> = ({
  value,
  children,
}) => {
  const derived = useMemo(
    () =>
      deriveAppConstantsValue(
        value ?? BRIDGED_APP_CONSTANTS ?? DEFAULT_APP_CONSTANTS
      ),
    [value]
  );
  return <AppConstantsContext value={derived}>{children}</AppConstantsContext>;
};

/**
 * The static app constants plus their derived values — platform flags and
 * the ⌘/Ctrl key label. Usable from ANY component layer (unlike the state
 * domains' hooks, this is injected constants, not state).
 *
 * @returns The current {@link AppConstantsValue}.
 */
export function useAppConstants(): AppConstantsValue {
  return useContext(AppConstantsContext);
}
