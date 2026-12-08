import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Create an isolated temporary content directory with automatic cleanup.
 * @param {string} [prefix]
 * @returns {Promise<{dir: string, write: (name: string, content: string | Uint8Array) => Promise<string>, cleanup: () => Promise<void>}>}
 */
