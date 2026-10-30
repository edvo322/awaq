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
export function validateFrontmatter(text, schema = {}, options = {}) {
  const settings = resolveContentSchema(schema).frontmatter;
  const file = options.file ?? 'untitled.md';
  const lineOffset = options.lineOffset ?? 0;
  const lines = text.split(/\r?\n/);
  const first = lines[0] ?? '';
  const hasBom = first.charCodeAt(0) === 0xFEFF;
  const startLine = lineOffset + 1;
  const firstLine = hasBom ? first.slice(1) : first;

  if (!/^---[ \t]*$/.test(firstLine)) {
    if (settings.requireFrontmatter !== false && schema.structure?.requireFrontmatter !== false) {
      throw validationError(ERROR_CODES.MISSING_REQUIRED_FIELD, 'Missing required frontmatter block ("---")', {
        file,
        line: startLine,
        field: 'frontmatter',
      });
    }
    return { frontmatter: {}, body: text, bodyStartLine: startLine };
  }

  const frontmatter = {};
  const declaredFields = new Set();
  let closingIndex = -1;
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = lineOffset + i + 1;
    if (/^---[ \t]*$/.test(line)) {
      closingIndex = i;
      break;
    }
    if (/^[ \t]*$/.test(line)) continue;

    const field = FRONTMATTER_LINE_RE.exec(line.trim());
    if (!field) {
      throw validationError(ERROR_CODES.INVALID_FRONTMATTER, `Malformed frontmatter line: ${line.trim()}`, {
        file,
        line: lineNo,
        field: 'frontmatter',
      });
    }
    const [, key, rawValue] = field;
    if (!FRONTMATTER_KEY_RE.test(key)) {
      throw validationError(ERROR_CODES.INVALID_FRONTMATTER, `Invalid frontmatter key: ${key}`, {
        file,
        line: lineNo,
        field: key,
      });
    }
    if (declaredFields.has(key)) {
      throw validationError(ERROR_CODES.INVALID_FRONTMATTER, `Duplicate frontmatter key: ${key}`, {
        file,
        line: lineNo,
        field: key,
      });
    }
    declaredFields.add(key);
    if (declaredFields.size > settings.maxFields) {
      throw validationError(
        ERROR_CODES.INVALID_FRONTMATTER,
        `Frontmatter exceeds ${settings.maxFields} fields`,
        { file, line: lineNo },
      );
    }
    const known = settings.required.includes(key) || settings.optional.includes(key);
    if (!known && !settings.allowUnknown && schema.allowUnknown !== true) {
      throw validationError(ERROR_CODES.INVALID_FIELD, `Unknown frontmatter field: ${key}`, {
        file,
        line: lineNo,
        field: key,
      });
    }
    frontmatter[key] = rawValue.trim().replace(QUOTED_DATE_RE, '$2');
  }

  if (closingIndex === -1) {
    throw validationError(ERROR_CODES.INVALID_FRONTMATTER, 'Unclosed frontmatter block (missing "---")', {
      file,
      line: startLine,
      field: 'frontmatter',
    });
  }

  for (const required of settings.required) {
    if (!declaredFields.has(required)) {
      throw validationError(ERROR_CODES.MISSING_REQUIRED_FIELD, `Missing required frontmatter field: ${required}`, {
        file,
        line: startLine,
        field: required,
      });
    }
    if (frontmatter[required] === '') {
      throw validationError(ERROR_CODES.INVALID_FIELD, `Required frontmatter field is empty: ${required}`, {
        file,
        line: startLine,
        field: required,
      });
    }
  }

  if (settings.required.includes('title') && frontmatter.title.length > settings.maxTitleLength) {
    throw validationError(
      ERROR_CODES.INVALID_FIELD,
      `Frontmatter title exceeds ${settings.maxTitleLength} characters`,
      { file, line: startLine, field: 'title' },
    );
  }

  for (const dateField of settings.dateFields) {
    if (frontmatter[dateField] === undefined || frontmatter[dateField] === '') continue;
    const pattern = DATE_FORMATS[settings.dateFormat] ?? DATE_FORMATS['YYYY-MM-DD'];
    const value = frontmatter[dateField];
    if (!pattern.test(value)) {
      throw validationError(
        ERROR_CODES.INVALID_DATE_FORMAT,
        `Frontmatter "${dateField}" must use ${settings.dateFormat} format: ${value}`,
        { file, line: startLine, field: dateField },
      );
    }
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      throw validationError(
        ERROR_CODES.INVALID_DATE_FORMAT,
        `Frontmatter "${dateField}" is not a real calendar date: ${value}`,
        { file, line: startLine, field: dateField },
      );
    }
  }

  const body = lines.slice(closingIndex + 1).join('\n');
  return { frontmatter, body, bodyStartLine: lineOffset + closingIndex + 2 };
}

/**
 * Validate heading levels and structure in a Markdown body.
 * @param {string} body
 * @param {object} [schema]
 * @param {{file?: string, lineOffset?: number}} [options]
 * @returns {{headings: Array<{level: number, text: string, line: number}>}}
 */
export function validateHeadings(body, schema = {}, options = {}) {
  const settings = resolveContentSchema(schema).structure;
  const file = options.file ?? 'untitled.md';
  const lineOffset = options.lineOffset ?? 0;
  const lines = body.split(/\r?\n/);
  const headings = [];
  let inFence = false;
  let fenceChar = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = lineOffset + i + 1;
    const fence = /^[ \t]*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (!inFence) {
        inFence = true;
        fenceChar = fence[1][0];
      } else if (fence[1][0] === fenceChar) {
        inFence = false;
      }
      continue;
    }
    if (inFence) continue;

    const match = HEADING_LINE_RE.exec(line);
    if (!match) continue;
    const level = match[1].length;
    const text = match[2].trim();
    if (level < settings.minHeadingLevel || level > settings.maxHeadingLevel) {
      throw validationError(
        ERROR_CODES.INVALID_HEADING_LEVEL,
        `Heading level ${level} is outside allowed range ${settings.minHeadingLevel}-${settings.maxHeadingLevel}`,
        { file, line: lineNo },
      );
    }
    if (text.length > settings.maxHeadingLength) {
      throw validationError(
        ERROR_CODES.INVALID_CONTENT_STRUCTURE,
        `Heading exceeds ${settings.maxHeadingLength} characters`,
        { file, line: lineNo },
      );
    }
    headings.push({ level, text, line: lineNo });
  }

  const h1s = headings.filter((heading) => heading.level === 1);
  if (settings.requireH1 && h1s.length === 0) {
    throw validationError(ERROR_CODES.INVALID_CONTENT_STRUCTURE, 'Document must contain a level-1 heading', {
      file,
      line: lineOffset + 1,
    });
  }
  if (settings.requireSingleH1 && h1s.length > 1) {
    throw validationError(
      ERROR_CODES.INVALID_CONTENT_STRUCTURE,
      `Document must contain exactly one level-1 heading (found ${h1s.length})`,
      { file, line: h1s[1].line },
    );
  }
  return { headings };
}

/**
 * Validate Markdown link and image destinations.
 * @param {string} body
 * @param {object} [schema]
 * @param {{file?: string, lineOffset?: number}} [options]
 * @returns {string[]}
 */
export function validateLinks(body, schema = {}, options = {}) {
  const settings = resolveContentSchema(schema).links;
  const file = options.file ?? 'untitled.md';
  const lineOffset = options.lineOffset ?? 0;
  const links = new Set();
  const lines = body.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lineNo = lineOffset + i + 1;
    if (line.length > (resolveContentSchema(schema).structure.maxLineLength ?? 2000)) {
      throw validationError(
        ERROR_CODES.INVALID_CONTENT_STRUCTURE,
        `Line exceeds maximum length of ${resolveContentSchema(schema).structure.maxLineLength} characters`,
        { file, line: lineNo },
      );
    }
    for (const match of line.matchAll(LINK_TOKEN_RE)) {
      const url = match[2].trim();
      const column = (match.index ?? 0) + 1;
      if (url.length > settings.maxUrlLength) {
        throw validationError(
          ERROR_CODES.INVALID_LINK,
          `Link destination exceeds ${settings.maxUrlLength} characters`,
          { file, line: lineNo, column },
        );
      }
      if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(url)) {
        const protocol = url.slice(0, url.indexOf(':') + 1).toLowerCase();
        if (!settings.allowedProtocols.includes(protocol)) {
          throw validationError(ERROR_CODES.INVALID_LINK, `Unsupported link protocol "${protocol}"`, {
            file,
            line: lineNo,
            column,
          });
        }
      } else if (url.startsWith('//')) {
        throw validationError(ERROR_CODES.INVALID_LINK, `Protocol-relative links are not allowed: ${url}`, {
          file,
          line: lineNo,
          column,
        });
      } else if (!settings.allowRelative) {
        throw validationError(ERROR_CODES.INVALID_LINK, `Relative links are not allowed: ${url}`, {
          file,
          line: lineNo,
          column,
        });
      } else if (url.includes('..') || /[<>\"\s]/.test(url) || /^[\\/]/.test(url)) {
        throw validationError(ERROR_CODES.INVALID_PATH, `Invalid relative link path: ${url}`, {
          file,
          line: lineNo,
          column,
        });
      }
      if (/^https?:\/\//i.test(url)) {
        links.add(url);
      }
    }
  }
  return [...links];
}

/**
 * Validate a complete source record with schema, returning structured diagnostics.
 * @param {string | object} source
 * @param {{schema?: object, strict?: boolean, file?: string, lineOffset?: number}} [options]
 * @returns {{file: string, valid: boolean, errors: ContentError[], frontmatter: Record<string, string>, headings: object[], links: string[], body: string, bodyStartLine: number}}
 */
export function validateDocument(source, options = {}) {
  const schema = resolveContentSchema(options.schema ?? {});
  const record = typeof source === 'string'
    ? { name: 'untitled.md', text: source }
    : source ?? {};
  const file = options.file ?? displayFile(record);
  const errors = [];
  const emit = (fn) => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof ContentError) {
        errors.push(error);
        return undefined;
      }
      throw error;
    }
  };

  let frontmatter = {};
  let body = typeof record.text === 'string' ? record.text : '';
  let bodyStartLine = options.lineOffset ?? 1;
  let headings = [];
  let links = [];

  if (typeof record.text !== 'string') {
    errors.push(validationError(ERROR_CODES.INVALID_DOCUMENT, 'Document must include a string "text" field', { file }));
  } else {
    if (record.name !== undefined) {
      emit(() => validateFileName(record.name, schema));
    }
    const fm = emit(() => validateFrontmatter(record.text, schema, { file, lineOffset: bodyStartLine }));
    if (fm) {
      frontmatter = fm.frontmatter;
      body = fm.body;
      bodyStartLine = fm.bodyStartLine;
    }
    const headingResult = emit(() => validateHeadings(body, schema, { file, lineOffset: bodyStartLine }));
    if (headingResult) headings = headingResult.headings;
    const validatedLinks = emit(() => validateLinks(body, schema, { file, lineOffset: bodyStartLine }));
    if (validatedLinks) links = validatedLinks;
  }

  return {
    file,
    valid: errors.length === 0,
    errors,
    frontmatter,
    headings,
    links,
    body,
    bodyStartLine,
  };
}

/**
 * Assert that a source passes all schema validations, throwing the first located error.
 * @param {string | object} source
 * @param {object} [options]
 * @returns {object} Validation result.
 */
export function assertValidDocument(source, options = {}) {
  const result = validateDocument(source, options);
  if (!result.valid) {
    throw result.errors[0];
  }
  return result;
}
