import { useState } from 'react';
import type { FC, ReactNode } from 'react';

import { Button } from '@renderer/components/ui/button';
import { ProgressBar } from '@renderer/components/ui/progress-bar';
import { Spinner } from '@renderer/components/ui/spinner';
import type {
  FfmpegBuild,
  FfmpegBuildCatalog,
  FfmpegInstallProgress,
} from '@shared/api';
import { compareFfmpegReleaseVersions } from '@shared/utils/ffmpeg-version';
import { formatFileSize } from '@shared/utils/format';

export const InstallStep: FC<{ children: ReactNode; actions?: ReactNode }> = ({
  children,
  actions,
}) => (
  <>
    <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    {actions && (
      <footer className="mt-4 flex shrink-0 flex-wrap justify-end gap-2">
        {actions}
      </footer>
    )}
  </>
);

export const FetchingBuilds: FC<{ existingActions?: ReactNode }> = ({
  existingActions,
}) => (
  <InstallStep actions={existingActions}>
    <div role="status" className="flex items-center gap-2">
      <Spinner size={16} /> Retrieving latest versions
    </div>
  </InstallStep>
);

type SelectionProps = {
  catalog: FfmpegBuildCatalog;
  selected?: string;
  currentVersion?: string;
  onInstall: (build: FfmpegBuild) => void;
  existingActions?: ReactNode;
  installAndUse: boolean;
  onRefresh: () => void;
};

const VERSION_GROUPS = {
  newer: { label: 'Newer versions', action: 'Download update' },
  same: { label: 'Same version', action: 'Download and reinstall' },
  older: { label: 'Older versions', action: 'Download older version' },
  unknown: { label: 'Available builds', action: 'Download and install' },
} as const;

type VersionGroup = keyof typeof VERSION_GROUPS;

function versionGroup(version: string, currentVersion?: string): VersionGroup {
  const comparison = currentVersion
    ? compareFfmpegReleaseVersions(version, currentVersion)
    : undefined;
  if (comparison === undefined) {
    return 'unknown';
  }
  if (comparison === 0) {
    return 'same';
  }
  return comparison > 0 ? 'newer' : 'older';
}

export const ChooseBuild: FC<SelectionProps> = ({
  catalog,
  selected,
  currentVersion,
  onInstall,
  existingActions,
  installAndUse,
  onRefresh,
}) => {
  const [id, setId] = useState(selected);
  const buildsByGroup: Record<VersionGroup, FfmpegBuild[]> = {
    newer: [],
    same: [],
    older: [],
    unknown: [],
  };
  for (const candidate of catalog.builds) {
    buildsByGroup[versionGroup(candidate.version, currentVersion)].push(
      candidate
    );
  }
  const recommended = currentVersion
    ? buildsByGroup.newer[0]
    : catalog.builds[0];
  const selectedId = id ?? recommended?.id;
  const build = catalog.builds.find((candidate) => candidate.id === selectedId);
  const action = build
    ? VERSION_GROUPS[versionGroup(build.version, currentVersion)].action
    : 'Download and install';
  const hasSize = build?.downloads.every(({ size }) => size !== undefined);
  const size = hasSize
    ? build?.downloads.reduce((sum, download) => sum + (download.size ?? 0), 0)
    : undefined;
  return (
    <InstallStep
      actions={
        <>
          {existingActions}
          <Button onClick={onRefresh}>Refresh</Button>
          <Button
            variant="primary"
            disabled={!build}
            onClick={() => {
              if (build) {
                onInstall(build);
              }
            }}
          >
            {installAndUse ? 'Install and use' : action}
          </Button>
        </>
      }
    >
      {currentVersion && (
        <div className="mb-3 rounded border border-line px-2 py-1.5">
          <p>
            <span className="font-medium">Installed version</span>{' '}
            <span className="font-mono break-all">{currentVersion}</span>
          </p>
          {buildsByGroup.newer.length === 0 && (
            <p className="text-xs text-ink-soft">
              You can keep the installed version without downloading anything.
            </p>
          )}
        </div>
      )}
      {catalog.failures.length > 0 && (
        <p role="status" className="mb-3 text-warn">
          Could not retrieve builds from {catalog.failures.join(', ')}.
        </p>
      )}
      {catalog.builds.length === 0 ? (
        <p>No compatible builds are available.</p>
      ) : (
        <>
          <fieldset className="min-w-0 space-y-1">
            <legend className="mb-2 font-medium">Select an FFmpeg build</legend>
            {(Object.keys(VERSION_GROUPS) as VersionGroup[]).map((group) => {
              const candidates = buildsByGroup[group];
              if (candidates.length === 0) return null;
              const label = VERSION_GROUPS[group].label;
              return (
                <div
                  key={group}
                  role="group"
                  aria-label={label}
                  className="space-y-1"
                >
                  {currentVersion && (
                    <p className="pt-1 text-xs font-medium text-ink-soft">
                      {label}
                    </p>
                  )}
                  {candidates.map((candidate) => (
                    <label
                      key={candidate.id}
                      className="flex cursor-pointer items-center gap-2 rounded border border-line px-2 py-1.5"
                    >
                      <input
                        type="radio"
                        name="ffmpeg-build"
                        checked={candidate.id === selectedId}
                        onChange={() => setId(candidate.id)}
                      />
                      <span>
                        {candidate.provider} · {candidate.flavor} ·{' '}
                        {candidate.version}
                      </span>
                    </label>
                  ))}
                </div>
              );
            })}
          </fieldset>
          {build && (
            <details className="mt-3">
              <summary className="cursor-pointer">
                Download details
                {size === undefined ? '' : ` · ${formatFileSize(size)}`}
              </summary>
              <ul className="mt-1 space-y-1 text-xs break-all select-text">
                {build.downloads.map(({ url, sha256 }) => (
                  <li key={url}>
                    <div>{url}</div>
                    <div>SHA-256 {sha256}</div>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </InstallStep>
  );
};

const PHASE_LABELS = {
  download: 'Downloading FFmpeg',
  verify: 'Verifying SHA-256 checksums',
  extract: 'Extracting tools',
  validate: 'Validating and installing tools',
} as const;

export const InstallProgress: FC<{
  progress: FfmpegInstallProgress;
  cancelling: boolean;
  onCancel: () => void;
}> = ({ progress: { phase, received, total }, cancelling, onCancel }) => {
  const downloading = phase === 'download' && !cancelling;
  return (
    <InstallStep
      actions={
        phase !== 'validate' && (
          <Button disabled={cancelling} onClick={onCancel}>
            Cancel
          </Button>
        )
      }
    >
      <p role="status" className="mb-2">
        {cancelling ? 'Cancelling…' : PHASE_LABELS[phase]}
      </p>
      <ProgressBar
        indeterminate={!downloading || total === undefined}
        value={total ? (received / total) * 100 : 0}
      />
      {downloading && (
        <p className="mt-2 text-xs text-ink-soft">
          {formatFileSize(received)}
          {total === undefined ? ' downloaded' : ` of ${formatFileSize(total)}`}
        </p>
      )}
    </InstallStep>
  );
};

export const InstallResult: FC<{
  build?: FfmpegBuild;
  error?: string;
  existingActions?: ReactNode;
  onRetry: (build: FfmpegBuild) => void;
  onBack: () => void;
  onClose: () => void;
}> = ({ build, error, existingActions, onRetry, onBack, onClose }) => (
  <InstallStep
    actions={
      error ? (
        <>
          {existingActions}
          <Button onClick={onBack}>Back</Button>
          {build && (
            <Button variant="primary" onClick={() => onRetry(build)}>
              Retry
            </Button>
          )}
        </>
      ) : (
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      )
    }
  >
    {error ? (
      <p role="alert" className="text-danger">
        {error}
      </p>
    ) : (
      <p role="status">
        {build
          ? `FFmpeg ${build.version} from ${build.provider} was installed successfully. ffmpeg and ffprobe are ready to use.`
          : 'The selected ffmpeg and ffprobe tools are ready to use.'}
      </p>
    )}
  </InstallStep>
);
