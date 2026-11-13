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

function compareEntries(a, b, sortBy, order) {
  let diff = 0;
  if (sortBy === 'bytes') {
    diff = a.bytes - b.bytes;
  } else {
    const left = (a[sortBy] ?? '').toString();
    const right = (b[sortBy] ?? '').toString();
    diff = left.localeCompare(right, 'zh-Hans-CN');
  }
  if (diff === 0) {
    diff = a.name.localeCompare(b.name, 'zh-Hans-CN');
  }
  return order === 'desc' ? -diff : diff;
}

/**
 * Build a sorted, optionally grouped index from documents.
 * @param {object[]} documents Loaded, parsed or normalized documents.
 * @param {{sortBy?: string, order?: string, groupBy?: string}} [options]
 * @returns {{count: number, totalBytes: number, totalChars: number, truncatedCount: number, sortBy: string, order: string, groupBy: string, documents: object[], groups?: Record<string, object[]>}}
 */
export function buildIndex(documents, options = {}) {
  if (!Array.isArray(documents)) {
    throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, 'buildIndex requires an array of documents');
  }
  const { sortBy, order, groupBy } = resolveIndexOptions(options);
  const entries = documents
    .map((entry, position) => toIndexEntry(entry, position))
    .sort((a, b) => compareEntries(a, b, sortBy, order));

  const index = {
    count: entries.length,
    totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    totalChars: entries.reduce((sum, entry) => sum + entry.chars, 0),
    truncatedCount: entries.filter((entry) => entry.truncated).length,
    sortBy,
    order,
    groupBy,
    documents: entries,
  };
  if (groupBy !== 'none') {
    const groups = {};
    for (const entry of entries) {
      const key = entry[groupBy] === '' ? 'undated' : entry[groupBy];
      if (!groups[key]) groups[key] = [];
      groups[key].push(entry);
    }
    index.groups = groups;
  }
  return index;
}

/**
 * Summarize a directory of documents with aggregate counts and metadata coverage.
 * @param {object[]} documents Loaded, parsed or normalized documents.
 * @param {object} [options]
 * @returns {{count: number, totalBytes: number, totalChars: number, truncatedCount: number, withFrontmatter: number, linkCount: number, uniqueLinkCount: number, earliestDate: string, latestDate: string, byExtension: Record<string, number>}}
 */
export function summarizeDirectory(documents, options = {}) {
  const index = buildIndex(documents, options);
  const links = new Set();
  const byExtension = {};
  const dates = [];
  for (const entry of index.documents) {
    const ext = entry.name.includes('.') ? `.${entry.name.split('.').pop()}` : '';
    byExtension[ext] = (byExtension[ext] ?? 0) + 1;
    if (entry.date !== '') dates.push(entry.date);
  }
  for (const document of documents) {
    const values = Array.isArray(document?.links)
      ? document.links
      : Array.isArray(document?.metadata?.links) ? document.metadata.links : [];
    for (const link of values) {
      if (typeof link === 'string') links.add(link);
    }
  }
  dates.sort();
  return {
    count: index.count,
    totalBytes: index.totalBytes,
    totalChars: index.totalChars,
    truncatedCount: index.truncatedCount,
    withFrontmatter: index.documents.filter((entry) => entry.hasFrontmatter).length,
    linkCount: links.size,
    uniqueLinkCount: links.size,
    earliestDate: dates[0] ?? '',
    latestDate: dates[dates.length - 1] ?? '',
    byExtension,
  };
}

export { DEFAULT_INDEX_OPTIONS };
