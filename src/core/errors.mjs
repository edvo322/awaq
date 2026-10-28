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

export const ERROR_CODES = Object.freeze({
  INVALID_CONFIG: 'INVALID_CONFIG',
  INVALID_OPTION: 'INVALID_OPTION',
  INVALID_DOCUMENT: 'INVALID_DOCUMENT',
  INVALID_FORMAT: 'INVALID_FORMAT',
  SOURCE_NOT_FOUND: 'SOURCE_NOT_FOUND',
  SOURCE_NOT_FILE: 'SOURCE_NOT_FILE',
  SOURCE_EMPTY: 'SOURCE_EMPTY',
  SOURCE_TOO_LARGE: 'SOURCE_TOO_LARGE',
});
