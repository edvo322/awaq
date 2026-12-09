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

test('parser: cleanTitle and extractTitle handle markup, full-width links and limits', () => {
  assert.equal(cleanTitle('<strong>A &amp; B</strong> `code`'), 'A & B code');
  assert.equal(cleanTitle('[Label](https://example.com)'), 'Label');
  assert.equal(cleanTitle('abcdef', 3), 'ab…');
  assert.throws(() => cleanTitle('x', 1), (err) => err.code === ERROR_CODES.INVALID_OPTION);
  assert.throws(() => cleanTitle('x', 2.5), /integer/);

  assert.equal(extractTitle('# [Heading](https://example.com)'), 'Heading');
  assert.equal(extractTitle('plain first line'), 'plain first line');
  assert.equal(extractTitle('', { frontmatter: { title: ' From FM ' } }), 'From FM');
  assert.equal(extractTitle('x'.repeat(50), { maxTitleLength: 8 }), 'xxxxxxx…');
  assert.throws(() => extractTitle(null), (err) => err.code === ERROR_CODES.INVALID_DOCUMENT);
  assert.throws(() => extractTitle('title', { maxTitleLength: 0 }), /maxTitleLength/);
});

test('parser: extractLinks deduplicates HTTP(S), full-width and image syntax', () => {
  const body = [
    '[a](https://example.com)',
    '![img](＜https://img.test/pic.png＞ "title")',
    '[a](https://example.com)',
    '[relative](./local.md)',
    '[ftp](ftp://files.test/a)',
  ].join('\n');
  assert.deepEqual(extractLinks(body), ['https://example.com', 'https://img.test/pic.png']);
  assert.deepEqual(extractLinks(null), []);
  assert.deepEqual(extractLinks('no links here'), []);
});
