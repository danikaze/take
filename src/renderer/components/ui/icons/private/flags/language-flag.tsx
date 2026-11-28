import * as flags from 'country-flag-icons/react/3x2';
import type { FC } from 'react';

import {
  normalizeCountryCode,
  SINGLE_FLAG_LANGUAGES,
} from '@renderer/shared/normalize-country-code';
import { MERGED_SUBTITLE_LANGUAGE } from '@shared/jobs';

import type { IconProps } from '../icon-base';

type CountryFlagKey = Exclude<keyof typeof flags, 'default'>;

/** Flag pairs used for bare language tags with multiple common regions. */
const LANGUAGE_FLAG_PAIRS = new Map<
  string,
  readonly [CountryFlagKey, CountryFlagKey]
>([
  ['ar', ['SA', 'EG']],
  ['en', ['US', 'GB']],
  ['es', ['ES', 'MX']],
  ['pt', ['PT', 'BR']],
  ['fr', ['FR', 'CA']],
  ['de', ['DE', 'AT']],
  ['nl', ['NL', 'BE']],
  ['zh', ['CN', 'TW']],
]);

const languageNames = new Intl.DisplayNames('en', { type: 'language' });
const titleLanguageCodes = new Map<string, string>();
for (const code of [...SINGLE_FLAG_LANGUAGES, ...LANGUAGE_FLAG_PAIRS.keys()]) {
  const name = languageNames.of(code);
  if (name) {
    titleLanguageCodes.set(name.toLowerCase(), code);
  }
}

/** Finds the supported languages named in a merged track title. */
function getTitleLanguageCodes(streamTitle?: string): readonly string[] {
  if (!streamTitle) return [];
  const codes = new Set<string>();
  for (const part of streamTitle.split('+')) {
    const code = titleLanguageCodes.get(part.trim().toLowerCase());
    if (code) {
      codes.add(code);
    }
  }
  return [...codes];
}

/** Props for {@link LanguageFlag}. The size is the flag's width in pixels. */
type LanguageFlagProps = IconProps & {
  /** A country code or the language tag attached to a media stream. */
  code?: string;
  /** A multilingual track title such as "English + Japanese". */
  streamTitle?: string;
};

/** Finds an optional flag pair for a bare, canonicalized language code. */
function getLanguageFlagPair(code: string | undefined) {
  const tag = code?.trim();
  if (!tag || !/^[a-z]{2,3}$/i.test(tag)) return undefined;
  return LANGUAGE_FLAG_PAIRS.get(new Intl.Locale(tag).language);
}

/** Renders a rectangular country flag or a diagonal language flag pair. */
export const LanguageFlag: FC<LanguageFlagProps> = ({
  code,
  streamTitle,
  size = 18,
  className,
  title,
}) => {
  const country = normalizeCountryCode(code);
  const width = size;
  const height = (size * 2) / 3;
  const role = title ? 'img' : 'presentation';
  const ariaHidden = title ? undefined : true;

  if (code?.trim().toLowerCase() === MERGED_SUBTITLE_LANGUAGE) {
    const languages = getTitleLanguageCodes(streamTitle);
    if (languages.length === 0) return null;
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-0.5 ${className ?? ''}`}
        role={role}
        aria-label={title}
        aria-hidden={ariaHidden}
      >
        {languages.map((language) => (
          <LanguageFlag key={language} code={language} size={size} />
        ))}
      </span>
    );
  }

  if (country) {
    const key = country.replaceAll('-', '_') as CountryFlagKey;
    const Flag = flags[key];
    if (!Flag) return null;
    return (
      <Flag
        width={width}
        height={height}
        className={`outline outline-line ${className ?? ''}`}
        title={title}
        role={role}
        aria-hidden={ariaHidden}
        data-country={country}
      />
    );
  }

  const pair = getLanguageFlagPair(code);
  if (!pair) return null;
  const [upperLeft, lowerRight] = pair;
  const UpperLeftFlag = flags[upperLeft];
  const LowerRightFlag = flags[lowerRight];
  return (
    <span
      className={`relative inline-block shrink-0 outline outline-line ${className ?? ''}`}
      style={{ width, height }}
      role={role}
      aria-label={title}
      aria-hidden={ariaHidden}
    >
      <LowerRightFlag
        width={width}
        height={height}
        aria-hidden
        data-country={lowerRight}
      />
      <UpperLeftFlag
        width={width}
        height={height}
        className="absolute inset-0"
        style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
        aria-hidden
        data-country={upperLeft}
      />
    </span>
  );
};
