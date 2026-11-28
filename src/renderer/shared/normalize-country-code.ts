import { hasFlag } from 'country-flag-icons';

/** Defaults for bare language tags with a conventional regional flag. */
const LANGUAGE_COUNTRIES = new Map([
  ['bg', 'BG'],
  ['cs', 'CZ'],
  ['da', 'DK'],
  ['el', 'GR'],
  ['et', 'EE'],
  ['fi', 'FI'],
  ['he', 'IL'],
  ['hr', 'HR'],
  ['hu', 'HU'],
  ['id', 'ID'],
  ['is', 'IS'],
  ['it', 'IT'],
  ['ja', 'JP'],
  ['ka', 'GE'],
  ['ko', 'KR'],
  ['lt', 'LT'],
  ['lv', 'LV'],
  ['ms', 'MY'],
  ['nb', 'NO'],
  ['nn', 'NO'],
  ['no', 'NO'],
  ['pl', 'PL'],
  ['ro', 'RO'],
  ['sk', 'SK'],
  ['sl', 'SI'],
  ['sv', 'SE'],
  ['th', 'TH'],
  ['tr', 'TR'],
  ['uk', 'UA'],
  ['vi', 'VN'],
]);

/** Bare language tags with a single default flag. */
export const SINGLE_FLAG_LANGUAGES = [...LANGUAGE_COUNTRIES.keys()];

const languageNames = new Intl.DisplayNames('en', {
  type: 'language',
  fallback: 'none',
});

/**
 * Resolves country codes and language tags to an available flag. An uppercase
 * country code is explicit; a lowercase tag such as `sv` is read as a
 * language first. Locale regions take precedence over language defaults.
 */
export function normalizeCountryCode(code?: string): string | undefined {
  const tag = code?.trim().replaceAll('_', '-');
  if (!tag) return undefined;

  const upper = tag.toUpperCase();
  if (tag === 'UK') {
    return 'GB';
  }
  if (hasFlag(upper) && (tag === upper || tag.includes('-'))) {
    return upper;
  }

  try {
    const { language, region } = new Intl.Locale(tag);
    if (language === 'mul' || language === 'und' || language === 'zxx') {
      return undefined;
    }
    if (region) {
      return hasFlag(region) ? region : undefined;
    }
    const country = LANGUAGE_COUNTRIES.get(language);
    if (country) {
      return country;
    }
    if (!languageNames.of(language) && hasFlag(upper)) {
      return upper;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
