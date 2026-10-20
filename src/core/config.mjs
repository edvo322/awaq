import { readFileSync } from 'node:fs';
import { readFile as readFileAsync } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ContentError, ERROR_CODES } from './errors.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const defaultConfigPath = path.join(projectRoot, 'config', 'defaults.json');

const REQUIRED_KEYS = ['projectName', 'contentDir', 'archiveFileName', 'markdownExtension', 'maxContentBytes'];

function configError(message, cause) {
  return new ContentError(ERROR_CODES.INVALID_CONFIG, message, cause === undefined ? undefined : { cause });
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

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw configError(`${label} must be a non-empty string`);
  }
}

function assertPositiveInt(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw configError(`${label} must be a positive safe integer`);
  }
}

/**
 * Validate a configuration object and merge optional defaults.
 * @param {unknown} raw
 * @param {string} [source]
 * @returns {object}
 */
export function validateConfig(raw, source = 'config') {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw configError(`Config at ${source} must be a JSON object`);
  }

  for (const key of REQUIRED_KEYS) {
    if (!(key in raw)) {
      throw configError(`Missing required config key: ${key}`);
    }
  }

  assertNonEmptyString(raw.projectName, 'config.projectName');
  assertNonEmptyString(raw.contentDir, 'config.contentDir');
  assertNonEmptyString(raw.archiveFileName, 'config.archiveFileName');
  if (typeof raw.markdownExtension !== 'string' || !raw.markdownExtension.startsWith('.') || raw.markdownExtension.length === 1) {
    throw configError('config.markdownExtension must start with "." and include an extension');
  }
  assertPositiveInt(raw.maxContentBytes, 'config.maxContentBytes');

  if (raw.version !== undefined) {
    assertNonEmptyString(raw.version, 'config.version');
  }

  if (raw.pipeline !== undefined && (raw.pipeline === null || typeof raw.pipeline !== 'object' || Array.isArray(raw.pipeline))) {
    throw configError('config.pipeline must be an object');
  }
  const pipeline = { ...DEFAULT_PIPELINE, ...(raw.pipeline ?? {}) };
  if (!SUPPORTED_FORMATS.includes(pipeline.defaultFormat)) {
    throw configError(`config.pipeline.defaultFormat must be one of: ${SUPPORTED_FORMATS.join(', ')}`);
  }
  assertPositiveInt(pipeline.maxTitleLength, 'config.pipeline.maxTitleLength');
  assertPositiveInt(pipeline.maxBodyChars, 'config.pipeline.maxBodyChars');
  for (const flag of ['stripHtml', 'normalizeFullWidth', 'collapseBlankLines']) {
    if (typeof pipeline[flag] !== 'boolean') {
      throw configError(`config.pipeline.${flag} must be a boolean`);
    }
  }

  if (raw.cli !== undefined && (raw.cli === null || typeof raw.cli !== 'object' || Array.isArray(raw.cli))) {
    throw configError('config.cli must be an object');
  }
  const cli = { ...defaults.cli, ...(raw.cli ?? {}) };
  assertNonEmptyString(cli.defaultCommand, 'config.cli.defaultCommand');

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
    throw new TypeError('configPath must be a non-empty string');
  }

  let raw;
  try {
    raw = await readFileAsync(configPath, 'utf8');
  } catch (error) {
    throw new Error(`Unable to read config at ${configPath}: ${error.message}`, { cause: error });
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Invalid JSON in config at ${configPath}: ${error.message}`, { cause: error });
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError(`Config at ${configPath} must be a JSON object`);
  }

  for (const key of ['projectName', 'contentDir', 'archiveFileName', 'markdownExtension', 'maxContentBytes']) {
    if (!(key in parsed)) {
      throw new Error(`Missing required config key: ${key}`);
    }
  }

  if (typeof parsed.projectName !== 'string' || parsed.projectName.trim() === '') {
    throw new TypeError('config.projectName must be a non-empty string');
  }
  if (typeof parsed.contentDir !== 'string' || parsed.contentDir.trim() === '') {
    throw new TypeError('config.contentDir must be a non-empty string');
  }
  if (typeof parsed.archiveFileName !== 'string' || parsed.archiveFileName.trim() === '') {
    throw new TypeError('config.archiveFileName must be a non-empty string');
  }
  if (typeof parsed.markdownExtension !== 'string' || !parsed.markdownExtension.startsWith('.')) {
    throw new TypeError('config.markdownExtension must start with "."');
  }
  if (!Number.isSafeInteger(parsed.maxContentBytes) || parsed.maxContentBytes <= 0) {
    throw new TypeError('config.maxContentBytes must be a positive safe integer');
  }

  return {
    ...parsed,
    contentDir: path.resolve(projectRoot, parsed.contentDir),
    configPath,
    projectRoot,
  };
}

export { projectRoot, defaultConfigPath };
