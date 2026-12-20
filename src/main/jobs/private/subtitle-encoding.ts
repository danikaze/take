import { isUtf8 } from 'node:buffer';

import { analyse } from 'chardet';

import type { SubtitleEncoding } from '@shared/media/subtitle-encodings';

/** Subtitle timestamps have many ASCII characters even in non-Latin scripts. */
function utf16Encoding(sample: Buffer): string | undefined {
  if (sample[0] === 0xff && sample[1] === 0xfe) return 'utf-16le';
  if (sample[0] === 0xfe && sample[1] === 0xff) return 'utf-16be';
  let even = 0;
  let odd = 0;
  for (let i = 0; i + 1 < sample.length; i += 2) {
    if (sample[i] === 0) even++;
    if (sample[i + 1] === 0) odd++;
  }
  if (odd >= 8 && odd > even * 4) return 'utf-16le';
  if (even >= 8 && even > odd * 4) return 'utf-16be';
  return undefined;
}

type Detection = { name: string; confidence?: number };

function legacyEncoding(sample: Buffer): Detection {
  const match = analyse(sample).find(
    (candidate) => !/^UTF-|^ASCII$/i.test(candidate.name)
  );
  if (match && match.confidence >= 60) return match;
  // Short Japanese cues often score higher as single-byte European text.
  // Look for repeated full-width kana pairs before trusting that ranking.
  const raw = sample.toString('latin1');
  if (/(?:\x82[\x9f-\xf1]|\x83[\x40-\x7e\x80-\x96]){2}/.test(raw))
    return { name: 'shift_jis' };
  if (/(?:[\xa4\xa5][\xa1-\xf3]){2}/.test(raw)) return { name: 'euc-jp' };
  // Several multibyte encodings tie at 10 for a single ambiguous byte.
  return match && match.confidence > 10 ? match : { name: 'windows-1252' };
}

function detectEncoding(bytes: Buffer): Detection | undefined {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return { name: 'utf-8' };
  // UTF-32LE shares its first two signature bytes with UTF-16LE.
  if (
    bytes.length >= 4 &&
    [0xfffe0000, 0x0000feff].includes(bytes.readUInt32BE())
  )
    return undefined;
  const sample = bytes.subarray(0, 64 * 1024);
  const utf16 = utf16Encoding(sample);
  if (utf16) return { name: utf16 };
  if (bytes.includes(0)) return undefined;
  // ISO-2022-JP uses ASCII escape sequences that pass UTF-8 validation.
  if (bytes.includes('\x1b$B') || bytes.includes('\x1b$@'))
    return { name: 'iso-2022-jp' };
  return isUtf8(bytes) ? { name: 'utf-8' } : legacyEncoding(sample);
}

type Conversion = {
  bytes: Buffer;
  level: 'debug' | 'info' | 'warn';
  summary: string;
  /** Canonical source encoding for comparing lossy legacy copies. */
  sourceEncoding?: string;
};

/** Return one diagnostic for the whole file, never including cue text. */
export function convertSubtitleToUtf8(
  bytes: Buffer,
  choice: SubtitleEncoding = 'auto'
): Conversion {
  if (choice === 'original') {
    if (!bytes.includes(0) && !isUtf8(bytes)) {
      return {
        bytes,
        level: 'warn',
        summary:
          'Kept original bytes. Invalid UTF-8 sequences will appear as � in preview.',
        sourceEncoding: detectEncoding(bytes)?.name,
      };
    }
    if (bytes.includes('�'))
      return {
        bytes,
        level: 'warn',
        summary: 'Kept original bytes. Source text already contains �.',
      };
    return {
      bytes,
      level: 'debug',
      summary: 'Kept original bytes without conversion.',
    };
  }
  const automatic = choice === 'auto';
  const detected: Detection | undefined = automatic
    ? detectEncoding(bytes)
    : { name: choice };
  if (!detected)
    return {
      bytes,
      level: 'warn',
      summary:
        'Automatic detection failed or found an unsupported encoding. Kept original bytes.',
    };
  const { name, confidence } = detected;
  const source = `${automatic ? 'Auto-detected' : 'Manually selected'} ${name}${confidence === undefined ? '' : ' (' + confidence + '% confidence)'}`;
  let text: string;
  let sourceEncoding: string;
  try {
    const decoder = new TextDecoder(name, { fatal: true });
    sourceEncoding = decoder.encoding;
    text = decoder.decode(bytes);
  } catch {
    if (automatic) {
      return {
        bytes,
        level: 'warn',
        summary: `${source}. Decoding failed. Kept original bytes.`,
      };
    }
    // Manual recovery preserves readable parts even when some bytes are invalid.
    text = new TextDecoder(name).decode(bytes);
    return {
      bytes: Buffer.from(text),
      level: 'warn',
      summary: `${source}. Converted to UTF-8 with � replacing invalid sequences.`,
    };
  }
  const unchanged =
    name === 'utf-8' && bytes.length === Buffer.byteLength(text);
  const output = unchanged ? bytes : Buffer.from(text);
  const action = unchanged
    ? 'Already UTF-8'
    : name === 'utf-8'
      ? 'Removed UTF-8 BOM'
      : 'Converted to UTF-8';
  if (text.includes('�'))
    return {
      bytes: output,
      level: 'warn',
      summary: `${source}. ${action}. Source text already contains �.`,
    };
  return {
    bytes: output,
    sourceEncoding,
    level: unchanged ? 'debug' : 'info',
    summary: `${source}. ${action}.`,
  };
}
