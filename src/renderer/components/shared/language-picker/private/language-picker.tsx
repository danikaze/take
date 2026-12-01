import { useState, type FC } from 'react';

import { Button } from '@renderer/components/ui/button';
import { Dialog } from '@renderer/components/ui/dialog';
import { CloseIcon, LanguageFlag } from '@renderer/components/ui/icons';
import { Input } from '@renderer/components/ui/input';
import { MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';
import {
  FLAGGED_LANGUAGE_CODES,
  hasPreferredLanguageFlag,
  ISO_639_1_LANGUAGE_NAMES,
  PREFERRED_LANGUAGE_COUNTRIES,
  STREAM_LANGUAGE_TAGS,
} from '@shared/media/stream-languages';

export const languages = Object.entries(ISO_639_1_LANGUAGE_NAMES)
  .filter(([code]) => hasPreferredLanguageFlag(code))
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

export const multipleLanguages = {
  code: MERGED_SUBTITLE_LANGUAGE,
  name: 'Multiple languages',
};

export const PreferredLanguageFlag: FC<{ code: string }> = ({ code }) => {
  const flagCode = FLAGGED_LANGUAGE_CODES.has(code)
    ? code
    : PREFERRED_LANGUAGE_COUNTRIES[code];

  return (
    <span aria-hidden="true" className="inline-flex h-[12px] w-[18px] shrink-0">
      {code === 'eo' ? (
        <span className="size-full bg-[#008000] outline outline-line">
          <span className="grid size-[6px] place-items-center bg-white text-[5px] leading-none text-[#008000]">
            ★
          </span>
        </span>
      ) : (
        <LanguageFlag code={flagCode} />
      )}
    </span>
  );
};

export type RecentLanguages = {
  codes: readonly string[];
  onChange: (codes: string[]) => void;
};

type LanguagePickerProps = {
  title: string;
  excluded?: readonly string[];
  allowClear?: boolean;
  allowMultiple?: boolean;
  recentLanguages?: RecentLanguages;
  onClose: () => void;
  onSelect: (code: string) => void;
};

/** A searchable list of languages with their flags. */
export const LanguagePicker: FC<LanguagePickerProps> = ({
  title,
  excluded = [],
  allowClear,
  allowMultiple,
  recentLanguages,
  onClose,
  onSelect,
}) => {
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const options = allowMultiple ? [multipleLanguages, ...languages] : languages;
  const results = options.filter(
    ({ code, name }) =>
      !excluded.includes(code) &&
      (name.toLowerCase().includes(query) ||
        code.includes(query) ||
        STREAM_LANGUAGE_TAGS[code]?.includes(query))
  );
  const recentCodes = recentLanguages?.codes ?? [];
  const recentResults = recentCodes.flatMap((code) => {
    const option = results.find((result) => result.code === code);
    return option ? [option] : [];
  });
  const orderedResults = [
    ...recentResults,
    ...results.filter(({ code }) => !recentCodes.includes(code)),
  ];

  function selectLanguage(code: string): void {
    if (
      recentLanguages &&
      code !== multipleLanguages.code &&
      code !== recentCodes[0]
    ) {
      recentLanguages.onChange([
        code,
        ...recentCodes.filter((recent) => recent !== code),
      ]);
    }
    onSelect(code);
  }

  return (
    <Dialog open onClose={onClose} title={title} size="sm">
      <label className="block">
        <span className="sr-only">Search languages</span>
        <Input
          className="w-full"
          type="search"
          autoFocus
          placeholder="Search languages…"
          value={search}
          onChange={setSearch}
        />
      </label>
      {allowClear && (
        <Button className="mt-2" variant="ghost" onClick={() => onSelect('')}>
          Clear language tag
        </Button>
      )}
      {results.length > 0 ? (
        <ul className="mt-2 max-h-[min(16rem,45vh)] overflow-auto">
          {orderedResults.map(({ code, name }) => (
            <li key={code} className="flex items-center gap-1">
              <Button
                className="min-w-0 flex-1"
                variant="ghost"
                onClick={() => selectLanguage(code)}
              >
                <span className="flex w-full items-center gap-2">
                  {code === multipleLanguages.code ? (
                    `${name} (${code})`
                  ) : (
                    <>
                      <PreferredLanguageFlag code={code} />
                      {name}
                    </>
                  )}
                </span>
              </Button>
              {recentLanguages && recentCodes.includes(code) && (
                <Button
                  variant="ghost"
                  square
                  ariaLabel={`Remove ${name} from recent languages`}
                  onClick={() =>
                    recentLanguages.onChange(
                      recentCodes.filter((recent) => recent !== code)
                    )
                  }
                >
                  <CloseIcon size={16} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">No matching languages.</p>
      )}
    </Dialog>
  );
};
