import type { FC } from 'react';

/**
 * The About screen: app identity + version, links (opened in the system
 * browser, never in the app window), and the runtime build-info block
 * (Electron/Chromium/Node/ffmpeg versions) with "Copy info" for bug reports.
 *
 * Placeholder — the real layout lands in its own commit (see AGENTS.md
 * "Roadmap").
 *
 * @returns The rendered About screen.
 */
export const AboutScreen: FC = () => {
  return (
    <section className="flex h-full flex-col items-center justify-center gap-1">
      <h1 className="text-lg font-semibold text-ink">About</h1>
      <p className="text-xs text-ink-soft">placeholder — screen coming soon</p>
    </section>
  );
};
