import assert from 'node:assert/strict';
import test from 'node:test';
import { ERROR_CODES } from '../../src/core/errors.mjs';
import {
  cleanTitle,
  extractLinks,
  extractTitle,
  parseDocument,
  parseMetadata,
  splitFrontmatter,
} from '../../src/core/parser/index.mjs';
import { resolveContentSchema } from '../../config/content-schema/index.mjs';
import { makeLoadedDocument } from '../helpers/fixtures.mjs';

test('parser: splitFrontmatter handles BOM, CRLF, quotes and schema enforcement', () => {
  const plain = splitFrontmatter('---\r\ntitle: "Quoted"\r\ndate: 2026-12-12\r\n---\r\n# Body\n');
  assert.deepEqual(plain.frontmatter, { title: 'Quoted', date: '2026-12-12' });
  assert.equal(plain.body, '# Body\n');

  const bom = splitFrontmatter('\uFEFF---\ntitle: BOM\n---\ntext');
  assert.equal(bom.frontmatter.title, 'BOM');
  assert.equal(bom.body, 'text');
  assert.deepEqual(splitFrontmatter('no frontmatter'), { frontmatter: {}, body: 'no frontmatter' });

  const schema = resolveContentSchema();
  const valid = splitFrontmatter('---\ntitle: Ok\ndate: 2026-12-12\n---\n# Heading\n', { schema });
  assert.equal(valid.frontmatter.title, 'Ok');
  assert.equal(valid.bodyStartLine, 4);
  assert.throws(
    () => splitFrontmatter('# No frontmatter', { schema, name: 'doc.md' }),
    (err) => err.code === ERROR_CODES.MISSING_REQUIRED_FIELD && err.line === 1,
  );
});
