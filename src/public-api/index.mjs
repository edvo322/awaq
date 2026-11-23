import { loadConfig, resolveConfig, getDefaultConfig, validateConfig, defaultConfigPath, projectRoot } from '../core/config.mjs';
import {
  ContentError,
  ERROR_CODES,
  ERROR_CATEGORIES,
  EXIT_CODES,
  codeFromSystemError,
  exitCodeForError,
  formatError,
  isContentError,
  normalizeError,
} from '../core/errors.mjs';
import { loadSource, loadSources, listSources, resolveSourcePath, sha256 } from '../core/loader/index.mjs';
import { parseDocument, parseMetadata, splitFrontmatter, extractTitle, extractLinks } from '../core/parser/index.mjs';
import { normalizeDocument, normalizeText, applyNormalization, toHalfWidth, stripHtml } from '../core/normalizer/index.mjs';
import { renderDocument, renderDocuments, resolveFormat, SUPPORTED_FORMATS } from '../core/renderer/index.mjs';
import {
  buildIndex,
  summarizeDirectory,
  resolveIndexOptions,
  SORT_FIELDS,
  SORT_ORDERS,
  GROUP_FIELDS,
} from '../core/indexer/index.mjs';
import {
  checkLinks,
  assertLinksValid,
  extractHeadings,
  extractReferenceTokens,
  headingToAnchor,
} from '../core/link-checker/index.mjs';

export {
  ContentError,
  ERROR_CODES,
  SUPPORTED_FORMATS,
  SORT_FIELDS,
  SORT_ORDERS,
  GROUP_FIELDS,
  buildIndex,
  summarizeDirectory,
  resolveIndexOptions,
  checkLinks,
  assertLinksValid,
  extractHeadings,
  extractReferenceTokens,
  headingToAnchor,
  getDefaultConfig,
  validateConfig,
  resolveConfig,
  loadConfig,
  defaultConfigPath,
  projectRoot,
  loadSource,
  loadSources,
  listSources,
  resolveSourcePath,
  sha256,
  parseDocument,
  parseMetadata,
  splitFrontmatter,
  extractTitle,
  extractLinks,
  normalizeDocument,
  normalizeText,
  applyNormalization,
  toHalfWidth,
  stripHtml,
  renderDocument,
  renderDocuments,
  resolveFormat,
};

/**
 * Create a configured content pipeline exposing each stage plus an end-to-end runner.
 * @param {string | object} [options] Config file path or configuration overrides.
 * @returns {Promise<object>}
 */
export async function createContentPipeline(options = {}) {
  const config = typeof options === 'string' ? await loadConfig(options) : resolveConfig(options);
  const parseOptions = { maxTitleLength: config.pipeline.maxTitleLength };
  const normalizeOptions = {
    stripHtml: config.pipeline.stripHtml,
    normalizeFullWidth: config.pipeline.normalizeFullWidth,
    collapseBlankLines: config.pipeline.collapseBlankLines,
    maxBodyChars: config.pipeline.maxBodyChars,
  };

  return {
    config,
    load: (source, loadOpts) => loadSource(source, config, loadOpts),
    parse: (source, parseOpts) => parseDocument(source, { ...parseOptions, ...parseOpts }),
    normalize: (document, normOpts) => normalizeDocument(document, { ...normalizeOptions, ...normOpts }),
    render: (normalized, renderOpts) => renderDocument(normalized, {
      format: config.pipeline.defaultFormat,
      ...renderOpts,
      pipeline: config.pipeline,
    }),

    /**
     * Run load -> parse -> normalize -> render for a single source.
     * @param {string | object} source
     * @param {{format?: string, includeMetadata?: boolean}} [renderOpts]
     * @returns {Promise<{loaded: object, document: object, normalized: object, output: string}>}
     */
    async process(source, renderOpts = {}) {
      const loaded = await loadSource(source, config);
      const document = parseDocument(loaded, parseOptions);
      const normalized = normalizeDocument(document, normalizeOptions);
      const output = renderDocument(normalized, {
        format: config.pipeline.defaultFormat,
        ...renderOpts,
        pipeline: config.pipeline,
      });
      return { loaded, document, normalized, output };
    },

    /**
     * Run the pipeline for every Markdown source in the content directory or an explicit list.
     * @param {Array<string | object>} [sources]
     * @param {{format?: string, includeMetadata?: boolean}} [renderOpts]
     * @returns {Promise<Array<{loaded: object, document: object, normalized: object, output: string}>>}
     */
    async processAll(sources, renderOpts = {}) {
      const refs = sources ?? (await listSources(config));
      if (!Array.isArray(refs)) {
        throw new ContentError(ERROR_CODES.INVALID_OPTION, 'sources must be an array');
      }
      const results = [];
      for (const ref of refs) {
        results.push(await this.process(ref, renderOpts));
      }
      return results;
    },
  };
}

/**
 * One-shot convenience wrapper for processing a single source.
 * @param {string | object} source
 * @param {string | object} [options] Config file path, config overrides, or render options.
 * @returns {Promise<{loaded: object, document: object, normalized: object, output: string}>}
 */
export async function processContent(source, options = {}) {
  const { configOverrides, renderOpts } = splitProcessOptions(options);
  const pipeline = await createContentPipeline(configOverrides);
  return pipeline.process(source, renderOpts);
}

function splitProcessOptions(options) {
  if (typeof options === 'string') {
    return { configOverrides: options, renderOpts: {} };
  }
  const { format, includeMetadata, ...configOverrides } = options ?? {};
  const renderOpts = {};
  if (format !== undefined) renderOpts.format = format;
  if (includeMetadata !== undefined) renderOpts.includeMetadata = includeMetadata;
  return { configOverrides, renderOpts };
}
