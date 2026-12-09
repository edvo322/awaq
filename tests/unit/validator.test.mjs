import assert from 'node:assert/strict';
import test from 'node:test';
import { ERROR_CODES } from '../../src/core/errors.mjs';
import { resolveContentSchema } from '../../config/content-schema/index.mjs';
import {
  assertValidDocument,
  lineAtOffset,
  validateDocument,
  validateEncoding,
  validateFileName,
  validateFrontmatter,
  validateHeadings,
  validateLinks,
  validateSourcePath,
  validationError,
} from '../../src/core/validator/index.mjs';

const schema = resolveContentSchema();

test('validator: lineAtOffset, validationError and validateFileName normal/boundary/error', () => {
  assert.equal(lineAtOffset('a\nb\nc', 0), 1);
  assert.equal(lineAtOffset('a\nb\nc', 2), 2);
  assert.equal(lineAtOffset('a\nb\nc', 99), 3);
  const located = validationError(ERROR_CODES.INVALID_FIELD, 'bad', { file: 'a.md', line: 2, field: 'title' });
  assert.match(located.message, /a\.md:2: bad/);
  assert.equal(located.field, 'title');

  assert.equal(validateFileName('2026-12-12.md'), '2026-12-12.md');
  assert.equal(validateFileName('valid name.md', schema), 'valid name.md');
  const cases = [
    ['', ERROR_CODES.INVALID_FILENAME],
    [null, ERROR_CODES.INVALID_FILENAME],
    ['../escape.md', ERROR_CODES.INVALID_FILENAME],
    ['a\\b.md', ERROR_CODES.INVALID_FILENAME],
    ['.', ERROR_CODES.INVALID_FILENAME],
    ['..', ERROR_CODES.INVALID_FILENAME],
    ['note.txt', ERROR_CODES.INVALID_FILENAME],
    ['   .md', ERROR_CODES.INVALID_FILENAME],
    ['a:b.md', ERROR_CODES.INVALID_FILENAME],
    ['a<b.md', ERROR_CODES.INVALID_FILENAME],
    ['CON.md', ERROR_CODES.INVALID_FILENAME],
    ['trailing .md', ERROR_CODES.INVALID_FILENAME],
    [`${'x'.repeat(121)}.md`, ERROR_CODES.INVALID_FILENAME],
  ];
  for (const [name, code] of cases) {
    assert.throws(() => validateFileName(name, schema), (err) => err.code === code, String(name));
  }
  const ascii = resolveContentSchema({ fileName: { allowSpaces: false, allowUnicode: false } });
  assert.throws(() => validateFileName('中文.md', ascii), /ASCII only/);
  assert.throws(() => validateFileName('has space.md', ascii), /must not contain spaces/);
});

test('validator: validateSourcePath and validateEncoding reject unsafe input', () => {
  assert.equal(validateSourcePath('docs/content/a.md', schema), 'docs/content/a.md');
  assert.equal(validateSourcePath('C:\\content\\a.md', schema), 'C:\\content\\a.md');
  for (const raw of ['', '  ', null, 'a|b.md', 'a?b.md', '../secret.md', 'node_modules/a.md']) {
    assert.throws(() => validateSourcePath(raw, schema), (err) => err.code === ERROR_CODES.INVALID_PATH, String(raw));
  }

  assert.equal(validateEncoding(Buffer.from('hello'), { allowBom: true }), 'hello');
  assert.equal(validateEncoding(Buffer.from([0xef, 0xbb, 0xbf, 0x61]), { allowBom: true }), 'a');
  assert.throws(() => validateEncoding('not a buffer'), (err) => err.code === ERROR_CODES.INVALID_ENCODING);
  assert.throws(() => validateEncoding(Buffer.from('a'), { encoding: 'latin1' }), /Unsupported encoding/);
  assert.throws(() => validateEncoding(Buffer.from([0xef, 0xbb, 0xbf, 0x61])), /BOM is not allowed/);
  assert.throws(() => validateEncoding(Buffer.from([0xff, 0xfe, 0x61])), /UTF-16LE/);
  assert.throws(() => validateEncoding(Buffer.from([0xfe, 0xff, 0x61])), /UTF-16BE/);
  assert.throws(() => validateEncoding(Buffer.from([0xff, 0xfe, 0xfd])), /not valid UTF-8/);
});

test('validator: validateFrontmatter catches structure, field, date and boundary errors', () => {
  const valid = validateFrontmatter('---\ntitle: Hello\ndate: "2026-12-12"\n---\n# Body\n', schema);
  assert.deepEqual(valid.frontmatter, { title: 'Hello', date: '2026-12-12' });
  assert.equal(valid.body, '# Body\n');
  assert.equal(valid.bodyStartLine, 4);

  const optional = validateFrontmatter('no frontmatter', { ...schema, structure: { ...schema.structure, requireFrontmatter: false } });
  assert.deepEqual(optional.frontmatter, {});
  assert.equal(optional.bodyStartLine, 1);

  const cases = [
    ['---\ntitle: A\ndate: 2026-12-12\n', ERROR_CODES.INVALID_FRONTMATTER, /Unclosed/],
    ['---\nnot a field\n---\n', ERROR_CODES.INVALID_FRONTMATTER, /Malformed/],
    ['---\n1bad: value\n---\n', ERROR_CODES.INVALID_FRONTMATTER, /Invalid frontmatter key/],
    ['---\ntitle: A\ntitle: B\ndate: 2026-12-12\n---\n', ERROR_CODES.INVALID_FRONTMATTER, /Duplicate/],
    ['---\ntitle: A\ndate: 2026-12-12\nunknown: x\n---\n', ERROR_CODES.INVALID_FIELD, /Unknown/],
    ['---\ntitle: A\n---\n', ERROR_CODES.MISSING_REQUIRED_FIELD, /Missing required frontmatter field: date/],
    ['---\ntitle:\ndate: 2026-12-12\n---\n', ERROR_CODES.INVALID_FIELD, /empty/],
    ['---\ntitle: A\ndate: 2026-13-01\n---\n', ERROR_CODES.INVALID_DATE_FORMAT, /format/],
    ['---\ntitle: A\ndate: 2026-02-30\n---\n', ERROR_CODES.INVALID_DATE_FORMAT, /real calendar date/],
  ];
  for (const [text, code, pattern] of cases) {
    assert.throws(() => validateFrontmatter(text, schema, { file: 'doc.md', lineOffset: 3 }), (err) => {
      assert.equal(err.code, code, text);
      assert.match(err.message, pattern);
      assert.ok(err.line >= 3);
      return true;
    }, text);
  }
  assert.throws(
    () => validateFrontmatter('---\ntitle: A\ndate: 2026-12-12\n---\n', { ...schema, frontmatter: { ...schema.frontmatter, maxFields: 1 } }),
    (err) => err.code === ERROR_CODES.INVALID_FRONTMATTER,
  );
  assert.throws(
    () => validateFrontmatter(`---\ntitle: ${'x'.repeat(121)}\ndate: 2026-12-12\n---\n`, schema),
    (err) => err.code === ERROR_CODES.INVALID_FIELD,
  );
});

test('validator: validateHeadings respects fences, levels, H1 rules and length limits', () => {
  const result = validateHeadings('# Title\n\n```md\n###### ignored\n```\n\n## Section\n', schema);
  assert.deepEqual(result.headings.map((h) => h.level), [1, 2]);
  assert.equal(result.headings[1].line, 6);

  assert.throws(() => validateHeadings('## Only H2\n', schema), (err) => err.code === ERROR_CODES.INVALID_CONTENT_STRUCTURE);
  assert.throws(() => validateHeadings('# One\n# Two\n', schema), /exactly one level-1 heading/);
  assert.throws(() => validateHeadings('###### Deep\n', schema), (err) => err.code === ERROR_CODES.INVALID_HEADING_LEVEL);
  assert.throws(
    () => validateHeadings(`# ${'x'.repeat(121)}\n`, schema),
    (err) => err.code === ERROR_CODES.INVALID_CONTENT_STRUCTURE,
  );
  assert.throws(
    () => validateHeadings('# Title\n', { ...schema, structure: { ...schema.structure, minHeadingLevel: 2, maxHeadingLevel: 3 } }),
    (err) => err.code === ERROR_CODES.INVALID_HEADING_LEVEL,
  );
});

test('validator: validateLinks checks protocols, relative paths, length and line width', () => {
  const links = validateLinks('[a](https://example.com) and ![b](https://example.com/x.png)\n', schema);
  assert.deepEqual(links, ['https://example.com', 'https://example.com/x.png']);
  assert.deepEqual(validateLinks('[local](./other.md)\n', schema), []);

  const cases = [
    ['[x](javascript:alert(1))', ERROR_CODES.INVALID_LINK, /Unsupported link protocol/],
    ['[x](//example.com)', ERROR_CODES.INVALID_LINK, /Protocol-relative/],
    ['[x](../outside.md)', ERROR_CODES.INVALID_PATH, /Invalid relative link path/],
    ['[x](/absolute.md)', ERROR_CODES.INVALID_PATH, /Invalid relative link path/],
    [`[x](${`https://e.co/${'a'.repeat(2050)}`})`, ERROR_CODES.INVALID_LINK, /exceeds/],
    [`${'a'.repeat(2001)}`, ERROR_CODES.INVALID_CONTENT_STRUCTURE, /Line exceeds/],
  ];
  for (const [body, code, pattern] of cases) {
    assert.throws(() => validateLinks(body, schema, { file: 'doc.md' }), (err) => {
      assert.equal(err.code, code, body.slice(0, 30));
      assert.match(err.message, pattern);
      return true;
    }, body.slice(0, 30));
  }
  assert.throws(
    () => validateLinks('[x](./local.md)\n', { ...schema, links: { ...schema.links, allowRelative: false } }),
    /Relative links are not allowed/,
  );
});

test('validator: validateDocument aggregates diagnostics and assertValidDocument throws first', () => {
  const valid = validateDocument({ name: 'ok.md', text: '---\ntitle: Ok\ndate: 2026-12-12\n---\n# Title\n' }, { schema });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, []);
  assert.equal(assertValidDocument({ name: 'ok.md', text: valid.body ? '---\ntitle: Ok\ndate: 2026-12-12\n---\n# Title\n' : '' }, { schema }).valid, true);

  const broken = validateDocument({
    name: 'bad:name.md',
    text: '---\ntitle: Bad\ndate: 2026-02-30\n---\n## No H1\n[x](javascript:alert(1))\n',
  }, { schema });
  assert.equal(broken.valid, false);
  assert.ok(broken.errors.length >= 3);
  assert.ok(broken.errors.some((err) => err.code === ERROR_CODES.INVALID_FILENAME));
  assert.ok(broken.errors.some((err) => err.code === ERROR_CODES.INVALID_DATE_FORMAT));
  assert.ok(broken.errors.some((err) => err.code === ERROR_CODES.INVALID_LINK));

  assert.throws(() => assertValidDocument({ name: 'ok.md' }, { schema }), (err) => err.code === ERROR_CODES.INVALID_DOCUMENT);
  assert.throws(() => assertValidDocument({ name: 'bad:name.md', text: '---\ntitle: A\ndate: 2026-12-12\n---\n# A\n' }, { schema }), (err) => err.code === ERROR_CODES.INVALID_FILENAME);
  assert.equal(validateDocument(null, { schema }).valid, false);
});
