/**
 * Stable error contract shared by all core modules and the public API.
 */
export class ContentError extends Error {
  /**
   * @param {string} code Machine-readable error code.
   * @param {string} message Human-readable description.
   * @param {{cause?: unknown, file?: string, line?: number, column?: number, field?: string, details?: unknown[]}} [options]
   */
  constructor(code, message, options = {}) {
    const location = formatLocation(options);
    super(location ? `${location}: ${message}` : message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ContentError';
    this.code = code;
    this.file = options.file;
    this.line = options.line;
    this.column = options.column;
    this.field = options.field;
    this.details = options.details;
  }
}

/**
 * Format a file/line/column location prefix for diagnostic messages.
 * @param {{file?: string, line?: number, column?: number}} location
 * @returns {string}
 */
export function formatLocation(location = {}) {
  if (typeof location.file !== 'string' || location.file === '') {
    return '';
  }
  const line = Number.isSafeInteger(location.line) && location.line > 0 ? `:${location.line}` : '';
  const column = Number.isSafeInteger(location.column) && location.column > 0 ? `:${location.column}` : '';
  return `${location.file}${line}${column}`;
}

export const ERROR_CODES = Object.freeze({
  INVALID_CONFIG: 'INVALID_CONFIG',
  INVALID_OPTION: 'INVALID_OPTION',
  INVALID_DOCUMENT: 'INVALID_DOCUMENT',
  INVALID_FORMAT: 'INVALID_FORMAT',
  INVALID_ENCODING: 'INVALID_ENCODING',
  INVALID_FILENAME: 'INVALID_FILENAME',
  INVALID_PATH: 'INVALID_PATH',
  INVALID_FRONTMATTER: 'INVALID_FRONTMATTER',
  MISSING_REQUIRED_FIELD: 'MISSING_REQUIRED_FIELD',
  INVALID_FIELD: 'INVALID_FIELD',
  INVALID_DATE_FORMAT: 'INVALID_DATE_FORMAT',
  INVALID_HEADING_LEVEL: 'INVALID_HEADING_LEVEL',
  INVALID_LINK: 'INVALID_LINK',
  INVALID_CONTENT_STRUCTURE: 'INVALID_CONTENT_STRUCTURE',
  SOURCE_NOT_FOUND: 'SOURCE_NOT_FOUND',
  SOURCE_NOT_FILE: 'SOURCE_NOT_FILE',
  SOURCE_EMPTY: 'SOURCE_EMPTY',
  SOURCE_TOO_LARGE: 'SOURCE_TOO_LARGE',
});
