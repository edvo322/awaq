import assert from 'node:assert/strict';
import test from 'node:test';
import { parseArgs, run } from '../src/cli/index.mjs';
import { inspectArchive } from '../src/core/archive.mjs';
import { loadConfig } from '../src/core/config.mjs';

function capture() {
  const out = [];
  const err = [];
  return {
    out,
    err,
    io: {
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    },
  };
}

test('parseArgs handles default, flags and invalid input', () => {
  assert.deepEqual(parseArgs([]), { command: 'help' });
  assert.deepEqual(parseArgs(['inventory', '--config=custom.json']), {
    command: 'inventory',
    configPath: 'custom.json',
  });
  assert.deepEqual(parseArgs(['--config', 'a.json', 'verify']), {
    command: 'verify',
    configPath: 'a.json',
  });
  assert.throws(() => parseArgs(['--config']), /requires a file path/);
  assert.throws(() => parseArgs(['--config=']), /requires a file path/);
  assert.throws(() => parseArgs(['--unknown']), /Unknown option/);
  assert.throws(() => parseArgs(['verify', 'extra']), /Unexpected argument/);
});

test('CLI help and root commands', async () => {
  const help = capture();
  assert.equal(await run(['help'], help.io), 0);
  assert.match(help.out.join('\n'), /Usage:/);

  const root = capture();
  assert.equal(await run(['root'], root.io), 0);
  assert.equal(root.out.join('\n'), (await loadConfig()).projectRoot);
});
