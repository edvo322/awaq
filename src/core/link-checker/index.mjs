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
