import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Create an isolated temporary content directory with automatic cleanup.
 * @param {string} [prefix]
 * @returns {Promise<{dir: string, write: (name: string, content: string | Uint8Array) => Promise<string>, cleanup: () => Promise<void>}>}
 */
export async function createFixtureDir(prefix = 'awaq-test-') {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  return {
    dir,
    write: async (name, content) => {
      const target = path.join(dir, name);
      await writeFile(target, content);
      return target;
    },
    cleanup: async () => {
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/**
 * Build a loaded-document shaped record for parser / normalizer / renderer unit tests.
 * @param {string} text
 * @param {object} [overrides]
 * @returns {object}
 */
export function makeLoadedDocument(text, overrides = {}) {
  return {
    name: 'sample.md',
    path: '/virtual/sample.md',
    bytes: Buffer.byteLength(text, 'utf8'),
    sha256: 'a'.repeat(64),
    encoding: 'utf-8',
    text,
    ...overrides,
  };
}
