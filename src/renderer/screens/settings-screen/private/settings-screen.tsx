import type { FC } from 'react';

/**
 * The Settings screen: every implemented setting (see `state/settings.ts`'
 * `AppSettings`), grouped into settings groups.
 *
 * Placeholder — the real layout lands in its own commit (see AGENTS.md
 * "Roadmap").
 *
 * @returns The rendered Settings screen.
 */
export const SettingsScreen: FC = () => {
  return (
    <section className="flex h-full flex-col items-center justify-center gap-1">
      <h1 className="text-lg font-semibold text-ink">Settings</h1>
      <p className="text-xs text-ink-soft">placeholder — screen coming soon</p>
    </section>
  );
};
