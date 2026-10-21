import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ContentError, ERROR_CODES } from '../errors.mjs';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

/**
 * Compute a lowercase hex SHA-256 digest of a buffer or string.
 * @param {string | Uint8Array} bufferOrString
 * @returns {string}
 */
export function sha256(bufferOrString) {
  return createHash('sha256').update(bufferOrString).digest('hex');
}

/**
 * Resolve a source reference (file name, relative path, absolute path or descriptor)
 * to an absolute path inside the configured content directory.
 * @param {string | {name?: string, path?: string}} source
 * @param {object} [config]
 * @returns {{name: string, path: string}}
 */
