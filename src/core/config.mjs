import { readFileSync } from 'node:fs';
import { readFile as readFileAsync } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ContentError, ERROR_CODES } from './errors.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const defaultConfigPath = path.join(projectRoot, 'config', 'defaults.json');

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
    raw = await readFile(configPath, 'utf8');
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
