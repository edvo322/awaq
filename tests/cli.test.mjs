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

test('CLI help, root and defaults commands', async () => {
  const help = capture();
  assert.equal(await run(['help'], help.io), 0);
  assert.match(help.out.join('\n'), /Usage:/);
  assert.match(help.out.join('\n'), /defaults/);

  const root = capture();
  assert.equal(await run(['root'], root.io), 0);
  assert.equal(root.out.join('\n'), (await loadConfig()).projectRoot);

  const defaults = capture();
  assert.equal(await run(['defaults'], defaults.io), 0);
  const parsed = JSON.parse(defaults.out.join('\n'));
  assert.equal(parsed.projectName, 'awaq-content-baseline');
  assert.equal(parsed.pipeline.defaultFormat, 'text');
});

test('CLI inventory lists archived baseline', async () => {
  const captureIO = capture();
  assert.equal(await run(['inventory'], captureIO.io), 0);
  const output = captureIO.out.join('\n');
  assert.match(output, /2026科普围观：020系统彩票app-36氪港股\.md\t\d+ bytes\tsha256:[a-f0-9]{64}/);
});

test('CLI verify matches core inspection result', async () => {
  const captureIO = capture();
  assert.equal(await run(['verify'], captureIO.io), 0);
  const expected = await inspectArchive(await loadConfig());
  assert.equal(captureIO.out.join('\n'), `OK ${expected.name} (${expected.bytes} bytes, sha256:${expected.sha256})`);
});

test('CLI reports errors with exit code 1', async () => {
  const unknown = capture();
  assert.equal(await run(['unknown'], unknown.io), 1);
  assert.match(unknown.err.join('\n'), /Unknown command/);

  const badConfig = capture();
  assert.equal(await run(['verify', '--config', 'missing.json'], badConfig.io), 1);
  assert.match(badConfig.err.join('\n'), /Unable to read config/);

  const badArgs = capture();
  assert.equal(await run(['--config'], badArgs.io), 1);
  assert.match(badArgs.err.join('\n'), /requires a file path/);
});
