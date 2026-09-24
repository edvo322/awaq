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

test('loadConfig rejects invalid config files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'awaq-config-'));
  try {
    const missing = path.join(dir, 'missing.json');
    await assert.rejects(loadConfig(missing), /Unable to read config/);

    const badJson = path.join(dir, 'bad.json');
    await writeFile(badJson, '{not json', 'utf8');
    await assert.rejects(loadConfig(badJson), /Invalid JSON/);

    const missingKey = path.join(dir, 'missing-key.json');
    await writeFile(missingKey, JSON.stringify({ projectName: 'x' }), 'utf8');
    await assert.rejects(loadConfig(missingKey), /Missing required config key/);

    const badSize = path.join(dir, 'bad-size.json');
    await writeFile(
      badSize,
      JSON.stringify({
        projectName: 'x',
        contentDir: 'docs/content',
        archiveFileName: 'a.md',
        markdownExtension: '.md',
        maxContentBytes: -1,
      }),
      'utf8',
    );
    await assert.rejects(loadConfig(badSize), /maxContentBytes/);

    await assert.rejects(loadConfig(''), /non-empty string/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('listContentFiles returns sorted markdown files only', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'awaq-content-'));
  try {
    await writeFile(path.join(dir, 'b.md'), 'beta', 'utf8');
    await writeFile(path.join(dir, 'a.md'), 'alpha', 'utf8');
    await writeFile(path.join(dir, 'notes.txt'), 'ignore me', 'utf8');
    await mkdir(path.join(dir, 'sub.md'));

    const files = await listContentFiles(makeConfig({ contentDir: dir }));
    assert.deepEqual(files.map((f) => f.name), ['a.md', 'b.md']);
    assert.equal(files[0].bytes, 5);
    assert.equal(files[0].sha256, sha256('alpha'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('listContentFiles throws on missing directory', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'awaq-content-'));
  await rm(dir, { recursive: true, force: true });
  await assert.rejects(listContentFiles(makeConfig({ contentDir: dir })), /Unable to read content directory/);
});

test('inspectArchive validates baseline file and enforces bounds', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'awaq-archive-'));
  try {
    const filePath = path.join(dir, 'doc.md');
    await writeFile(filePath, 'baseline content', 'utf8');
    const info = await inspectArchive(makeConfig({ contentDir: dir }));
    assert.equal(info.name, 'doc.md');
    assert.equal(info.bytes, 16);
    assert.equal(info.sha256, sha256('baseline content'));

    await assert.rejects(
      inspectArchive(makeConfig({ contentDir: dir, maxContentBytes: 4 })),
      /exceeds maxContentBytes/,
    );
    await writeFile(filePath, '', 'utf8');
    await assert.rejects(inspectArchive(makeConfig({ contentDir: dir })), /empty/);
    await rm(filePath);
    await assert.rejects(inspectArchive(makeConfig({ contentDir: dir })), /not found/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
