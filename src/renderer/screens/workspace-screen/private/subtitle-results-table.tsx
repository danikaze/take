import { useState, type FC } from 'react';

import { PreferredLanguageFlag } from '@renderer/components/shared/language-picker';
import {
  ChevronDownIcon,
  FlagIcon,
  HearingImpairedIcon,
  InfoIcon,
  LanguageFlag,
} from '@renderer/components/ui/icons';
import { TooltipIcon } from '@renderer/components/ui/tooltip-icon';
import type { SubtitleMatch } from '@shared/api/subtitle-connections';
import { ISO_639_1_LANGUAGE_NAMES } from '@shared/media/stream-languages';

const languageNames = new Intl.DisplayNames('en', {
  type: 'language',
  fallback: 'none',
});
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});
const fpsFormat = new Intl.NumberFormat('en', {
  maximumFractionDigits: 3,
  useGrouping: false,
});
const rowClassName =
  'grid grid-cols-[2rem_1.75rem_2.75rem_minmax(0,1fr)_7rem] items-center';

function languageName(code: string): string {
  try {
    return ISO_639_1_LANGUAGE_NAMES[code] ?? languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

type SortColumn = 'language' | 'name';
type SortDirection = 'ascending' | 'descending';

export const SubtitleResultsTable: FC<{
  matches: readonly SubtitleMatch[];
  videoFps?: number;
  checked: readonly number[];
  downloaded: readonly number[];
  disabled: boolean;
  onChange: (checked: number[]) => void;
}> = ({ matches, videoFps, checked, downloaded, disabled, onChange }) => {
  const [sort, setSort] = useState<{
    column: SortColumn;
    direction: SortDirection;
  }>();
  const [anchor, setAnchor] = useState<number>();
  const rows = sort
    ? matches.toSorted((a, b) => {
        const compare =
          sort.column === 'language'
            ? collator.compare(
                languageName(a.language),
                languageName(b.language)
              )
            : collator.compare(a.name, b.name);
        return sort.direction === 'ascending' ? compare : -compare;
      })
    : matches;
  const selected = new Set(checked);
  const completed = new Set(downloaded);
  const allChecked =
    rows.length > 0 && rows.every(({ id }) => selected.has(id));
  const partlyChecked = !allChecked && rows.some(({ id }) => selected.has(id));

  function toggleRow(
    index: number,
    shift: boolean,
    checkedAfterClick: boolean
  ) {
    const row = rows[index]!;
    const anchorIndex = shift ? rows.findIndex(({ id }) => id === anchor) : -1;
    const start = anchorIndex < 0 ? index : Math.min(index, anchorIndex);
    const end = anchorIndex < 0 ? index : Math.max(index, anchorIndex);
    for (const { id } of rows.slice(start, end + 1)) {
      if (checkedAfterClick) selected.add(id);
      else selected.delete(id);
    }
    setAnchor(row.id);
    onChange([...selected]);
  }

  function changeSort(column: SortColumn) {
    setSort((previous) => ({
      column,
      direction:
        previous?.column !== column
          ? (previous?.direction ?? 'ascending')
          : previous.direction === 'ascending'
            ? 'descending'
            : 'ascending',
    }));
  }

  return (
    <table
      role="table"
      aria-label="Subtitle search results"
      className="block w-full rounded border border-line text-sm"
    >
      <thead
        role="rowgroup"
        className="block overflow-hidden border-b border-line [scrollbar-gutter:stable]"
      >
        <tr role="row" className={rowClassName}>
          <th
            scope="col"
            role="columnheader"
            className="flex justify-center has-[:focus-visible]:bg-line-soft"
          >
            <input
              type="checkbox"
              className="outline-none"
              aria-label="Select all loaded subtitles"
              checked={allChecked}
              ref={(element) => {
                if (element) element.indeterminate = partlyChecked;
              }}
              disabled={disabled || rows.length === 0}
              onChange={() => {
                setAnchor(undefined);
                onChange(
                  allChecked || partlyChecked ? [] : rows.map(({ id }) => id)
                );
              }}
            />
          </th>
          <th
            scope="col"
            role="columnheader"
            aria-label="Download status"
            title="Download status"
            className="flex justify-center text-ink-soft"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              width={16}
              height={16}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 2v8m-3-3 3 3 3-3M3 13h10" />
            </svg>
          </th>
          {(
            [
              ['language', 'Language'],
              ['name', 'Subtitle name'],
            ] as const
          ).map(([column, label]) => {
            const direction =
              sort?.column === column ? sort.direction : undefined;
            return (
              <th
                key={column}
                scope="col"
                role="columnheader"
                aria-sort={direction}
              >
                <button
                  type="button"
                  aria-label={label}
                  title={column === 'language' ? label : undefined}
                  className={`flex w-full items-center gap-1 px-1 py-1.5 text-xs font-semibold text-ink-soft hover:text-ink ${column === 'language' ? 'justify-center' : 'text-left'}`}
                  disabled={disabled}
                  onClick={() => changeSort(column)}
                >
                  {column === 'language' ? <FlagIcon size={16} /> : label}
                  {direction && (
                    <ChevronDownIcon
                      size={12}
                      className={
                        direction === 'ascending' ? 'rotate-180' : undefined
                      }
                    />
                  )}
                </button>
              </th>
            );
          })}
          <th
            scope="col"
            role="columnheader"
            className="px-1 text-left text-xs font-semibold text-ink-soft"
          >
            Info
          </th>
        </tr>
      </thead>
      <tbody
        role="rowgroup"
        tabIndex={0}
        className="block max-h-[min(18rem,38vh)] overflow-auto [scrollbar-gutter:stable]"
      >
        {rows.map(
          (
            { id, language, name, release, fps, hearingImpaired, cached },
            index
          ) => {
            const label = languageName(language);
            const fpsMismatch =
              fps !== undefined &&
              videoFps !== undefined &&
              Number.isFinite(videoFps) &&
              videoFps > 0 &&
              Math.abs(videoFps - fps) >
                0.02 + Number.EPSILON * Math.max(videoFps, fps);
            return (
              <tr
                key={id}
                role="row"
                className={`${rowClassName} border-b border-line-soft last:border-b-0`}
              >
                <td
                  role="cell"
                  className="flex justify-center has-[:focus-visible]:bg-line-soft"
                >
                  <input
                    type="checkbox"
                    className="outline-none"
                    aria-label={name}
                    checked={selected.has(id)}
                    disabled={disabled}
                    onChange={(event) => {
                      const click = event.nativeEvent;
                      toggleRow(
                        index,
                        'shiftKey' in click && click.shiftKey === true,
                        event.currentTarget.checked
                      );
                    }}
                  />
                </td>
                <td role="cell" className="flex justify-center">
                  {(cached || completed.has(id)) && (
                    <span
                      role="img"
                      aria-label="Available locally"
                      title="Available locally"
                      className="text-accent"
                    >
                      ✓
                    </span>
                  )}
                </td>
                <td
                  role="cell"
                  className="flex items-center justify-center px-1"
                  title={label}
                >
                  {language.includes('-') ? (
                    <LanguageFlag code={language} />
                  ) : (
                    <PreferredLanguageFlag code={language.toLowerCase()} />
                  )}
                  <span className="sr-only">{label}</span>
                </td>
                <td
                  role="cell"
                  className="min-w-0 px-1 py-1.5 text-left break-all"
                >
                  {name}
                </td>
                <td
                  role="cell"
                  className="grid grid-cols-[14px_14px_minmax(0,1fr)] items-center gap-1 px-1 text-left text-xs whitespace-nowrap text-ink-soft"
                >
                  {release ? (
                    <TooltipIcon align="end" label="Release name">
                      {release}
                    </TooltipIcon>
                  ) : (
                    <InfoIcon size={14} className="opacity-0" />
                  )}
                  {hearingImpaired ? (
                    <TooltipIcon
                      icon="hearingImpaired"
                      label="Hearing-impaired subtitles"
                    >
                      Includes sound cues and other captions for deaf or
                      hard-of-hearing viewers.
                    </TooltipIcon>
                  ) : (
                    <HearingImpairedIcon size={14} className="opacity-0" />
                  )}
                  {fps !== undefined && (
                    <span
                      className={
                        fpsMismatch
                          ? 'tabular-nums text-danger'
                          : 'tabular-nums'
                      }
                    >
                      {fpsFormat.format(fps)}fps
                    </span>
                  )}
                </td>
              </tr>
            );
          }
        )}
      </tbody>
    </table>
  );
};
