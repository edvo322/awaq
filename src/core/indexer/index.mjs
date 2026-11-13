import { ContentError, ERROR_CODES } from '../errors.mjs';

export const SORT_FIELDS = Object.freeze(['name', 'title', 'bytes', 'date']);
export const GROUP_FIELDS = Object.freeze(['none', 'date']);
export const SORT_ORDERS = Object.freeze(['asc', 'desc']);

const DEFAULT_INDEX_OPTIONS = Object.freeze({
  sortBy: 'name',
  order: 'asc',
  groupBy: 'none',
});

/**
 * Resolve index options, validating supported sort, order and grouping values.
 * @param {object} [options]
 * @returns {{sortBy: string, order: string, groupBy: string}}
 */
export function resolveIndexOptions(options = {}) {
  const settings = { ...DEFAULT_INDEX_OPTIONS, ...options };
  if (!SORT_FIELDS.includes(settings.sortBy)) {
    throw new ContentError(
      ERROR_CODES.INVALID_OPTION,
      `Unsupported index sortBy: ${String(settings.sortBy)} (supported: ${SORT_FIELDS.join(', ')})`,
    );
  }
  if (!SORT_ORDERS.includes(settings.order)) {
    throw new ContentError(
      ERROR_CODES.INVALID_OPTION,
      `Unsupported index order: ${String(settings.order)} (supported: ${SORT_ORDERS.join(', ')})`,
    );
  }
  if (!GROUP_FIELDS.includes(settings.groupBy)) {
    throw new ContentError(
      ERROR_CODES.INVALID_OPTION,
      `Unsupported index groupBy: ${String(settings.groupBy)} (supported: ${GROUP_FIELDS.join(', ')})`,
    );
  }
  return settings;
}

/**
 * Derive a stable title from a loaded, parsed or normalized document.
 * @param {object} entry
 * @returns {string}
 */
function deriveTitle(entry) {
  const frontmatter = entry.frontmatter ?? entry.metadata?.frontmatter ?? {};
  const candidates = [
    frontmatter.title,
    entry.metadata?.title,
    entry.title,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim() !== '') {
      return candidate.trim();
    }
  }
  const body = typeof entry.body === 'string'
    ? entry.body
    : typeof entry.text === 'string' ? entry.text : '';
  const heading = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/m.exec(body);
  if (heading && heading[1].trim() !== '') {
    return heading[1].trim();
  }
  const name = typeof entry.name === 'string' ? entry.name : 'untitled.md';
  return name.replace(/\.[^.]+$/, '');
}

/**
 * Convert a loaded, parsed or normalized document into an index entry.
 * @param {object} entry
 * @param {number} position
 * @returns {object}
 */
function toIndexEntry(entry, position) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new ContentError(
      ERROR_CODES.INVALID_DOCUMENT,
      `Index entry at position ${position} must be an object`,
    );
  }
  const name = typeof entry.name === 'string' && entry.name.trim() !== ''
    ? entry.name
    : 'untitled.md';
  const frontmatter = entry.frontmatter ?? entry.metadata?.frontmatter ?? {};
  const date = typeof frontmatter.date === 'string' && frontmatter.date.trim() !== ''
    ? frontmatter.date.trim()
    : typeof frontmatter.updated === 'string' ? frontmatter.updated.trim() : '';
  const body = typeof entry.body === 'string'
    ? entry.body
    : typeof entry.text === 'string' ? entry.text : '';
  const links = Array.isArray(entry.links)
    ? [...entry.links]
    : Array.isArray(entry.metadata?.links) ? [...entry.metadata.links] : [];
  const headings = Array.isArray(entry.metadata?.headings)
    ? entry.metadata.headings.map((item) => (typeof item === 'string' ? item : item?.text)).filter(Boolean)
    : [];
  const bytes = Number.isSafeInteger(entry.bytes) && entry.bytes >= 0 ? entry.bytes : 0;
  const chars = Number.isSafeInteger(entry.originalChars)
    ? entry.originalChars
    : Number.isSafeInteger(entry.metadata?.charCount) ? entry.metadata.charCount : body.length;

  const record = {
    name,
    title: deriveTitle(entry),
    date,
    bytes,
    chars,
    sha256: typeof entry.sha256 === 'string' ? entry.sha256 : '',
    headingCount: headings.length,
    linkCount: links.length,
    truncated: Boolean(entry.truncated),
    hasFrontmatter: Object.keys(frontmatter).length > 0,
  };
  for (const key of ['path', 'encoding']) {
    if (typeof entry[key] === 'string') record[key] = entry[key];
  }
  return record;
}

