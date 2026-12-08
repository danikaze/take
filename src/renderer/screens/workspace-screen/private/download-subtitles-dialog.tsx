import { useEffect, useState, type FC } from 'react';

import {
  LanguagePicker,
  PreferredLanguageFlag,
  languages as languageOptions,
} from '@renderer/components/shared/language-picker';
import { SubtitleConnectionForm } from '@renderer/components/shared/subtitle-connection-form';
import { Button } from '@renderer/components/ui/button';
import { Dialog } from '@renderer/components/ui/dialog';
import { RemoveIcon, WarningIcon } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { ProgressBar } from '@renderer/components/ui/progress-bar';
import { Tooltip } from '@renderer/components/ui/tooltip';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import {
  downloadSubtitles,
  getSubtitleQuota,
  onSubtitleDownloadProgress,
  saveSubtitleConnection,
  searchSubtitles,
  subtitleConnectionStatus,
} from '@renderer/state/subtitle-connections';
import {
  getSubtitleSearchLanguages,
  rememberSubtitleSearchLanguages,
  stageDownloadedSubtitles,
  subtitleWorkspaceGeneration,
} from '@renderer/state/workspace';
import type {
  SubtitleQuota,
  SubtitleSearch,
} from '@shared/api/subtitle-connections';
import { STREAM_LANGUAGE_TAGS } from '@shared/media/stream-languages';
import { fileStem } from '@shared/utils/file-path';

import { SubtitleResultsTable } from './subtitle-results-table';

type Connection = Awaited<ReturnType<typeof subtitleConnectionStatus>>;
type Search = SubtitleSearch & { query: string; languages: string[] };

function initialLanguages(
  preferences: readonly string[],
  present: readonly string[],
  systemLanguage: string
): string[] {
  const tag = (code: string) => {
    try {
      const base = new Intl.Locale(code.replaceAll('_', '-')).language;
      return STREAM_LANGUAGE_TAGS[base] ?? base;
    } catch {
      return code;
    }
  };
  const existing = new Set(present.map(tag));
  return (preferences.length ? preferences : [systemLanguage]).filter(
    (code) =>
      languageOptions.some((option) => option.code === code) &&
      !existing.has(tag(code))
  );
}

function errorMessage(error: unknown): string {
  if (!(error instanceof Error))
    return 'OpenSubtitles could not complete the request.';
  return error.message.replace(
    /^Error invoking remote method '[^']+': Error: /,
    ''
  );
}

export const DownloadSubtitlesDialog: FC<{
  fileName: string;
  videoFps?: number;
  generation: number;
  preferences: readonly string[];
  presentLanguages: readonly string[];
  onClose: () => void;
}> = ({
  fileName,
  videoFps,
  generation,
  preferences,
  presentLanguages,
  onClose,
}) => {
  const [connection, setConnection] = useState<Connection>();
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState(() =>
    fileStem(fileName)
      .replace(/[-_.\s]+/g, ' ')
      .trim()
  );
  const [chosen, setChosen] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [results, setResults] = useState<Search>();
  const [checked, setChecked] = useState<number[]>([]);
  const [downloaded, setDownloaded] = useState<number[]>([]);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [busy, setBusy] = useState<'search' | 'download'>();
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [quota, setQuota] = useState<SubtitleQuota>();

  const [initial] = useState(() => ({
    preferences,
    presentLanguages,
    generation,
  }));
  useEffect(() => {
    let active = true;
    void subtitleConnectionStatus().then(
      (status) => {
        if (!active) return;
        const defaults =
          getSubtitleSearchLanguages(initial.generation) ??
          initialLanguages(
            initial.preferences,
            initial.presentLanguages,
            status.language
          );
        rememberSubtitleSearchLanguages(initial.generation, defaults);
        setChosen(defaults);
        setConnection(status);
      },
      (reason: unknown) => {
        if (active) setError(errorMessage(reason));
      }
    );
    return () => {
      active = false;
    };
  }, [initial]);

  const selectedLanguages = chosen;

  function toggleLanguage(code: string) {
    const next = selectedLanguages.includes(code)
      ? selectedLanguages.filter((item) => item !== code)
      : [...selectedLanguages, code];
    setChosen(next);
    rememberSubtitleSearchLanguages(generation, next);
  }

  async function search(previous?: Search) {
    const name = previous?.query ?? query.trim();
    const languages = previous?.languages ?? selectedLanguages;
    setBusy('search');
    setError('');
    setSummary('');
    if (!previous) {
      setResults(undefined);
      setChecked([]);
      setDownloaded([]);
    }
    try {
      const page = await searchSubtitles(
        name,
        languages,
        previous ? previous.page + 1 : 1
      );
      const seen = new Set(previous?.matches.map(({ id }) => id));
      setResults({
        ...page,
        query: name,
        languages,
        matches: [
          ...(previous?.matches ?? []),
          ...page.matches.filter(({ id }) => {
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
          }),
        ],
      });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(undefined);
    }
  }

  async function download() {
    const matches =
      results?.matches.filter(({ id }) => checked.includes(id)) ?? [];
    if (!matches.length) return;
    setError('');
    setSummary('');
    setDownloadProgress(0);
    setBusy('download');
    const requestId = crypto.randomUUID();
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = onSubtitleDownloadProgress((progress) => {
        if (
          progress.requestId !== requestId ||
          generation !== subtitleWorkspaceGeneration()
        )
          return;
        setDownloadProgress((progress.processed / matches.length) * 100);
        setDownloaded(progress.downloadedIds);
      });
      const {
        files,
        downloadedIds,
        cachedIds,
        quotaExhausted,
        quota: updatedQuota,
      } = await downloadSubtitles(matches, requestId);
      if (generation !== subtitleWorkspaceGeneration()) return;
      setDownloadProgress(100);
      if (updatedQuota) setQuota(updatedQuota);
      const cached = new Set(cachedIds);
      setResults(
        (previous) =>
          previous && {
            ...previous,
            matches: previous.matches.map((match) => ({
              ...match,
              cached: cached.has(match.id),
            })),
          }
      );
      const staged = await stageDownloadedSubtitles(generation, files);
      if (generation !== subtitleWorkspaceGeneration()) return;
      const missed = matches.length - staged;
      const completed = new Set(downloadedIds);
      setChecked(checked.filter((id) => !completed.has(id)));
      if (missed === 0) onClose();
      else
        setSummary(
          `${staged} staged, ${missed} skipped.${quotaExhausted ? ' OpenSubtitles download allowance reached.' : ''}`
        );
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      unsubscribe?.();
      setDownloaded([]);
      setBusy(undefined);
    }
  }

  const configuring =
    connection?.available && (!connection.configured || editing);
  const canSearch = Boolean(
    connection?.available && connection.configured && !editing
  );
  const canDownload = canSearch && !error && checked.length > 0 && !busy;
  const selectedIds = new Set(checked);
  const downloadsNeeded =
    results?.matches.filter(({ id, cached }) => !cached && selectedIds.has(id))
      .length ?? 0;
  const cachedSelection = checked.length > 0 && downloadsNeeded === 0;

  useEffect(() => {
    if (!canSearch) return;
    let active = true;
    void getSubtitleQuota().then(
      (result) => {
        if (active) setQuota((current) => current ?? result);
      },
      () => {
        // Quota information is optional and doesn't block search.
      }
    );
    return () => {
      active = false;
    };
  }, [canSearch]);

  const quotaText =
    quota &&
    (quota.remaining === 0 && quota.resetAt
      ? `Quota resets ${new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(quota.resetAt))}`
      : `${quota.remaining} ${quota.remaining === 1 ? 'download' : 'downloads'} left`);
  let selectionText = checked.length > 0 ? `${checked.length} selected` : '';
  if (downloadsNeeded < checked.length) {
    selectionText += ` (${downloadsNeeded} to download)`;
  }
  const footerText = [selectionText, quotaText].filter(Boolean).join(' · ');

  return (
    <Dialog
      open
      title="Download subtitles"
      size="lg"
      className="max-w-[39rem]!"
      onClose={() => {
        if (!busy) onClose();
      }}
      hideCloseButton={!!busy}
    >
      {!connection && !error && (
        <p role="status">Loading OpenSubtitles connection…</p>
      )}
      {connection && !connection.available && (
        <p role="alert" className="text-sm text-danger">
          The OpenSubtitles application key is missing.
        </p>
      )}
      {configuring && (
        <div className="space-y-3">
          <p className="text-sm">
            An OpenSubtitles account is required to download subtitles.
          </p>
          <SubtitleConnectionForm
            initialUsername={connection.username}
            hasSavedPassword={connection.configured}
            onSave={saveSubtitleConnection}
            onSaved={(username) => {
              setConnection({ ...connection, username, configured: true });
              setEditing(false);
              setError('');
              setResults(undefined);
              setChecked([]);
              setDownloaded([]);
            }}
          />
        </div>
      )}
      {canSearch && (
        <div className="space-y-3">
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (query.trim() && selectedLanguages.length && !busy)
                void search();
            }}
          >
            <label className="block text-sm">
              Search by name
              <Input
                size="sm"
                className="mt-1 w-full"
                type="search"
                value={query}
                autoFocus
                onChange={setQuery}
                disabled={!!busy}
                maxLength={1024}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                className="self-start"
                onClick={() => setPicking(true)}
                disabled={!!busy}
              >
                Languages
              </Button>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 py-px text-sm text-ink-soft">
                {selectedLanguages.length > 0
                  ? selectedLanguages.map((code, index) => {
                      const name =
                        languageOptions.find((option) => option.code === code)
                          ?.name ?? code;
                      return (
                        <button
                          key={code}
                          type="button"
                          aria-label={`Remove ${name}`}
                          className="group inline-flex cursor-pointer items-center gap-1 text-left disabled:pointer-events-none"
                          disabled={!!busy}
                          onClick={() => toggleLanguage(code)}
                        >
                          <span
                            aria-hidden="true"
                            className="grid h-[12px] w-[18px] shrink-0 place-items-center"
                          >
                            <span className="col-start-1 row-start-1 flex group-hover:invisible group-focus-visible:invisible">
                              <PreferredLanguageFlag code={code} />
                            </span>
                            <RemoveIcon
                              size={12}
                              className="invisible col-start-1 row-start-1 text-danger group-hover:visible group-focus-visible:visible"
                            />
                          </span>
                          <span>
                            {name}
                            {index < selectedLanguages.length - 1 ? ',' : ''}
                          </span>
                        </button>
                      );
                    })
                  : 'Select at least one language'}
              </span>
              <Button
                size="sm"
                type="submit"
                variant="primary"
                className="self-start"
                disabled={!query.trim() || !selectedLanguages.length || !!busy}
              >
                {busy === 'search' ? 'Searching…' : 'Search'}
              </Button>
            </div>
          </form>
          {!error && results && (
            <>
              {results.matches.length === 0 ? (
                <p role="status" className="text-sm text-ink-soft">
                  No subtitles found.
                </p>
              ) : (
                <SubtitleResultsTable
                  matches={results.matches}
                  videoFps={videoFps}
                  checked={checked}
                  downloaded={downloaded}
                  disabled={!!busy}
                  onChange={setChecked}
                />
              )}
              {results.page < results.totalPages && (
                <Button
                  size="sm"
                  onClick={() => void search(results)}
                  disabled={!!busy}
                >
                  Load more
                </Button>
              )}
            </>
          )}
          {picking && (
            <LanguagePicker
              title="Subtitle languages"
              selectedCodes={selectedLanguages}
              preferredCodes={preferences}
              onSelect={toggleLanguage}
              onClose={() => setPicking(false)}
            />
          )}
        </div>
      )}
      {error && (
        <div className="mt-3 space-y-2">
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
          {canSearch && /password|connection settings/i.test(error) && (
            <Button
              size="sm"
              onClick={() => {
                setQuota(undefined);
                setEditing(true);
                setError('');
              }}
            >
              Edit connection
            </Button>
          )}
          {results && !busy && !/password|connection settings/i.test(error) && (
            <Button
              size="sm"
              onClick={() => {
                setError('');
              }}
            >
              Show previous results
            </Button>
          )}
        </div>
      )}
      {summary && (
        <p role="status" className="mt-3 text-sm">
          {summary}
        </p>
      )}
      <div className="mt-4 flex items-center justify-end gap-2">
        {busy === 'download' && checked.length > 1 && (
          <ProgressBar
            ariaLabel="Subtitle download progress"
            className="mr-2 min-w-0 flex-1"
            value={downloadProgress}
          />
        )}
        {canSearch && busy !== 'download' && footerText && (
          <span className="mr-auto inline-flex items-center gap-1 text-xs text-ink-soft">
            {quotaText && (
              <TooltipIcon
                align="start"
                label="About the download quota"
                className="shrink-0 self-center"
              >
                OpenSubtitles sets the daily download limit for your account.
              </TooltipIcon>
            )}
            <span role="status">{footerText}</span>
            {quota && downloadsNeeded > quota.remaining && (
              <Tooltip
                focusable
                className="shrink-0 cursor-help self-center text-warn"
                content={`Only the first ${quota.remaining} files will be downloaded`}
              >
                <WarningIcon size={14} />
              </Tooltip>
            )}
          </span>
        )}
        <Button size="sm" onClick={onClose} disabled={!!busy}>
          Cancel
        </Button>
        {canSearch && (
          <Button
            size="sm"
            variant="primary"
            onClick={() => void download()}
            disabled={!canDownload}
          >
            {cachedSelection
              ? busy === 'download'
                ? 'Adding…'
                : 'Add subtitles'
              : busy === 'download'
                ? 'Downloading…'
                : 'Download'}
          </Button>
        )}
      </div>
    </Dialog>
  );
};
