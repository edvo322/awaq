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
