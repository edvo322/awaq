import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inspectArchive, listContentFiles, sha256 } from '../src/core/archive.mjs';
import { loadConfig } from '../src/core/config.mjs';

function makeConfig(overrides = {}) {
  return {
    contentDir: process.cwd(),
    archiveFileName: 'doc.md',
    markdownExtension: '.md',
    maxContentBytes: 1024,
    ...overrides,
  };
}

test('sha256 returns stable hex digest', () => {
  assert.equal(
    sha256('hello'),
    '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
  );
});

test('loadConfig loads and resolves default config', async () => {
  const config = await loadConfig();
  assert.equal(config.projectName, 'awaq-content-baseline');
  assert.equal(path.basename(config.contentDir), 'content');
  assert.equal(config.archiveFileName, '2026科普围观：020系统彩票app-36氪港股.md');
  assert.ok(config.maxContentBytes > 0);
});
