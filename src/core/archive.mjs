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
