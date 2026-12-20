import { isOneOf } from '@shared/utils/one-of';

/** Source encodings supported by the main process's TextDecoder. */
export const SUBTITLE_ENCODINGS = [
  { value: 'auto', label: 'Auto-detect' },
  { value: 'utf-8', label: 'UTF-8' },
  { value: 'utf-16le', label: 'UTF-16 LE' },
  { value: 'utf-16be', label: 'UTF-16 BE' },
  { value: 'windows-1252', label: 'Western (Windows 1252 / ISO 8859-1)' },
  { value: 'shift_jis', label: 'Japanese (Shift JIS / CP932)' },
  { value: 'iso-2022-jp', label: 'Japanese (ISO-2022-JP)' },
  { value: 'euc-jp', label: 'Japanese (EUC-JP)' },
  { value: 'gbk', label: 'Simplified Chinese (GBK)' },
  { value: 'gb18030', label: 'Simplified Chinese (GB18030)' },
  { value: 'big5', label: 'Traditional Chinese (Big5)' },
  { value: 'euc-kr', label: 'Korean (EUC-KR)' },
  { value: 'windows-1256', label: 'Arabic (Windows 1256)' },
  { value: 'iso-8859-6', label: 'Arabic (ISO 8859-6)' },
  { value: 'windows-1257', label: 'Baltic (Windows 1257)' },
  { value: 'iso-8859-4', label: 'Baltic (ISO 8859-4)' },
  { value: 'iso-8859-13', label: 'Baltic (ISO 8859-13)' },
  { value: 'iso-8859-14', label: 'Celtic (ISO 8859-14)' },
  { value: 'windows-1250', label: 'Central European (Windows 1250)' },
  { value: 'iso-8859-2', label: 'Central European (ISO 8859-2)' },
  { value: 'windows-1251', label: 'Cyrillic (Windows 1251)' },
  { value: 'iso-8859-5', label: 'Cyrillic (ISO 8859-5)' },
  { value: 'ibm866', label: 'Cyrillic (CP866)' },
  { value: 'koi8-r', label: 'Cyrillic (KOI8-R)' },
  { value: 'koi8-u', label: 'Cyrillic (KOI8-U)' },
  { value: 'x-mac-cyrillic', label: 'Cyrillic (Mac)' },
  { value: 'windows-1253', label: 'Greek (Windows 1253)' },
  { value: 'iso-8859-7', label: 'Greek (ISO 8859-7)' },
  { value: 'windows-1255', label: 'Hebrew (Windows 1255)' },
  { value: 'iso-8859-8', label: 'Hebrew (ISO 8859-8)' },
  { value: 'iso-8859-10', label: 'Nordic (ISO 8859-10)' },
  { value: 'iso-8859-3', label: 'South European (ISO 8859-3)' },
  { value: 'windows-874', label: 'Thai (Windows 874)' },
  { value: 'windows-1254', label: 'Turkish (Windows 1254)' },
  { value: 'windows-1258', label: 'Vietnamese (Windows 1258)' },
  { value: 'iso-8859-15', label: 'Western (ISO 8859-15)' },
  { value: 'macintosh', label: 'Western (Mac Roman)' },
] as const;

export type SubtitleEncoding = (typeof SUBTITLE_ENCODINGS)[number]['value'];
/** Restoring an embedded track is a UI action, never a file encoding. */
export type SubtitleEncodingChoice = SubtitleEncoding | 'original';
export const isSubtitleEncoding = isOneOf(
  SUBTITLE_ENCODINGS.map(({ value }) => value)
);
