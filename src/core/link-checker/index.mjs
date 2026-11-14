import { ContentError, ERROR_CODES } from '../errors.mjs';
import { resolveContentSchema } from '../../../config/content-schema/index.mjs';

const LINK_TOKEN_RE = /(!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\))/g;
const WIKI_LINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
const HEADING_RE = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/;

/**
 * Convert a Markdown heading to a GitHub-style anchor slug.
 * @param {string} heading
 * @returns {string}
 */
export function headingToAnchor(heading) {
  return heading
    .toLowerCase()
    .replace(/[`*_~[\]()!]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

/**
 * Collect headings (with anchor slugs) from a Markdown body or text.
 * @param {string} body
 * @returns {Array<{text: string, anchor: string, line: number}>}
 */
export function extractHeadings(body) {
  if (typeof body !== 'string') return [];
  const headings = [];
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const match = HEADING_RE.exec(lines[i]);
    if (match) {
      const text = match[1].trim();
      headings.push({ text, anchor: headingToAnchor(text), line: i + 1 });
    }
  }
  return headings;
}

/**
 * Collect link tokens with line and column locations from a Markdown body.
 * @param {string} body
 * @returns {Array<{link: string, line: number, column: number, kind: string}>}
 */
export function extractReferenceTokens(body) {
  if (typeof body !== 'string') return [];
  const tokens = [];
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const match of line.matchAll(LINK_TOKEN_RE)) {
      tokens.push({
        link: match[2].trim(),
        line: i + 1,
        column: (match.index ?? 0) + 1,
        kind: match[1].startsWith('!') ? 'image' : 'link',
      });
    }
    for (const match of line.matchAll(WIKI_LINK_RE)) {
      tokens.push({
        link: `[[${match[1].trim()}]]`,
        line: i + 1,
        column: (match.index ?? 0) + 1,
        kind: 'wiki',
      });
    }
  }
  return tokens;
}

function bodyOf(document) {
  if (typeof document?.body === 'string') return document.body;
  if (typeof document?.text === 'string') return document.text;
  return '';
}

function nameOf(document, index) {
  return typeof document?.name === 'string' && document.name.trim() !== ''
    ? document.name
    : `untitled-${index + 1}.md`;
}

/**
 * Normalize a relative link target against the source file name.
 * @param {string} sourceName
 * @param {string} target
 * @returns {string}
 */
function resolveRelativeTarget(sourceName, target) {
  const clean = target.split('#')[0].split('?')[0];
  if (clean === '') return sourceName;
  const segments = sourceName.split('/');
  segments.pop();
  for (const part of clean.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') segments.pop();
    else segments.push(part);
  }
  return segments.join('/');
}

/**
 * Check links and internal document references across a batch of documents.
 * @param {object[]} documents Loaded, parsed or normalized documents.
 * @param {{schema?: object, knownFiles?: string[]}} [options]
 * @returns {{documentCount: number, linkCount: number, external: string[], internal: string[], issues: Array<{code: string, file: string, line: number, column: number, link: string, message: string}>, ok: boolean}}
 */
