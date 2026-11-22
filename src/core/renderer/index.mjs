import { ContentError, ERROR_CODES } from '../errors.mjs';
import { buildIndex, summarizeDirectory } from '../indexer/index.mjs';

export const SUPPORTED_FORMATS = Object.freeze(['text', 'json', 'markdown', 'index', 'summary']);

const DEFAULT_RENDER_OPTIONS = Object.freeze({
  format: 'text',
  includeMetadata: false,
});

/**
 * Resolve format from options or pipeline configuration, validating support.
 * @param {{format?: string, pipeline?: {defaultFormat?: string}}} [options]
 * @returns {string}
 */
export function resolveFormat(options = {}) {
  const format = options.format ?? options.pipeline?.defaultFormat ?? DEFAULT_RENDER_OPTIONS.format;
  if (typeof format !== 'string' || !SUPPORTED_FORMATS.includes(format)) {
    throw new ContentError(
      ERROR_CODES.INVALID_FORMAT,
      `Unsupported output format: ${String(format)} (supported: ${SUPPORTED_FORMATS.join(', ')})`,
    );
  }
  return format;
}

function renderText(result) {
  const header = `${result.title} (${result.name})\n${'='.repeat(Math.max(result.title.length + result.name.length + 3, 8))}`;
  const lines = [header];
  if (result.truncated) {
    lines.push('[truncated]');
  }
  lines.push(result.text);
  return `${lines.join('\n\n').trimEnd()}\n`;
}

function renderMarkdown(result) {
  const lines = [`# ${result.title}`, '', `> Source: ${result.name}`];
  if (result.truncated) {
    lines.push('', '> [truncated]');
  }
  lines.push('', result.text);
  return `${lines.join('\n').trimEnd()}\n`;
}

function renderJson(result, includeMetadata) {
  const payload = {
    name: result.name,
    title: result.title,
    text: result.text,
    truncated: result.truncated,
  };
  for (const key of ['path', 'bytes', 'sha256', 'encoding']) {
    if (result[key] !== undefined) {
      payload[key] = result[key];
    }
  }
  if (includeMetadata) {
    payload.frontmatter = result.frontmatter ?? {};
    payload.links = result.links ?? [];
    payload.originalChars = result.originalChars;
  }
  return `${JSON.stringify(payload, null, 2)}\n`;
}

function escapeTableCell(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function renderIndexMarkdown(index, options = {}) {
  const title = typeof options.title === 'string' && options.title.trim() !== ''
    ? options.title.trim()
    : 'Content Index';
  const lines = [
    `# ${title}`,
    '',
    `> ${index.count} document(s), ${index.totalBytes} bytes, ${index.totalChars} chars`,
    '',
    '| Title | File | Date | Bytes | Chars | Links |',
    '| --- | --- | --- | ---: | ---: | ---: |',
  ];
  const emitRow = (entry) => {
    lines.push(`| ${escapeTableCell(entry.title)} | ${escapeTableCell(entry.name)} | ${escapeTableCell(entry.date)} | ${entry.bytes} | ${entry.chars} | ${entry.linkCount} |`);
  };
  if (index.groups) {
    for (const [group, entries] of Object.entries(index.groups)) {
      lines.push('', `## ${group}`, '');
      for (const entry of entries) emitRow(entry);
    }
  } else {
    for (const entry of index.documents) emitRow(entry);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

function renderSummaryMarkdown(summary, options = {}) {
  const title = typeof options.title === 'string' && options.title.trim() !== ''
    ? options.title.trim()
    : 'Directory Summary';
  const lines = [
    `# ${title}`,
    '',
    `- Documents: ${summary.count}`,
    `- Total bytes: ${summary.totalBytes}`,
    `- Total chars: ${summary.totalChars}`,
    `- Truncated: ${summary.truncatedCount}`,
    `- With frontmatter: ${summary.withFrontmatter}`,
    `- Unique external links: ${summary.uniqueLinkCount}`,
    `- Date range: ${summary.earliestDate || 'n/a'} .. ${summary.latestDate || 'n/a'}`,
    '',
    '| Extension | Count |',
    '| --- | ---: |',
  ];
  for (const [ext, count] of Object.entries(summary.byExtension)) {
    lines.push(`| ${escapeTableCell(ext || '(none)')} | ${count} |`);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

/**
 * Render a normalized document into the requested output format.
 * @param {object} result NormalizedDocument from src/core/normalizer/
 * @param {{format?: string, includeMetadata?: boolean, pipeline?: {defaultFormat?: string}}} [options]
 * @returns {string}
 */
export function renderDocument(result, options = {}) {
  if (result === null || typeof result !== 'object' || typeof result.text !== 'string') {
    throw new ContentError(
      ERROR_CODES.INVALID_DOCUMENT,
      'renderDocument requires a normalized document with a string "text" field',
    );
  }
  const format = resolveFormat(options);
  if (format === 'index' || format === 'summary') {
    throw new ContentError(
      ERROR_CODES.INVALID_FORMAT,
      `Format "${format}" requires a document collection; use renderDocuments`,
    );
  }
  const normalized = {
    ...result,
    name: typeof result.name === 'string' ? result.name : 'untitled.md',
    title: typeof result.title === 'string' ? result.title : '',
    truncated: Boolean(result.truncated),
  };
  const includeMetadata = Boolean(options.includeMetadata ?? DEFAULT_RENDER_OPTIONS.includeMetadata);

  switch (format) {
    case 'text':
      return renderText(normalized);
    case 'markdown':
      return renderMarkdown(normalized);
    case 'json':
      return renderJson(normalized, includeMetadata);
    default:
      throw new ContentError(ERROR_CODES.INVALID_FORMAT, `Unsupported output format: ${format}`);
  }
}

/**
 * Render a list of normalized documents as a single output string, index or summary.
 * @param {object[]} results
 * @param {{format?: string, includeMetadata?: boolean, pipeline?: {defaultFormat?: string}, title?: string, sortBy?: string, order?: string, groupBy?: string}} [options]
 * @returns {string}
 */
export function renderDocuments(results, options = {}) {
  if (!Array.isArray(results)) {
    throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, 'renderDocuments requires an array of documents');
  }
  const format = resolveFormat(options);
  const indexOptions = {
    sortBy: options.sortBy,
    order: options.order,
    groupBy: options.groupBy,
  };
  if (format === 'index') {
    const index = buildIndex(results, indexOptions);
    return options.json === true
      ? `${JSON.stringify(index, null, 2)}\n`
      : renderIndexMarkdown(index, options);
  }
  if (format === 'summary') {
    const summary = summarizeDirectory(results, indexOptions);
    return options.json === true
      ? `${JSON.stringify(summary, null, 2)}\n`
      : renderSummaryMarkdown(summary, options);
  }
  if (format === 'json') {
    const includeMetadata = Boolean(options.includeMetadata);
    const items = results.map((result) => {
      const rendered = JSON.parse(renderDocument(result, { format: 'json', includeMetadata }));
      return rendered;
    });
    return `${JSON.stringify(items, null, 2)}\n`;
  }
  if (results.length === 0) {
    return '';
  }
  return results.map((result, index) => {
    const chunk = renderDocument(result, { ...options, format });
    return format === 'markdown' && index > 0 ? `\n---\n\n${chunk}` : chunk;
  }).join(format === 'text' ? '\n' : '');
}

export { DEFAULT_RENDER_OPTIONS };
