import type { FC } from 'react';

/**
 * The Jobs screen: the job queue as a list of job cards, with per-status
 * actions and "Run all".
 *
 * Placeholder — the real layout lands in its own commit (see AGENTS.md
 * "Roadmap").
 *
 * @returns The rendered Jobs screen.
 */
export const JobsScreen: FC = () => {
  return (
    <section className="flex h-full flex-col items-center justify-center gap-1">
      <h1 className="text-lg font-semibold text-ink">Jobs</h1>
      <p className="text-xs text-ink-soft">placeholder — screen coming soon</p>
    </section>
  );
};
