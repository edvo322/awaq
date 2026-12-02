import { ContentError, ERROR_CODES } from '../errors.mjs';

const FULL_WIDTH_OFFSET = 0xFEE0;

/** Characters that must never reach titles, bodies or link destinations. */
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const NAMED_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
});

const NORMALIZATION_OPTIONS = {
  stripHtml: true,
  normalizeFullWidth: true,
  collapseBlankLines: true,
  maxBodyChars: 200000,
};

/**
 * Remove C0/C1 control characters while preserving tab, LF and CR.
 * @param {string} text
 * @returns {string}
 */
export function stripControlChars(text) {
  return typeof text === 'string' ? text.replace(CONTROL_CHARS_RE, '') : '';
}

/**
 * Truncate text to at most `maxLength` characters without splitting surrogate pairs.
 * @param {string} text
 * @param {number} maxLength
 * @param {string} [ellipsis]
 * @returns {string}
 */
export function truncateText(text, maxLength, ellipsis = '…') {
  if (!Number.isSafeInteger(maxLength) || maxLength < ellipsis.length) {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'maxLength must be an integer at least ellipsis length');
  }
  if (text.length <= maxLength) return text;
  let end = maxLength - ellipsis.length;
  // Do not leave a lone high surrogate at the cut boundary.
  if (end > 0) {
    const char = text.charCodeAt(end - 1);
    if (char >= 0xD800 && char <= 0xDBFF) end -= 1;
  }
  return `${text.slice(0, end).trimEnd()}${ellipsis}`;
}

/**
 * Convert full-width ASCII range characters (U+FF01–U+FF5E) to half-width.
 * By default full-width CJK punctuation such as `，` `：` `。` is preserved so
 * Chinese titles remain readable; pass `preserveCjkPunctuation: false` for URLs.
 * @param {string} text
 * @param {{preserveCjkPunctuation?: boolean}} [options]
 * @returns {string}
 */
export function toHalfWidth(text, options = {}) {
  const preserveCjk = options.preserveCjkPunctuation !== false;
  return text.replace(/[\uFF01-\uFF5E]/g, (char) => {
    if (preserveCjk && /[，。、：；？！（）【】《》“”‘’]/.test(char)) return char;
    return String.fromCharCode(char.charCodeAt(0) - FULL_WIDTH_OFFSET);
  });
}

/**
 * Decode common named and numeric HTML entities.
 * @param {string} text
 * @returns {string}
 */
export function decodeHtmlEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body) => {
    const lower = body.toLowerCase();
    if (lower.startsWith('#')) {
      const code = lower.startsWith('#x')
        ? Number.parseInt(lower.slice(2), 16)
        : Number.parseInt(lower.slice(1), 10);
      if (!Number.isSafeInteger(code) || code <= 0 || code > 0x10FFFF) return match;
      if (code >= 0xD800 && code <= 0xDFFF) return match;
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : match;
  });
}

/**
 * Remove HTML tags and decode the most common HTML entities.
 * @param {string} text
 * @returns {string}
 */
export function stripHtml(text) {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"');
}

/**
 * Normalize line endings, blank lines, trailing whitespace and optionally body length.
 * @param {string} text
 * @param {Partial<typeof NORMALIZATION_OPTIONS>} [options]
 * @returns {{text: string, originalChars: number, truncated: boolean}}
 */
export function applyNormalization(text, options = {}) {
  if (typeof text !== 'string') {
    throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, 'normalization input must be a string');
  }
  const settings = { ...NORMALIZATION_OPTIONS, ...options };
  if (!Number.isSafeInteger(settings.maxBodyChars) || settings.maxBodyChars <= 0) {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'maxBodyChars must be a positive safe integer');
  }

  const originalChars = text.length;
  let output = text.replace(/\r\n?/g, '\n');
  if (settings.stripHtml) {
    output = stripHtml(output);
  }
  if (settings.normalizeFullWidth) {
    output = toHalfWidth(output);
  }
  output = output
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n');
  if (settings.collapseBlankLines) {
    output = output.replace(/\n{3,}/g, '\n\n');
  }
  output = output.trim();

  let truncated = false;
  if (output.length > settings.maxBodyChars) {
    output = `${output.slice(0, settings.maxBodyChars - 1).trimEnd()}…`;
    truncated = true;
  }
  return { text: output, originalChars, truncated };
}

/**
 * Normalize a document body into plain text and return normalization stats.
 * @param {string} text
 * @param {Partial<typeof NORMALIZATION_OPTIONS>} [options]
 * @returns {string}
 */
export function normalizeText(text, options = {}) {
  return applyNormalization(text, options).text;
}

/**
 * Normalize a parsed document while preserving its source metadata.
 * @param {object} document ParsedDocument from src/core/parser/
 * @param {Partial<typeof NORMALIZATION_OPTIONS>} [options]
 * @returns {{name: string, title: string, frontmatter: Record<string, string>, links: string[], text: string, originalChars: number, truncated: boolean, path?: string, bytes?: number, sha256?: string, encoding?: string}}
 */
export function normalizeDocument(document, options = {}) {
  if (document === null || typeof document !== 'object' || typeof document.body !== 'string') {
    throw new ContentError(
      ERROR_CODES.INVALID_DOCUMENT,
      'normalizeDocument requires a parsed document with a string "body" field',
    );
  }
  const { text, originalChars, truncated } = applyNormalization(document.body, options);
  const metadata = document.metadata ?? {};
  const result = {
    name: document.name ?? 'untitled.md',
    title: typeof metadata.title === 'string' ? metadata.title : '',
    frontmatter: metadata.frontmatter ?? {},
    links: Array.isArray(metadata.links) ? [...metadata.links] : [],
    text,
    originalChars,
    truncated,
  };
  for (const key of ['path', 'bytes', 'sha256', 'encoding']) {
    if (document[key] !== undefined) {
      result[key] = document[key];
    }
  }
  return result;
}

export { NORMALIZATION_OPTIONS };
