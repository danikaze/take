import { clsx } from 'clsx';
import { useState } from 'react';
import type { FC } from 'react';

import appIcon from '@renderer/assets/app-icon.svg';
import { Card } from '@renderer/components/ui/card';
import { useAppConstants } from '@renderer/shared/app-constants';
import type { AppConstantsValue } from '@renderer/shared/app-constants';
import { openLicense } from '@renderer/state/app-info';
import { ABOUT_LINKS } from '@shared/constants';
import { formatIsoDate } from '@shared/utils/format';

import { AppUpdateControls } from './app-update-controls';

/**
 * The build-info block's rows, in display order: the runtimes THIS build
 * ships. The resolved `ffmpeg`/`ffprobe` are deliberately NOT listed — they
 * are not part of the build (resolved at runtime, per machine, changeable
 * by the user; roadmap step 4), and Settings → FFmpeg shows them with
 * their path and source.
 */
function buildRows(
  constants: AppConstantsValue
): { label: string; value: string }[] {
  return [
    { label: 'Electron', value: constants.electronVersion },
    { label: 'Chromium', value: constants.chromeVersion },
    { label: 'Node.js', value: constants.nodeVersion },
  ];
}

/**
 * Displays build information, website links, and local license documents.
 *
 * @returns The rendered About screen.
 */
export const AboutScreen: FC = () => {
  const constants = useAppConstants();
  const [licenseError, setLicenseError] = useState('');

  async function showLicense(document: Parameters<typeof openLicense>[0]) {
    setLicenseError('');
    try {
      await openLicense(document);
    } catch {
      setLicenseError('Could not open the license file.');
    }
  }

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
              'font-mono text-xs select-text'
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
            {ABOUT_LINKS.map(({ text, url }) => (
              <a
                key={text}
                href={url}
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                {text}
              </a>
            ))}
            <button
              type="button"
              className="cursor-pointer text-accent hover:underline"
              onClick={() => void showLicense('app')}
            >
              License (MIT)
            </button>
            <button
              type="button"
              className="cursor-pointer text-accent hover:underline"
              onClick={() => void showLicense('third-party')}
            >
              Third-party licenses
            </button>
          </div>
          {licenseError && (
            <p role="alert" className="mt-2 text-xs text-ink-soft">
              {licenseError}
            </p>
          )}

          <AppUpdateControls />

          <dl
            className={clsx(
              'mt-4 px-3 py-2 text-left',
              'font-mono text-[11px]',
              'rounded-md border border-line-soft bg-app'
            )}
          >
            {buildRows(constants).map(({ label, value }) => (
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
