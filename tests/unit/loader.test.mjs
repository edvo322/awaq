import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { resolveConfig } from '../../src/core/config.mjs';
import { ERROR_CODES } from '../../src/core/errors.mjs';
import { listSources, loadSource, loadSources, resolveSourcePath, sha256 } from '../../src/core/loader/index.mjs';
import { resolveContentSchema } from '../../config/content-schema/index.mjs';
import { createFixtureDir } from '../helpers/fixtures.mjs';

test('loader: sha256 and resolveSourcePath normal, boundary and error paths', async () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256(Buffer.from('abc')), sha256('abc'));

  const fixture = await createFixtureDir('awaq-loader-path-');
  try {
    const config = resolveConfig({ contentDir: fixture.dir });
    const nested = path.join(fixture.dir, 'sub');
    await mkdir(nested);

    const resolved = resolveSourcePath('doc.md', config);
    assert.equal(resolved.name, 'doc.md');
    assert.equal(resolved.path, path.join(fixture.dir, 'doc.md'));
    assert.deepEqual(resolveSourcePath({ name: 'doc.md' }, config), resolved);
    assert.deepEqual(resolveSourcePath({ path: path.join(fixture.dir, 'doc.md') }, config), resolved);
    assert.equal(resolveSourcePath(path.join(fixture.dir, 'doc.md'), config).name, 'doc.md');
    assert.equal(resolveSourcePath(config.archiveFileName, config).name, config.archiveFileName);

    assert.throws(() => resolveSourcePath('', config), (err) => err.code === ERROR_CODES.INVALID_OPTION);
    assert.throws(() => resolveSourcePath(null, config), /non-empty string/);
    assert.throws(() => resolveSourcePath('../escape.md', config), (err) => err.code === ERROR_CODES.INVALID_PATH);
    assert.throws(
      () => resolveSourcePath(path.join(nested, '..', '..', 'outside.md'), config),
      /escapes content directory/,
    );

    const strictConfig = resolveConfig({ contentDir: fixture.dir, contentSchema: resolveContentSchema() });
    assert.throws(() => resolveSourcePath('bad<name>.md', strictConfig), (err) => err.code === ERROR_CODES.INVALID_PATH);
    assert.throws(() => resolveSourcePath('CON.md', strictConfig), (err) => err.code === ERROR_CODES.INVALID_FILENAME);
    assert.throws(() => resolveSourcePath('note.txt', strictConfig), (err) => err.code === ERROR_CODES.INVALID_FILENAME);
    assert.equal(resolveSourcePath('valid.md', strictConfig).name, 'valid.md');
  } finally {
    await fixture.cleanup();
  }
});

test('loader: loadSource normal, empty, size, directory, missing and encoding errors', async () => {
  const fixture = await createFixtureDir('awaq-loader-read-');
  try {
    const config = resolveConfig({ contentDir: fixture.dir, maxContentBytes: 40 });
    await fixture.write('ok.md', '# Title\n\n正文');
    const loaded = await loadSource('ok.md', config);
    assert.equal(loaded.bytes, Buffer.byteLength('# Title\n\n正文', 'utf8'));
    assert.equal(loaded.sha256, sha256('# Title\n\n正文'));
    assert.equal(loaded.encoding, 'utf-8');

    await fixture.write('empty.md', '');
    await assert.rejects(loadSource('empty.md', config), (err) => err.code === ERROR_CODES.SOURCE_EMPTY);
    const emptyAllowed = await loadSource('empty.md', config, { allowEmpty: true, label: 'Optional' });
    assert.equal(emptyAllowed.text, '');
    assert.equal(emptyAllowed.bytes, 0);

    await fixture.write('large.md', 'x'.repeat(41));
    await assert.rejects(loadSource('large.md', config), (err) => {
      assert.equal(err.code, ERROR_CODES.SOURCE_TOO_LARGE);
      assert.deepEqual(err.details, [41, 40]);
      return true;
    });

    await mkdir(path.join(fixture.dir, 'folder.md'));
    await assert.rejects(loadSource('folder.md', config), (err) => err.code === ERROR_CODES.SOURCE_NOT_FILE);
    await assert.rejects(loadSource('missing.md', config), (err) => err.code === ERROR_CODES.SOURCE_NOT_FOUND);

    await fixture.write('invalid-utf8.md', Buffer.from([0xff, 0xfe, 0xfd]));
    await assert.rejects(loadSource('invalid-utf8.md', config), (err) => err.code === ERROR_CODES.INVALID_ENCODING);

    const schemaConfig = resolveConfig({
      contentDir: fixture.dir,
      contentSchema: resolveContentSchema({ allowBom: false }),
    });
    await fixture.write('bom.md', Buffer.from([0xef, 0xbb, 0xbf, ...Buffer.from('# Bom')]));
    await assert.rejects(loadSource('bom.md', schemaConfig), (err) => err.code === ERROR_CODES.INVALID_ENCODING);
    const bomAllowed = resolveConfig({ contentDir: fixture.dir, contentSchema: resolveContentSchema({ allowBom: true }) });
    assert.equal((await loadSource('bom.md', bomAllowed)).text, '# Bom');
  } finally {
    await fixture.cleanup();
  }
});

test('loader: listSources and loadSources validate directory, extension and schema', async () => {
  const fixture = await createFixtureDir('awaq-loader-list-');
  try {
    const config = resolveConfig({ contentDir: fixture.dir });
    assert.deepEqual(await listSources(config), []);
    assert.deepEqual(await loadSources(config), []);

    await fixture.write('b.md', '# B');
    await fixture.write('a.md', '# A');
    await fixture.write('notes.txt', 'ignored');
    await mkdir(path.join(fixture.dir, 'sub.md'));
    assert.deepEqual((await listSources(config)).map((item) => item.name), ['a.md', 'b.md']);
    assert.equal((await loadSources(config)).length, 2);

    await assert.rejects(listSources({}), (err) => err.code === ERROR_CODES.INVALID_OPTION);
    await assert.rejects(listSources({ contentDir: fixture.dir }), /markdownExtension/);
    await assert.rejects(
      listSources({ contentDir: path.join(fixture.dir, 'missing'), markdownExtension: '.md' }),
      (err) => err.code === ERROR_CODES.SOURCE_NOT_FOUND,
    );

    await fixture.write('bad:name.md', '# Bad');
    const strictConfig = resolveConfig({ contentDir: fixture.dir, contentSchema: resolveContentSchema() });
    await assert.rejects(listSources(strictConfig), (err) => err.code === ERROR_CODES.INVALID_PATH);
  } finally {
    await fixture.cleanup();
  }
});
