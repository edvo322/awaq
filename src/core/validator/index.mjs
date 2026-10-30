import { ContentError, ERROR_CODES } from '../errors.mjs';
import { DATE_FORMATS, FRONTMATTER_KEY_RE, resolveContentSchema } from '../../../config/content-schema/index.mjs';

const FRONTMATTER_LINE_RE = /^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/;
const HEADING_LINE_RE = /^[ \t]*(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const LINK_TOKEN_RE = /(!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\))/g;
const QUOTED_DATE_RE = /^(["'])(.*)\1$/;

/**
 * Resolve the display file path used in diagnostic messages.
 * @param {object} record
 * @returns {string}
 */
function displayFile(record = {}) {
  return record.path ?? record.name ?? 'untitled.md';
}

/**
 * Determine the 1-based line number of a character offset in a text.
 * @param {string} text
 * @param {number} offset
 * @returns {number}
 */
export function lineAtOffset(text, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

/**
 * Create a located ContentError.
 * @param {string} code
 * @param {string} message
 * @param {{file?: string, line?: number, column?: number, field?: string, details?: unknown[], cause?: unknown}} [location]
 * @returns {ContentError}
 */
export function validationError(code, message, location = {}) {
  return new ContentError(code, message, location);
}

/**
 * Validate a file name against the content naming schema.
 * @param {string} name
 * @param {object} [schema]
 * @returns {string} The validated file name.
 */
export function validateFileName(name, schema = {}) {
  const settings = resolveContentSchema(schema).fileName;
  const file = typeof name === 'string' ? name : '';
  const loc = { file: file || 'untitled.md', field: 'fileName' };
  if (file === '') {
    throw validationError(ERROR_CODES.INVALID_FILENAME, 'File name must be a non-empty string', loc);
  }
  if (/[\/\\]/.test(file) || file === '.' || file === '..') {
    throw validationError(ERROR_CODES.INVALID_FILENAME, `File name must not contain path separators: ${file}`, loc);
  }
  if (!file.endsWith(settings.extension)) {
    throw validationError(
      ERROR_CODES.INVALID_FILENAME,
      `File name must end with "${settings.extension}": ${file}`,
      loc,
    );
  }
  if (file.length > settings.maxLength) {
    throw validationError(
      ERROR_CODES.INVALID_FILENAME,
      `File name exceeds ${settings.maxLength} characters (${file.length}): ${file}`,
      loc,
    );
  }
  const stem = file.slice(0, -settings.extension.length);
  if (stem === '' || stem.trim() === '') {
    throw validationError(ERROR_CODES.INVALID_FILENAME, `File name must have a non-empty stem: ${file}`, loc);
  }
  const forbiddenChars = ['<', '>', ':', '"', '|', '?', '*', '\u0000'];
  for (const char of forbiddenChars) {
    if (file.includes(char)) {
      throw validationError(
        ERROR_CODES.INVALID_FILENAME,
        `File name contains forbidden character ${JSON.stringify(char)}: ${file}`,
        loc,
      );
    }
  }
  if (!settings.allowSpaces && file.includes(' ')) {
    throw validationError(ERROR_CODES.INVALID_FILENAME, `File name must not contain spaces: ${file}`, loc);
  }
  if (!settings.allowUnicode && /[^\x20-\x7E]/.test(file)) {
    throw validationError(ERROR_CODES.INVALID_FILENAME, `File name must be ASCII only: ${file}`, loc);
  }
  const baseStem = stem.split('.')[0].toUpperCase();
  if (settings.forbiddenNames.includes(baseStem)) {
    throw validationError(ERROR_CODES.INVALID_FILENAME, `File name uses a reserved base name: ${file}`, loc);
  }
  if (/\s$/.test(stem) || stem.endsWith('.')) {
    throw validationError(
      ERROR_CODES.INVALID_FILENAME,
      `File name stem must not end with spaces or a dot: ${file}`,
      loc,
    );
  }
  return file;
}

/**
 * Validate a source path for illegal segments and characters.
 * @param {string} raw
 * @param {object} [schema]
 * @returns {string}
 */
export function validateSourcePath(raw, schema = {}) {
  const settings = resolveContentSchema(schema).paths;
  const loc = { file: typeof raw === 'string' ? raw : String(raw), field: 'path' };
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw validationError(ERROR_CODES.INVALID_PATH, 'Source path must be a non-empty string', loc);
  }
  for (const char of settings.forbiddenCharacters) {
    if (raw.includes(char)) {
      if (char === ':' && /^[A-Za-z]:[\\/]/.test(raw)) continue;
      throw validationError(
        ERROR_CODES.INVALID_PATH,
        `Source path contains forbidden character ${JSON.stringify(char)}: ${raw}`,
        loc,
      );
    }
  }
  const segments = raw.split(/[\\/]/);
  for (const segment of segments) {
    if (settings.forbiddenSegments.includes(segment)) {
      throw validationError(
        ERROR_CODES.INVALID_PATH,
        `Source path contains forbidden segment "${segment}": ${raw}`,
        loc,
      );
    }
  }
  return raw;
}

/**
 * Decode a UTF-8 buffer with schema-controlled BOM and encoding checks.
 * @param {Uint8Array} buffer
 * @param {{file?: string, encoding?: string, allowBom?: boolean}} [options]
 * @returns {string}
 */
export function validateEncoding(buffer, options = {}) {
  const file = options.file ?? 'untitled.md';
  if (!(buffer instanceof Uint8Array)) {
    throw validationError(ERROR_CODES.INVALID_ENCODING, 'Input must be a byte buffer for encoding validation', { file });
  }
  const expected = options.encoding ?? 'utf-8';
  if (expected !== 'utf-8') {
    throw validationError(ERROR_CODES.INVALID_ENCODING, `Unsupported encoding "${expected}"; only utf-8 is allowed`, {
      file,
    });
  }
  if (buffer.length >= 3 && buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) {
    if (!options.allowBom) {
      throw validationError(ERROR_CODES.INVALID_ENCODING, 'UTF-8 BOM is not allowed', { file, line: 1 });
    }
  } else if (buffer.length >= 2 && buffer[0] === 0xFF && buffer[1] === 0xFE) {
    throw validationError(ERROR_CODES.INVALID_ENCODING, 'UTF-16LE content is not allowed; expected UTF-8', { file });
  } else if (buffer.length >= 2 && buffer[0] === 0xFE && buffer[1] === 0xFF) {
    throw validationError(ERROR_CODES.INVALID_ENCODING, 'UTF-16BE content is not allowed; expected UTF-8', { file });
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (error) {
    throw validationError(ERROR_CODES.INVALID_ENCODING, 'Content is not valid UTF-8', {
      file,
      cause: error,
    });
  }
}

/**
 * Parse and validate YAML-style frontmatter lines with exact line numbers.
 * @param {string} text
 * @param {object} [schema]
 * @param {{file?: string, lineOffset?: number}} [options]
 * @returns {{frontmatter: Record<string, string>, body: string, bodyStartLine: number}}
 */
