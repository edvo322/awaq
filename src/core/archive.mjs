import { readFile } from 'node:fs/promises';
import { ContentError, ERROR_CODES, normalizeError } from './errors.mjs';
import { loadSource, listSources, sha256 } from './loader/index.mjs';

export { sha256 };

/**
 * List markdown documents in the configured content directory.
 * @param {object} config
 * @returns {Promise<Array<{name: string, path: string, bytes: number, sha256: string}>>}
 */
export async function listContentFiles(config) {
  const refs = await listSources(config);
  const results = [];
  for (const ref of refs) {
    let buffer;
    try {
      buffer = await readFile(ref.path);
    } catch (error) {
      const normalized = normalizeError(error, { file: ref.path });
      throw new ContentError(
        normalized.code,
        `Unable to read ${ref.name}: ${error.message}`,
        { file: ref.path, cause: error },
      );
    }
    results.push({
      name: ref.name,
      path: ref.path,
      bytes: buffer.length,
      sha256: sha256(buffer),
    });
  }
  return results;
}

/**
 * Validate the archived baseline document exists and is within size limits.
 * @param {object} config
 * @returns {Promise<{name: string, path: string, bytes: number, sha256: string}>}
 */
export async function inspectArchive(config) {
  const { text, encoding, ...info } = await loadSource(config.archiveFileName, config, {
    label: 'Archived document',
  });
  return info;
}
