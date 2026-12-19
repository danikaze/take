import { isUtf8 } from 'node:buffer';

import { analyse } from 'chardet';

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

function legacyEncoding(sample: Buffer): string {
  const match = analyse(sample).find(
    (candidate) => !/^UTF-|^ASCII$/i.test(candidate.name)
  );
  if (match && match.confidence >= 60) return match.name;
  // Short Japanese cues often score higher as single-byte European text.
  // Look for repeated full-width kana pairs before trusting that ranking.
  const raw = sample.toString('latin1');
  if (/(?:\x82[\x9f-\xf1]|\x83[\x40-\x7e\x80-\x96]){2}/.test(raw))
    return 'shift_jis';
  if (/(?:[\xa4\xa5][\xa1-\xf3]){2}/.test(raw)) return 'euc-jp';
  // Several multibyte encodings tie at 10 for a single ambiguous byte.
  return match && match.confidence > 10 ? match.name : 'windows-1252';
}

/** Normalize only the encoding. Do not parse or reserialize subtitle markup. */
export function convertSubtitleToUtf8(bytes: Buffer): Buffer {
  const sample = bytes.subarray(0, 64 * 1024);
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return isUtf8(bytes) ? bytes.subarray(3) : bytes;
  }
  // UTF-32LE shares its first two signature bytes with UTF-16LE.
  if (
    bytes.length >= 4 &&
    [0xfffe0000, 0x0000feff].includes(bytes.readUInt32BE())
  )
    return bytes;
  let encoding = utf16Encoding(sample);
  if (!encoding) {
    if (bytes.includes(0)) return bytes;
    // ISO-2022-JP uses ASCII escape sequences that pass UTF-8 validation.
    if (bytes.includes('\x1b$B') || bytes.includes('\x1b$@')) {
      encoding = 'iso-2022-jp';
    } else {
      if (isUtf8(bytes)) return bytes;
      encoding = legacyEncoding(sample);
    }
  }
  try {
    return Buffer.from(
      new TextDecoder(encoding, { fatal: true }).decode(bytes)
    );
  } catch {
    // Avoid replacing undecodable characters with U+FFFD.
    return bytes;
  }
}
