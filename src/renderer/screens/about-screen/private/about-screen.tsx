import { clsx } from 'clsx';
import type { FC } from 'react';

import { ScreenLoading } from '@renderer/components/shared/screen-loading';
import { Card } from '@renderer/components/ui/card';
import { useAppInfo } from '@renderer/state/app-info';
import type { AppInfo } from '@shared/api';
import { ABOUT_LINKS } from '@shared/constants';
import { formatIsoDate } from '@shared/utils/format';

/**
 * The build-info block's rows, in display order. Rows whose value is absent
 * (e.g. `ffmpegVersion` until binaries are bundled in step 4) are skipped.
 */
function buildRows(info: AppInfo): { label: string; value?: string }[] {
  return [
    { label: 'Electron', value: info.electronVersion },
    { label: 'Chromium', value: info.chromeVersion },
    { label: 'Node.js', value: info.nodeVersion },
    { label: 'ffmpeg (bundled)', value: info.ffmpegVersion },
  ];
}

/**
 * The About screen: app identity, version + build-time commit info, links
 * (opened in the system browser — the main process deflects `target="_blank"`
 * to `shell.openExternal` — never in the app window), and the runtime
 * build-info block. Everything except the links comes from
 * `appApi.app.getInfo()`; values without a final source yet (link URLs, the
 * ffmpeg version) are rendered disabled or not at all.
 *
 * @returns The rendered About screen.
 */
export const AboutScreen: FC = () => {
  const info = useAppInfo();

  if (!info) return <ScreenLoading />;

  const commitDate = formatIsoDate(info.commitDate);
  const copyrightYear = info.commitDate
    ? new Date(info.commitDate).getFullYear()
    : new Date().getFullYear();

  return (
    <section className="flex h-full items-center justify-center overflow-y-auto p-4">
      <Card flush className="w-110 max-w-[92%]">
        <div className="px-6 pt-6 pb-4 text-center">
          <div className="text-[42px] leading-none">▚</div>
          <h1 className="mt-2 text-lg font-semibold text-ink">
            {info.productName}
          </h1>
          <p className="mt-0.5 text-sm text-ink-soft">{info.description}</p>

          <div
            className={clsx(
              'mt-3.5 flex flex-wrap items-center justify-center gap-2',
              'font-mono text-xs'
            )}
          >
            <span className="font-bold text-ink">v{info.appVersion}</span>
            {info.commitHash && (
              <span className="text-ink-soft">· {info.commitHash}</span>
            )}
            {commitDate && (
              <span className="text-ink-soft">· {commitDate}</span>
            )}
          </div>

          <div className="mt-3.5 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
            {ABOUT_LINKS.map(({ text, url }) =>
              url ? (
                <a
                  key={text}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:underline"
                >
                  {text}
                </a>
              ) : (
                <span
                  key={text}
                  title="Coming soon"
                  className="cursor-default text-ink-soft/60"
                >
                  {text}
                </span>
              )
            )}
          </div>

          <dl
            className={clsx(
              'mt-4 px-3 py-2 text-left',
              'font-mono text-[11px]',
              'rounded-md border border-line-soft bg-app'
            )}
          >
            {buildRows(info)
              .filter(({ value }) => value)
              .map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-3 py-0.5">
                  <dt className="text-ink-soft">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>

          <p className="mt-3 text-[11px] text-ink-soft">
            © {copyrightYear} {info.author} · free &amp; open source
          </p>
        </div>
      </Card>
    </section>
  );
};
