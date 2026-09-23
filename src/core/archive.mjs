import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export function sha256(bufferOrString) {
  return createHash('sha256').update(bufferOrString).digest('hex');
}

/**
 * List markdown documents in the configured content directory.
 * @param {object} config
 * @returns {Promise<Array<{name: string, path: string, bytes: number, sha256: string}>>}
 */
export async function listContentFiles(config) {
  const { contentDir, markdownExtension } = config;
  let entries;
  try {
    entries = await readdir(contentDir, { withFileTypes: true });
  } catch (error) {
    throw new Error(`Unable to read content directory ${contentDir}: ${error.message}`, { cause: error });
  }

  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(markdownExtension))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));

  const results = [];
  for (const entry of files) {
    const fullPath = path.join(contentDir, entry.name);
    const buffer = await readFile(fullPath);
    results.push({
      name: entry.name,
      path: fullPath,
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
