import { clsx } from 'clsx';
import type { FC } from 'react';

import appIcon from '@renderer/assets/app-icon.svg';
import { Card } from '@renderer/components/ui/card';
import { useAppConstants } from '@renderer/shared/app-constants';
import type { AppConstantsValue } from '@renderer/shared/app-constants';
import { useAppInfo } from '@renderer/state/app-info';
import type { AppInfo } from '@shared/api';
import { ABOUT_LINKS } from '@shared/constants';
import { formatIsoDate } from '@shared/utils/format';

/**
 * The build-info block's rows, in display order. Rows whose value is absent
 * (`ffmpegVersion` until binaries are bundled in step 4 — and while
 * `getInfo()` is still loading) are skipped.
 */
function buildRows(
  constants: AppConstantsValue,
  info: AppInfo | undefined
): { label: string; value?: string }[] {
  return [
    { label: 'Electron', value: constants.electronVersion },
    { label: 'Chromium', value: constants.chromeVersion },
    { label: 'Node.js', value: constants.nodeVersion },
    { label: 'ffmpeg (bundled)', value: info?.ffmpegVersion },
  ];
}

/**
 * The About screen: app identity, version + build-time commit info, links
 * (opened in the system browser — the main process deflects `target="_blank"`
 * to `shell.openExternal` — never in the app window), and the runtime
 * build-info block. Identity and environment render synchronously from the
 * preload-baked constants (`useAppConstants`); only the runtime-resolved
 * facts (the ffmpeg version) come from `appApi.app.getInfo()`. Values
 * without a final source yet (link URLs, the ffmpeg version) are rendered
 * disabled or not at all.
 *
 * @returns The rendered About screen.
 */
export const AboutScreen: FC = () => {
  const constants = useAppConstants();
  const info = useAppInfo();

  const commitDate = formatIsoDate(constants.commitDate);
  const copyrightYear = constants.commitDate
    ? new Date(constants.commitDate).getFullYear()
    : new Date().getFullYear();

  return (
    <section className="flex h-full items-center justify-center overflow-y-auto p-4">
      <Card flush className="w-110 max-w-[92%]">
        <div className="px-6 pt-6 pb-4 text-center">
          <img src={appIcon} alt="" className="mx-auto size-16" />
          <h1 className="mt-2 text-lg font-semibold text-ink">
            {constants.productName}
          </h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            {constants.description}
          </p>

          <div
            className={clsx(
              'mt-3.5 flex flex-wrap items-center justify-center gap-2',
              'font-mono text-xs'
            )}
          >
            <span className="font-bold text-ink">v{constants.appVersion}</span>
            {constants.commitHash && (
              <span className="text-ink-soft">· {constants.commitHash}</span>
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
            {buildRows(constants, info)
              .filter(({ value }) => value)
              .map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-3 py-0.5">
                  <dt className="text-ink-soft">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
          </dl>

          <p className="mt-3 text-[11px] text-ink-soft">
            © {copyrightYear} {constants.author} · free &amp; open source
          </p>
        </div>
      </Card>
    </section>
  );
};
