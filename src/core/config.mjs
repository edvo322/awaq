import { readFileSync } from 'node:fs';
import { readFile as readFileAsync } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ContentError, ERROR_CODES, normalizeError } from './errors.mjs';
import { GROUP_FIELDS, SORT_FIELDS, SORT_ORDERS } from './indexer/index.mjs';
import { SUPPORTED_FORMATS } from './renderer/index.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const defaultConfigPath = path.join(projectRoot, 'config', 'defaults.json');

const REQUIRED_KEYS = ['projectName', 'contentDir', 'archiveFileName', 'markdownExtension', 'maxContentBytes'];

function configError(message, cause, file) {
  return new ContentError(ERROR_CODES.INVALID_CONFIG, message, {
    ...(file === undefined ? {} : { file }),
    ...(cause === undefined ? {} : { cause }),
  });
}

/**
 * Return an immutable snapshot of the packaged defaults.
 * @returns {Readonly<object>}
 */
export function getDefaultConfig() {
  return structuredClone(defaults);
}

const defaults = JSON.parse(readFileSync(defaultConfigPath, 'utf8'));
Object.freeze(defaults.pipeline);
Object.freeze(defaults.cli);
Object.freeze(defaults);

const DEFAULT_PIPELINE = defaults.pipeline;

/**
 * Validate a configuration object and merge optional defaults.
 * @param {unknown} raw
 * @param {string} [source]
 * @returns {object}
 */
export function validateConfig(raw, source = 'config', file) {
  const fail = (message) => configError(message, undefined, file);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw fail(`Config at ${source} must be a JSON object`);
  }

  for (const key of REQUIRED_KEYS) {
    if (!(key in raw)) {
      throw fail(`Missing required config key: ${key}`);
    }
  }

  const assertNonEmpty = (value, label) => {
    if (typeof value !== 'string' || value.trim() === '') {
      throw fail(`${label} must be a non-empty string`);
    }
  };
  const assertPosInt = (value, label) => {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw fail(`${label} must be a positive safe integer`);
    }
  };

  assertNonEmpty(raw.projectName, 'config.projectName');
  assertNonEmpty(raw.contentDir, 'config.contentDir');
  assertNonEmpty(raw.archiveFileName, 'config.archiveFileName');
  if (typeof raw.markdownExtension !== 'string' || !raw.markdownExtension.startsWith('.') || raw.markdownExtension.length === 1) {
    throw fail('config.markdownExtension must start with "." and include an extension');
  }
  assertPosInt(raw.maxContentBytes, 'config.maxContentBytes');

  if (raw.version !== undefined) {
    assertNonEmpty(raw.version, 'config.version');
  }

  if (raw.pipeline !== undefined && (raw.pipeline === null || typeof raw.pipeline !== 'object' || Array.isArray(raw.pipeline))) {
    throw fail('config.pipeline must be an object');
  }
  const pipeline = { ...DEFAULT_PIPELINE, ...(raw.pipeline ?? {}) };
  if (!SUPPORTED_FORMATS.includes(pipeline.defaultFormat)) {
    throw fail(`config.pipeline.defaultFormat must be one of: ${SUPPORTED_FORMATS.join(', ')}`);
  }
  if (!SORT_FIELDS.includes(pipeline.indexSortBy)) {
    throw fail(`config.pipeline.indexSortBy must be one of: ${SORT_FIELDS.join(', ')}`);
  }
  if (!SORT_ORDERS.includes(pipeline.indexOrder)) {
    throw fail(`config.pipeline.indexOrder must be one of: ${SORT_ORDERS.join(', ')}`);
  }
  if (!GROUP_FIELDS.includes(pipeline.indexGroupBy)) {
    throw fail(`config.pipeline.indexGroupBy must be one of: ${GROUP_FIELDS.join(', ')}`);
  }
  assertPosInt(pipeline.maxTitleLength, 'config.pipeline.maxTitleLength');
  assertPosInt(pipeline.maxBodyChars, 'config.pipeline.maxBodyChars');
  for (const flag of ['stripHtml', 'normalizeFullWidth', 'collapseBlankLines']) {
    if (typeof pipeline[flag] !== 'boolean') {
      throw fail(`config.pipeline.${flag} must be a boolean`);
    }
  }

  if (raw.cli !== undefined && (raw.cli === null || typeof raw.cli !== 'object' || Array.isArray(raw.cli))) {
    throw fail('config.cli must be an object');
  }
  const cli = { ...defaults.cli, ...(raw.cli ?? {}) };
  assertNonEmpty(cli.defaultCommand, 'config.cli.defaultCommand');

  return {
    ...raw,
    version: raw.version ?? defaults.version,
    pipeline,
    cli,
  };
}

const SUPPORTED_FORMATS = ['text', 'json', 'markdown'];

/**
 * Resolve a config object against packaged defaults and the project root.
 * @param {object} [overrides]
 * @returns {object}
 */
export function resolveConfig(overrides = {}) {
  if (overrides === null || typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw configError('Config overrides must be an object');
  }
  const merged = {
    ...getDefaultConfig(),
    ...overrides,
    pipeline: { ...DEFAULT_PIPELINE, ...(overrides.pipeline ?? {}) },
    cli: { ...defaults.cli, ...(overrides.cli ?? {}) },
  };
  const validated = validateConfig(merged, 'resolved config');
  return {
    ...validated,
    contentDir: path.resolve(projectRoot, validated.contentDir),
    configPath: defaultConfigPath,
    projectRoot,
  };
}

/**
 * Load configuration from a JSON file, validating required fields and types.
 * @param {string} [configPath]
 * @returns {Promise<object>}
 */
export async function loadConfig(configPath = defaultConfigPath) {
  if (typeof configPath !== 'string' || configPath.trim() === '') {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'configPath must be a non-empty string');
  }

  let raw;
  try {
    raw = await readFileAsync(configPath, 'utf8');
  } catch (error) {
    const normalized = normalizeError(error, { file: configPath });
    throw new ContentError(
      normalized.code === ERROR_CODES.SOURCE_NOT_FOUND ? ERROR_CODES.CONFIG_NOT_FOUND : normalized.code,
      `Unable to read config at ${configPath}: ${error.message}`,
      { file: configPath, cause: error },
    );
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ContentError(
      ERROR_CODES.INVALID_CONFIG_JSON,
      `Invalid JSON in config at ${configPath}: ${error.message}`,
      { file: configPath, cause: error },
    );
  }

  const validated = validateConfig(parsed, configPath, configPath);
  return {
    ...validated,
    contentDir: path.resolve(projectRoot, validated.contentDir),
    configPath,
    projectRoot,
  };
}

export { projectRoot, defaultConfigPath, defaults as defaultConfig };
