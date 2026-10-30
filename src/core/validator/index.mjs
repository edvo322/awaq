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
