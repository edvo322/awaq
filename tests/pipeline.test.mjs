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
  assert.deepEqual([...api.SUPPORTED_FORMATS], ['text', 'json', 'markdown']);
  assert.equal(api.ERROR_CODES.SOURCE_TOO_LARGE, 'SOURCE_TOO_LARGE');
  assert.ok(new api.ContentError('CODE', 'msg') instanceof Error);
});
