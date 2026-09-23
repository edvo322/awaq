import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const defaultConfigPath = path.join(projectRoot, 'config', 'defaults.json');

/**
 * Load configuration from a JSON file, validating required fields and types.
 * @param {string} [configPath]
 * @returns {Promise<object>}
 */
