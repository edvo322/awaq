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

    /**
     * Build a directory index for all sources or an explicit list of documents.
     * @param {Array<string | object>} [sources]
     * @param {{sortBy?: string, order?: string, groupBy?: string}} [indexOpts]
     * @returns {Promise<object>}
     */
    async index(sources, indexOpts = {}) {
      const results = await this.processBatch(sources, { format: 'json' });
      return buildIndex(results.map((item) => item.normalized), {
        sortBy: config.pipeline.indexSortBy,
        order: config.pipeline.indexOrder,
        groupBy: config.pipeline.indexGroupBy,
        ...indexOpts,
      });
    },

    /**
     * Summarize all sources or an explicit list of documents.
     * @param {Array<string | object>} [sources]
     * @param {object} [indexOpts]
     * @returns {Promise<object>}
     */
    async summarize(sources, indexOpts = {}) {
      const results = await this.processBatch(sources, { format: 'json' });
      return summarizeDirectory(results.map((item) => item.normalized), indexOpts);
    },

    /**
     * Check links and internal references across all sources or an explicit list.
     * @param {Array<string | object>} [sources]
     * @param {object} [checkOpts]
     * @returns {Promise<object>}
     */
    async checkLinks(sources, checkOpts = {}) {
      const results = await this.processBatch(sources, { format: 'json' });
      return checkLinks(results.map((item) => item.normalized), checkOpts);
    },

    /**
     * Process multiple sources and optionally render them as one combined output.
     * @param {Array<string | object>} [sources]
     * @param {{format?: string, includeMetadata?: boolean, renderAll?: boolean, title?: string, sortBy?: string, order?: string, groupBy?: string, json?: boolean}} [batchOpts]
     * @returns {Promise<{results: object[], output?: string, linkReport?: object}>}
     */
    async processBatch(sources, batchOpts = {}) {
      const refs = sources ?? (await listSources(config));
      if (!Array.isArray(refs)) {
        throw new ContentError(ERROR_CODES.INVALID_OPTION, 'sources must be an array');
      }
      const {
        renderAll = false,
        format,
        includeMetadata,
        title,
        sortBy,
        order,
        groupBy,
        json,
        ...extraOpts
      } = batchOpts;
      const results = [];
      for (const ref of refs) {
        results.push(await this.process(ref, { format: 'json', includeMetadata }));
      }
      const normalized = results.map((item) => item.normalized);
      const linkReport = checkLinks(normalized, extraOpts);
      const bundle = { results, linkReport };
      if (renderAll) {
        bundle.output = renderDocuments(normalized, {
          format: format ?? config.pipeline.defaultFormat,
          includeMetadata,
          title,
          sortBy: sortBy ?? config.pipeline.indexSortBy,
          order: order ?? config.pipeline.indexOrder,
          groupBy: groupBy ?? config.pipeline.indexGroupBy,
          json,
          pipeline: config.pipeline,
        });
      }
      return bundle;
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

/**
 * One-shot batch wrapper for processing multiple sources and rendering combined output.
 * @param {Array<string | object>} [sources]
 * @param {string | object} [options] Config file path, config overrides, or batch options.
 * @returns {Promise<{results: object[], output?: string, linkReport?: object}>}
 */
export async function processContents(sources, options = {}) {
  const { configOverrides, batchOpts } = splitProcessOptions(options);
  const pipeline = await createContentPipeline(configOverrides);
  return pipeline.processBatch(sources, batchOpts);
}

function splitProcessOptions(options) {
  if (typeof options === 'string') {
    return { configOverrides: options, renderOpts: {}, batchOpts: {} };
  }
  const {
    format,
    includeMetadata,
    renderAll,
    title,
    sortBy,
    order,
    groupBy,
    json,
    schema,
    knownFiles,
    ...configOverrides
  } = options ?? {};
  const renderOpts = {};
  const batchOpts = {};
  if (format !== undefined) { renderOpts.format = format; batchOpts.format = format; }
  if (includeMetadata !== undefined) { renderOpts.includeMetadata = includeMetadata; batchOpts.includeMetadata = includeMetadata; }
  for (const [key, value] of Object.entries({ renderAll, title, sortBy, order, groupBy, json, schema, knownFiles })) {
    if (value !== undefined) batchOpts[key] = value;
  }
  return { configOverrides, renderOpts, batchOpts };
}
