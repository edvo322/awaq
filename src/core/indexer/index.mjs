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
