/**
 * Turns uploaded file bytes into text.
 *
 * Spreadsheet exports are not always UTF-8: Excel on Windows saves "CSV" in the
 * Windows-1252 code page, and its "Unicode Text" export is UTF-16 with a byte
 * order mark. Reading those as UTF-8 turns accented names into replacement
 * characters (or, for UTF-16, looks like binary because of the NUL bytes).
 *
 * Returns null when the bytes look binary (NUL bytes outside a UTF-16 file).
 */
export function decodeUpload(buffer: Buffer): string | null {
  if (buffer.length >= 2) {
    if (buffer[0] === 0xff && buffer[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(buffer.subarray(2));
    }
    if (buffer[0] === 0xfe && buffer[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(buffer.subarray(2));
    }
  }
  // Binary files (spreadsheets, images, archives) contain NUL bytes; text data never does.
  if (buffer.includes(0)) return null;
  try {
    // ignoreBOM: false (the default) strips a UTF-8 byte order mark.
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // Not valid UTF-8: the common case is a Windows-1252 (Western European) export.
    return new TextDecoder('windows-1252').decode(buffer);
  }
}
