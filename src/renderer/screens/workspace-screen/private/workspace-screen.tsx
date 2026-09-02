import type { FC } from 'react';

/**
 * The Workspace screen: media loading (empty/drop state), the streams panel,
 * the video preview, and subtitle editing, arranged by the layout presets.
 *
 * Placeholder — the real layout lands in its own commit (see AGENTS.md
 * "Roadmap").
 *
 * @returns The rendered Workspace screen.
 */
export const WorkspaceScreen: FC = () => {
  return (
    <section className="flex h-full flex-col items-center justify-center gap-1">
      <h1 className="text-lg font-semibold text-ink">Workspace</h1>
      <p className="text-xs text-ink-soft">placeholder — screen coming soon</p>
    </section>
  );
};
