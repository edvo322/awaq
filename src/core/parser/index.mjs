import { ContentError, ERROR_CODES } from '../errors.mjs';
import { assertValidDocument, validateDocument } from '../validator/index.mjs';
import { decodeHtmlEntities, stripControlChars, toHalfWidth, truncateText } from '../normalizer/index.mjs';

const FRONTMATTER_RE = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const QUOTED_VALUE_RE = /^(["'])(.*)\1$/;
const HEADING_RE = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/m;
const HTML_TAG_RE = /<[^>\r\n]*>/g;
const LINK_RE = /!?\[[^\]]*\]\(\s*<?((?:[^()\s<>]|\([^()\s<>]+\))+)>?(?:\s+"[^"]*"|\s+'[^']*')?\s*\)/g;
const FULL_WIDTH_LINK_CHARS = /[［］（）]/g;
const FULL_WIDTH_LINK_MAP = { '［': '[', '］': ']', '（': '(', '）': ')' };

/**
 * Prepare a Markdown line for link/heading scanning without changing its length,
 * so full-width Markdown delimiters remain compatible and columns stay accurate.
 * @param {string} line
 * @returns {string}
 */
function toScanLine(line) {
  return line.replace(FULL_WIDTH_LINK_CHARS, (char) => FULL_WIDTH_LINK_MAP[char]);
}

/**
 * Convert full-width characters in a link destination to ASCII equivalents.
 * @param {string} url
 * @returns {string}
 */
function normalizeLinkUrl(url) {
  return toHalfWidth(url, { preserveCjkPunctuation: false });
}

/**
 * Normalize a source argument into its string and metadata parts.
 * @param {string | object} source
 * @returns {{name: string, path?: string, bytes?: number, sha256?: string, encoding?: string, text: string}}
 */
function toSourceRecord(source) {
  if (typeof source === 'string') {
    return { name: 'untitled.md', text: source };
  }
  if (source === null || typeof source !== 'object' || typeof source.text !== 'string') {
    throw new ContentError(
      ERROR_CODES.INVALID_DOCUMENT,
      'parse source must be a string or a loaded document with a string "text" field',
    );
  }
  return {
    name: typeof source.name === 'string' ? source.name : 'untitled.md',
    path: source.path,
    bytes: source.bytes,
    sha256: source.sha256,
    encoding: source.encoding,
    text: source.text,
  };
}

/**
 * Extract simple YAML-style `key: value` frontmatter and the remaining body.
 * @param {string} text
 * @returns {{frontmatter: Record<string, string>, body: string}}
 */
export function splitFrontmatter(text, options = {}) {
  if (options.schema) {
    return assertValidDocument({ name: options.name ?? 'untitled.md', text }, {
      schema: options.schema,
      file: options.file,
    });
  }
  const match = FRONTMATTER_RE.exec(text.replace(/^\uFEFF/, ''));
  if (!match) {
    return { frontmatter: {}, body: text };
  }
  const frontmatter = {};
  for (const line of match[1].split(/\r?\n/)) {
    const field = /^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/.exec(line.trim());
    if (field) {
      frontmatter[field[1]] = stripControlChars(field[2].trim().replace(QUOTED_VALUE_RE, '$2'));
    }
  }
  return { frontmatter, body: text.slice(match[0].length) };
}

/**
 * Decode HTML entities in a title candidate and drop control characters.
 * @param {string} value
 * @returns {string}
 */
function decodeTitleEntities(value) {
  return decodeHtmlEntities(stripControlChars(value));
}

/**
 * Strip HTML tags and Markdown syntax to derive a plain-text title candidate.
 * @param {string} value
 * @param {number} maxLength
 * @returns {string}
 */
export function cleanTitle(value, maxLength = 120) {
  if (!Number.isSafeInteger(maxLength) || maxLength < 2) {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'maxTitleLength must be an integer >= 2');
  }
  let title = decodeTitleEntities(value)
    .replace(HTML_TAG_RE, ' ')
    .replace(/!?\[([^\]]*)\]\(\s*<?[^)\s>]+>?(?:\s+"[^"]*"|\s+'[^']*')?\s*\)/g, '$1')
    .replace(/[*_`~>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return truncateText(title, maxLength);
}

/**
 * Extract a title from frontmatter, the first Markdown heading, or the first non-empty line.
 * @param {string} body
 * @param {{frontmatter?: Record<string, string>, maxTitleLength?: number}} [options]
 * @returns {string}
 */
export function extractTitle(body, options = {}) {
  const maxLength = options.maxTitleLength ?? 120;
  if (!Number.isSafeInteger(maxLength) || maxLength < 2) {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'maxTitleLength must be an integer >= 2');
  }
  if (typeof body !== 'string') {
    throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, 'extractTitle requires a string body');
  }
  const fmTitle = options.frontmatter?.title;
  if (typeof fmTitle === 'string' && fmTitle.trim() !== '') {
    return cleanTitle(fmTitle, maxLength);
  }
  const heading = HEADING_RE.exec(toScanLine(body));
  if (heading) {
    const cleaned = cleanTitle(heading[1], maxLength);
    if (cleaned !== '') return cleaned;
  }
  const firstLine = body.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  return cleanTitle(firstLine, maxLength);
}

/**
 * Collect unique HTTP(S) links from Markdown link/image syntax.
 * @param {string} body
 * @returns {string[]}
 */
export function extractLinks(body) {
  if (typeof body !== 'string') return [];
  const links = new Set();
  for (const line of body.split(/\r?\n/)) {
    for (const match of toScanLine(line).matchAll(LINK_RE)) {
      const url = normalizeLinkUrl(match[1].trim());
      if (/^https?:\/\//i.test(url)) {
        links.add(url);
      }
    }
  }
  return [...links];
}

/**
 * Parse metadata from a loaded document or raw Markdown string.
 * @param {string | object} source
 * @param {{maxTitleLength?: number}} [options]
 * @returns {{title: string, frontmatter: Record<string, string>, heading: string | null, lineCount: number, charCount: number, links: string[]}}
 */
export function parseMetadata(source, options = {}) {
  const record = toSourceRecord(source);
  if (options.schema) {
    return validateDocument(record, {
      schema: options.schema,
      file: options.file ?? record.path ?? record.name,
      lineOffset: options.lineOffset,
    });
  }
  const { frontmatter, body } = splitFrontmatter(record.text);
  const headingMatch = HEADING_RE.exec(toScanLine(body));
  const heading = headingMatch ? cleanTitle(headingMatch[1], options.maxTitleLength ?? 120) || null : null;
  return {
    title: extractTitle(body, { ...options, frontmatter }),
    frontmatter,
    heading,
    lineCount: body === '' ? 0 : body.split(/\r?\n/).length,
    charCount: body.length,
    links: extractLinks(body),
  };
}

/**
 * Parse a loaded document or raw Markdown string into a structured document record.
 * @param {string | object} source
 * @param {{maxTitleLength?: number}} [options]
 * @returns {{name: string, path?: string, bytes?: number, sha256?: string, encoding?: string, metadata: object, body: string}}
 */
export function parseDocument(source, options = {}) {
  const record = toSourceRecord(source);
  if (options.schema) {
    assertValidDocument(record, {
      schema: options.schema,
      file: options.file ?? record.path ?? record.name,
      lineOffset: options.lineOffset,
    });
  }
  const { frontmatter, body } = splitFrontmatter(record.text);
  const metadata = parseMetadata(record, options);
  const document = {
    name: record.name,
    metadata,
    body,
  };
  for (const key of ['path', 'bytes', 'sha256', 'encoding']) {
    if (record[key] !== undefined) {
      document[key] = record[key];
    }
  }
  return document;
}
