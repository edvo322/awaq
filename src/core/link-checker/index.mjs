import { ContentError, ERROR_CODES } from '../errors.mjs';
import { resolveContentSchema } from '../../../config/content-schema/index.mjs';
import { decodeHtmlEntities, stripControlChars, toHalfWidth } from '../normalizer/index.mjs';

const LINK_TOKEN_RE = /(!?\[[^\]]*\]\(\s*<?((?:[^()\s<>]|\([^()\s<>]+\))+)>?(?:\s+"[^"]*"|\s+'[^']*')?\s*\))/g;
const WIKI_LINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
const HEADING_RE = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const FULL_WIDTH_LINK_CHARS = /[［］（）]/g;
const FULL_WIDTH_LINK_MAP = { '［': '[', '］': ']', '（': '(', '）': ')' };

/**
 * Replace full-width Markdown delimiters with ASCII equivalents without changing
 * character offsets (so reported columns remain accurate).
 * @param {string} line
 * @returns {string}
 */
function toScanLine(line) {
  return line.replace(FULL_WIDTH_LINK_CHARS, (char) => FULL_WIDTH_LINK_MAP[char]);
}

/**
 * Normalize a link destination for parsing and comparison.
 * @param {string} target
 * @returns {string}
 */
function normalizeLinkTarget(target) {
  return toHalfWidth(decodeHtmlEntities(stripControlChars(target)), { preserveCjkPunctuation: false });
}

/**
 * Convert a Markdown heading or link anchor into a GitHub-style anchor slug.
 * @param {string} heading
 * @returns {string}
 */
export function headingToAnchor(heading) {
  if (typeof heading !== 'string') return '';
  return decodeHtmlEntities(stripControlChars(heading))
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
  let inFence = false;
  let fenceChar = '';
  for (let i = 0; i < lines.length; i += 1) {
    const fence = /^[ \t]*(`{3,}|~{3,})/.exec(lines[i]);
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
    const match = HEADING_RE.exec(toScanLine(lines[i]));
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
    const line = toScanLine(lines[i]);
    for (const match of line.matchAll(LINK_TOKEN_RE)) {
      tokens.push({
        link: normalizeLinkTarget(match[2].trim()),
        line: i + 1,
        column: (match.index ?? 0) + 1,
        kind: match[1].startsWith('!') ? 'image' : 'link',
      });
    }
    for (const match of line.matchAll(WIKI_LINK_RE)) {
      tokens.push({
        link: `[[${normalizeLinkTarget(match[1].trim())}]]`,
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
 * Resolve a normalized relative target against known files, including undecoded
 * percent-escaped paths and directory-style `index.md` references.
 * @param {Map<string, string>} knownByStem
 * @param {string} targetPath
 * @returns {string | undefined}
 */
function resolveKnownTarget(knownByStem, targetPath) {
  let decoded = targetPath;
  try {
    decoded = decodeURIComponent(targetPath);
  } catch {
    // Malformed percent-encoding: keep the raw path for lookup.
  }
  const candidates = [targetPath, decoded];
  for (const candidate of candidates) {
    const direct = knownByStem.get(candidate)
      ?? knownByStem.get(candidate.split('/').pop())
      ?? knownByStem.get(candidate.replace(/\.[^.]+$/, ''));
    if (direct) return direct;
    const asIndex = `${candidate.replace(/\/+$/, '')}/index.md`;
    const indexMatch = knownByStem.get(asIndex);
    if (indexMatch) return indexMatch;
  }
  return undefined;
}

/**
 * Check links and internal document references across a batch of documents.
 * @param {object[]} documents Loaded, parsed or normalized documents.
 * @param {{schema?: object, knownFiles?: string[]}} [options]
 * @returns {{documentCount: number, linkCount: number, external: string[], internal: string[], issues: Array<{code: string, file: string, line: number, column: number, link: string, message: string}>, ok: boolean}}
 */
export function checkLinks(documents, options = {}) {
  if (!Array.isArray(documents)) {
    throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, 'checkLinks requires an array of documents');
  }
  const schema = resolveContentSchema(options.schema ?? {});
  const linkSettings = schema.links;
  const knownFiles = new Set(
    Array.isArray(options.knownFiles) && options.knownFiles.length > 0
      ? options.knownFiles.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean)
      : documents.map((doc, index) => nameOf(doc, index)),
  );
  const knownByStem = new Map();
  for (const file of knownFiles) {
    const normalized = normalizeLinkTarget(file);
    const base = normalized.split('/').pop();
    knownByStem.set(normalized, file);
    knownByStem.set(base, file);
    knownByStem.set(base.replace(/\.[^.]+$/, ''), file);
  }
  const headingsByFile = new Map();
  const anchorsByFile = new Map();
  for (let i = 0; i < documents.length; i += 1) {
    const name = nameOf(documents[i], i);
    const headings = extractHeadings(bodyOf(documents[i]));
    headingsByFile.set(name, headings);
    const anchors = new Map();
    for (const heading of headings) {
      if (!anchors.has(heading.anchor)) anchors.set(heading.anchor, 1);
      else anchors.set(heading.anchor, anchors.get(heading.anchor) + 1);
    }
    anchorsByFile.set(name, anchors);
  }

  const external = new Set();
  const internal = new Set();
  const issues = [];
  let linkCount = 0;

  const addIssue = (code, file, line, column, link, message) => {
    issues.push({ code, file, line, column, link, message });
  };

  for (let i = 0; i < documents.length; i += 1) {
    const document = documents[i];
    if (document === null || typeof document !== 'object' || Array.isArray(document)) {
      throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, `Link check entry at position ${i} must be an object`);
    }
    const file = nameOf(document, i);
    const body = bodyOf(document);
    const metadataLinks = Array.isArray(document.links)
      ? document.links
      : Array.isArray(document.metadata?.links) ? document.metadata.links : [];
    for (const link of metadataLinks) {
      if (typeof link === 'string' && link.trim() !== '') {
        external.add(link.trim());
        linkCount += 1;
      }
    }
    for (const token of extractReferenceTokens(body)) {
      const { link, line, column, kind } = token;
      linkCount += 1;
      if (kind === 'wiki') {
        const target = knownByStem.get(link.slice(2, -2));
        if (!target) {
          addIssue(ERROR_CODES.BROKEN_REFERENCE, file, line, column, link, `Wiki reference has no matching document: ${link}`);
        } else {
          internal.add(target);
        }
        continue;
      }

      if (link.length > linkSettings.maxUrlLength) {
        addIssue(
          ERROR_CODES.INVALID_LINK,
          file, line, column, link,
          `Link destination exceeds ${linkSettings.maxUrlLength} characters`,
        );
        continue;
      }
      if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(link)) {
        const protocol = link.slice(0, link.indexOf(':') + 1).toLowerCase();
        if (!linkSettings.allowedProtocols.includes(protocol)) {
          addIssue(ERROR_CODES.INVALID_LINK, file, line, column, link, `Unsupported link protocol "${protocol}"`);
          continue;
        }
        let host = '';
        try {
          host = new URL(link).hostname;
        } catch {
          addIssue(ERROR_CODES.INVALID_LINK, file, line, column, link, `Malformed URL: ${link}`);
          continue;
        }
        if (!host) {
          addIssue(ERROR_CODES.INVALID_LINK, file, line, column, link, `URL is missing a host: ${link}`);
          continue;
        }
        external.add(link);
        continue;
      }
      if (link.startsWith('//')) {
        addIssue(ERROR_CODES.INVALID_LINK, file, line, column, link, `Protocol-relative links are not allowed: ${link}`);
        continue;
      }
      if (!linkSettings.allowRelative) {
        addIssue(ERROR_CODES.INVALID_LINK, file, line, column, link, `Relative links are not allowed: ${link}`);
        continue;
      }

      const hashIndex = link.indexOf('#');
      const rawPath = hashIndex === -1 ? link : link.slice(0, hashIndex);
      const anchor = hashIndex === -1 ? '' : link.slice(hashIndex + 1);
      const targetPath = rawPath === '' ? file : resolveRelativeTarget(file, rawPath);
      const target = resolveKnownTarget(knownByStem, targetPath);
      if (!target) {
        addIssue(
          ERROR_CODES.BROKEN_REFERENCE,
          file, line, column, link,
          `Relative link target does not exist: ${link}`,
        );
        continue;
      }
      if (anchor !== '') {
        const anchors = anchorsByFile.get(target) ?? new Map();
        const count = anchors.get(headingToAnchor(anchor)) ?? 0;
        if (count === 0) {
          addIssue(
            ERROR_CODES.BROKEN_REFERENCE,
            file, line, column, link,
            `Anchor "#${anchor}" not found in ${target}`,
          );
          continue;
        }
        if (count > 1) {
          addIssue(
            ERROR_CODES.BROKEN_REFERENCE,
            file, line, column, link,
            `Duplicate anchor "#${anchor}" in ${target} (${count} matches)`,
          );
          continue;
        }
      }
      internal.add(target);
    }
  }

  return {
    documentCount: documents.length,
    linkCount,
    external: [...external].sort((a, b) => a.localeCompare(b)),
    internal: [...internal].sort((a, b) => a.localeCompare(b)),
    issues,
    ok: issues.length === 0,
  };
}

/**
 * Check links and throw the first located ContentError when any issue exists.
 * @param {object[]} documents
 * @param {object} [options]
 * @returns {object} Link check report.
 */
export function assertLinksValid(documents, options = {}) {
  const report = checkLinks(documents, options);
  if (report.issues.length > 0) {
    const [first] = report.issues;
    throw new ContentError(first.code, first.message, {
      file: first.file,
      line: first.line,
      column: first.column,
      details: report.issues.map((issue) => `[${issue.code}] ${issue.file}:${issue.line}: ${issue.message}`),
    });
  }
  return report;
}
