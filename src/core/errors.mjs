/**
 * Stable error contract shared by all core modules, CLI and the public API.
 */
export const ERROR_CODES = Object.freeze({
  INVALID_CONFIG: 'INVALID_CONFIG',
  CONFIG_NOT_FOUND: 'CONFIG_NOT_FOUND',
  INVALID_CONFIG_JSON: 'INVALID_CONFIG_JSON',
  INVALID_SCHEMA: 'INVALID_SCHEMA',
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
  BROKEN_REFERENCE: 'BROKEN_REFERENCE',
  INVALID_CONTENT_STRUCTURE: 'INVALID_CONTENT_STRUCTURE',
  SOURCE_NOT_FOUND: 'SOURCE_NOT_FOUND',
  SOURCE_NOT_FILE: 'SOURCE_NOT_FILE',
  SOURCE_EMPTY: 'SOURCE_EMPTY',
  SOURCE_TOO_LARGE: 'SOURCE_TOO_LARGE',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  IO_ERROR: 'IO_ERROR',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
});

/**
 * Exit codes exposed by the CLI and suggested for callers of the public API.
 * All failure categories map to 1 so callers can rely on a single, stable failure code.
 */
export const EXIT_CODES = Object.freeze({
  SUCCESS: 0,
  FAILURE: 1,
});

/** @type {Readonly<Record<string, number>>} */
export const ERROR_EXIT_CODES = Object.freeze(
  Object.fromEntries(Object.values(ERROR_CODES).map((code) => [code, EXIT_CODES.FAILURE])),
);

export const ERROR_CATEGORIES = Object.freeze({
  configuration: [
    ERROR_CODES.INVALID_CONFIG,
    ERROR_CODES.CONFIG_NOT_FOUND,
    ERROR_CODES.INVALID_CONFIG_JSON,
    ERROR_CODES.INVALID_SCHEMA,
    ERROR_CODES.INVALID_OPTION,
  ],
  filesystem: [
    ERROR_CODES.SOURCE_NOT_FOUND,
    ERROR_CODES.SOURCE_NOT_FILE,
    ERROR_CODES.SOURCE_EMPTY,
    ERROR_CODES.SOURCE_TOO_LARGE,
    ERROR_CODES.PERMISSION_DENIED,
    ERROR_CODES.IO_ERROR,
  ],
  content: [
    ERROR_CODES.INVALID_DOCUMENT,
    ERROR_CODES.INVALID_ENCODING,
    ERROR_CODES.INVALID_FILENAME,
    ERROR_CODES.INVALID_PATH,
    ERROR_CODES.INVALID_FRONTMATTER,
    ERROR_CODES.MISSING_REQUIRED_FIELD,
    ERROR_CODES.INVALID_FIELD,
    ERROR_CODES.INVALID_DATE_FORMAT,
    ERROR_CODES.INVALID_HEADING_LEVEL,
    ERROR_CODES.INVALID_LINK,
    ERROR_CODES.BROKEN_REFERENCE,
    ERROR_CODES.INVALID_CONTENT_STRUCTURE,
  ],
  output: [ERROR_CODES.INVALID_FORMAT],
  unexpected: [ERROR_CODES.UNKNOWN_ERROR],
});

/**
 * Format a file/line/column location prefix for diagnostic messages.
 * @param {{file?: string, line?: number, column?: number}} location
 * @returns {string}
 */
export function formatLocation(location = {}) {
  if (!location || typeof location.file !== 'string' || location.file === '') {
    return '';
  }
  const line = Number.isSafeInteger(location.line) && location.line > 0 ? `:${location.line}` : '';
  const column = Number.isSafeInteger(location.column) && location.column > 0 ? `:${location.column}` : '';
  return `${location.file}${line}${column}`;
}

/**
 * Structured, machine-readable error used across the entire codebase.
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
    this.code = typeof code === 'string' && code !== '' ? code : ERROR_CODES.UNKNOWN_ERROR;
    this.file = options.file;
    this.line = options.line;
    this.column = options.column;
    this.field = options.field;
    this.details = options.details;
  }

  /**
   * Return a structured diagnostic object suitable for JSON output or logging.
   * @returns {{name: string, code: string, message: string, file?: string, line?: number, column?: number, field?: string, details?: unknown[]}}
   */
  toJSON() {
    const result = { name: this.name, code: this.code, message: this.message };
    for (const key of ['file', 'line', 'column', 'field', 'details']) {
      if (this[key] !== undefined) result[key] = this[key];
    }
    return result;
  }

  /**
   * Create a copy enriched with additional diagnostic context, keeping the original code and cause.
   * @param {{file?: string, line?: number, column?: number, field?: string}} context
   * @returns {ContentError}
   */
  withContext(context = {}) {
    return new ContentError(this.code, stripLocation(this.message), {
      ...context,
      ...this,
      cause: this.cause,
    });
  }
}

/**
 * Remove a leading formatted location prefix from a message.
 * @param {string} message
 * @returns {string}
 */
function stripLocation(message) {
  return typeof message === 'string' ? message.replace(/^[^:]+:\d+(?::\d+)?: /, '') : String(message);
}

/**
 * @param {unknown} value
 * @returns {value is ContentError}
 */
export function isContentError(value) {
  return value instanceof ContentError;
}

/**
 * Map Node.js filesystem error codes to stable project error codes.
 * @param {string | undefined} nodeCode
 * @returns {string}
 */
export function codeFromSystemError(nodeCode) {
  switch (nodeCode) {
    case 'ENOENT':
    case 'ENOTDIR':
      return ERROR_CODES.SOURCE_NOT_FOUND;
    case 'EACCES':
    case 'EPERM':
      return ERROR_CODES.PERMISSION_DENIED;
    case 'EISDIR':
      return ERROR_CODES.SOURCE_NOT_FILE;
    case 'ENOSPC':
    case 'EMFILE':
    case 'ENFILE':
    case 'ELOOP':
    case 'ENAMETOOLONG':
      return ERROR_CODES.IO_ERROR;
    default:
      return ERROR_CODES.IO_ERROR;
  }
}

/**
 * Convert any thrown value into a ContentError without losing diagnostic context.
 * @param {unknown} error
 * @param {{file?: string, line?: number, column?: number, field?: string, code?: string}} [context]
 * @returns {ContentError}
 */
export function normalizeError(error, context = {}) {
  if (isContentError(error)) {
    return context.file || context.line || context.column || context.field
      ? error.withContext(context)
      : error;
  }
  if (error instanceof Error) {
    const systemCode = typeof error.code === 'string' ? error.code : undefined;
    const code = context.code ?? (systemCode ? codeFromSystemError(systemCode) : ERROR_CODES.UNKNOWN_ERROR);
    return new ContentError(code, error.message, {
      ...context,
      cause: error,
    });
  }
  return new ContentError(context.code ?? ERROR_CODES.UNKNOWN_ERROR, String(error), context);
}

/**
 * Format an error as a consistent single-line diagnostic: `[CODE] file:line:column: message`.
 * @param {unknown} error
 * @returns {string}
 */
export function formatError(error) {
  const normalized = normalizeError(error);
  const message = stripLocation(normalized.message);
  const location = formatLocation(normalized);
  const suffix = normalized.field ? ` [field: ${normalized.field}]` : '';
  return `[${normalized.code}] ${location ? `${location}: ` : ''}${message}${suffix}`;
}

/**
 * Resolve the process exit code for a given error.
 * @param {unknown} error
 * @returns {number}
 */
export function exitCodeForError(error) {
  const normalized = normalizeError(error);
  return ERROR_EXIT_CODES[normalized.code] ?? EXIT_CODES.FAILURE;
}
