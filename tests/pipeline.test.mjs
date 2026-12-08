import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import * as api from '../src/public-api/index.mjs';

function makeDocument(text, overrides = {}) {
  return {
    name: 'sample.md',
    path: '/tmp/sample.md',
    bytes: Buffer.byteLength(text),
    sha256: api.sha256(text),
    encoding: 'utf-8',
    text,
    ...overrides,
  };
}

test('public API exports stable core interfaces and defaults', () => {
  assert.equal(typeof api.createContentPipeline, 'function');
  assert.equal(typeof api.processContent, 'function');
  assert.equal(typeof api.loadSource, 'function');
  assert.equal(typeof api.parseDocument, 'function');
  assert.equal(typeof api.normalizeDocument, 'function');
  assert.equal(typeof api.renderDocument, 'function');
  assert.equal(api.getDefaultConfig().pipeline.defaultFormat, 'text');
  assert.deepEqual([...api.SUPPORTED_FORMATS], ['text', 'json', 'markdown', 'index', 'summary']);
  assert.equal(api.ERROR_CODES.SOURCE_TOO_LARGE, 'SOURCE_TOO_LARGE');
  assert.ok(new api.ContentError('CODE', 'msg') instanceof Error);
});

test('config resolution and validation merge pipeline defaults', () => {
  const config = api.resolveConfig({ projectName: 'custom', pipeline: { defaultFormat: 'json' } });
  assert.equal(config.projectName, 'custom');
  assert.equal(config.pipeline.defaultFormat, 'json');
  assert.equal(config.pipeline.stripHtml, true);
  assert.equal(api.validateConfig(api.getDefaultConfig()).version, '0.2.0');

  assert.throws(() => api.validateConfig({ projectName: 'x' }), /Missing required config key/);
  assert.throws(
    () => api.resolveConfig({ pipeline: { defaultFormat: 'yaml' } }),
    /defaultFormat must be one of/,
  );
  assert.throws(
    () => api.resolveConfig({ pipeline: { maxBodyChars: 0 } }),
    /maxBodyChars must be a positive safe integer/,
  );
  assert.throws(() => api.resolveConfig(null), /Config overrides must be an object/);
});

test('loader reads sources and enforces size, UTF-8 and path boundaries', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'awaq-loader-'));
  try {
    const config = api.resolveConfig({ contentDir: dir, maxContentBytes: 64 });
    const filePath = path.join(dir, 'doc.md');
    await writeFile(filePath, '# 标题\n\n本性内容', 'utf8');
    const loaded = await api.loadSource('doc.md', config);
    assert.equal(loaded.name, 'doc.md');
    assert.equal(loaded.text, '# 标题\n\n本性内容');
    assert.equal(loaded.encoding, 'utf-8');
    assert.equal(loaded.sha256, api.sha256(loaded.text));

    assert.equal((await api.listSources(config))[0].name, 'doc.md');
    assert.equal((await api.loadSources(config)).length, 1);

    await assert.rejects(api.loadSource('../escape.md', config), /escapes content directory/);
    await assert.rejects(api.loadSource('', config), /non-empty string/);

    await writeFile(path.join(dir, 'big.md'), 'x'.repeat(65), 'utf8');
    await assert.rejects(api.loadSource('big.md', config), (err) => err.code === api.ERROR_CODES.SOURCE_TOO_LARGE);

    await writeFile(path.join(dir, 'empty.md'), '', 'utf8');
    await assert.rejects(api.loadSource('empty.md', config), (err) => err.code === api.ERROR_CODES.SOURCE_EMPTY);

    await writeFile(path.join(dir, 'bad.md'), Buffer.from([0xFF, 0xFE, 0xFD]));
    await assert.rejects(api.loadSource('bad.md', config), (err) => err.code === api.ERROR_CODES.INVALID_DOCUMENT);

    await assert.rejects(api.loadSource('missing.md', config), (err) => err.code === api.ERROR_CODES.SOURCE_NOT_FOUND);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('parser handles frontmatter, headings, links and invalid input', () => {
  const text = '---\ntitle: Front Title\n---\n# Heading\n\nSee [site](https://example.com) and ![img](https://img.test/a.png).\n';
  const doc = api.parseDocument(makeDocument(text));
  assert.equal(doc.metadata.title, 'Front Title');
  assert.equal(doc.metadata.heading, 'Heading');
  assert.deepEqual(doc.metadata.links, ['https://example.com', 'https://img.test/a.png']);
  assert.equal(doc.metadata.frontmatter.title, 'Front Title');
  assert.ok(doc.body.startsWith('# Heading'));

  assert.equal(api.extractTitle('# <strong>Hello</strong> World'), 'Hello World');
  assert.equal(api.extractTitle('plain first line'), 'plain first line');
  assert.equal(api.extractTitle('x'.repeat(300), { maxTitleLength: 10 }), 'xxxxxxxxx…');
  assert.deepEqual(api.splitFrontmatter('no frontmatter').frontmatter, {});
  assert.throws(() => api.parseDocument(null), /string or a loaded document/);
  assert.throws(() => api.extractTitle('title', { maxTitleLength: 1 }), /maxTitleLength/);
});

test('normalizer strips HTML, converts full width, collapses blanks and truncates', () => {
  const result = api.applyNormalization(
    '<strong>６６ＲＹ．ＶＩＰ</strong>  \r\n\r\n\r\nhello &amp; world  ',
    { maxBodyChars: 100 },
  );
  assert.equal(result.text, '66RY.VIP\n\nhello & world');
  assert.equal(result.truncated, false);
  assert.equal(api.toHalfWidth('ＡＢＣ１２３'), 'ABC123');
  assert.equal(api.stripHtml('<h1>Hi</h1>&nbsp;there'), ' Hi  there');

  const limited = api.applyNormalization('abcdef', { maxBodyChars: 3 });
  assert.equal(limited.text, 'ab…');
  assert.equal(limited.truncated, true);

  const preserved = api.normalizeDocument(api.parseDocument(makeDocument('# 标题\n\n<em>全角</em>')), {
    stripHtml: false,
    maxBodyChars: 500,
  });
  assert.equal(preserved.title, '标题');
  assert.match(preserved.text, /<em>全角<\/em>/);
  assert.throws(() => api.normalizeDocument({}), /parsed document/);
  assert.throws(() => api.applyNormalization(123), /must be a string/);
});

test('renderer supports text, json, markdown formats and validates input', () => {
  const normalized = api.normalizeDocument(api.parseDocument(makeDocument('# Demo\n\nBody text')));
  assert.match(api.renderDocument(normalized, { format: 'text' }), /Demo \(sample\.md\)/);
  assert.match(api.renderDocument(normalized, { format: 'markdown' }), /^# Demo/);

  const json = JSON.parse(api.renderDocument(normalized, { format: 'json', includeMetadata: true }));
  assert.equal(json.title, 'Demo');
  assert.equal(json.sha256, normalized.sha256);
  assert.deepEqual(json.links, []);

  assert.equal(api.resolveFormat({}), 'text');
  assert.equal(api.resolveFormat({ format: 'json' }), 'json');
  assert.throws(() => api.resolveFormat({ format: 'xml' }), (err) => err.code === api.ERROR_CODES.INVALID_FORMAT);
  assert.throws(() => api.renderDocument(null), /normalized document/);
  assert.equal(api.renderDocuments([], { format: 'text' }), '');
  assert.equal(JSON.parse(api.renderDocuments([normalized, normalized], { format: 'json' })).length, 2);
});

test('createContentPipeline and processContent execute the full modular flow', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'awaq-pipeline-'));
  try {
    await writeFile(path.join(dir, 'a.md'), '---\ntitle: Cleaned\n---\n\n<strong>６６ＲＹ．ＣＣ</strong>\n\n[link](https://example.org)\n', 'utf8');
    const pipeline = await api.createContentPipeline({
      contentDir: dir,
      pipeline: { defaultFormat: 'json' },
    });
    const result = await pipeline.process('a.md', { includeMetadata: true });
    assert.equal(result.document.metadata.title, 'Cleaned');
    assert.equal(result.normalized.text, '66RY.CC\n\n[link](https://example.org)');
    assert.equal(JSON.parse(result.output).title, 'Cleaned');
    assert.equal(JSON.parse(result.output).links[0], 'https://example.org');

    const all = await pipeline.processAll();
    assert.equal(all.length, 1);

    const oneShot = await api.processContent('a.md', {
      contentDir: dir,
      format: 'markdown',
      pipeline: { defaultFormat: 'text' },
    });
    assert.match(oneShot.output, /^# Cleaned/);
    await assert.rejects(pipeline.processAll('not-an-array'), /must be an array/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
