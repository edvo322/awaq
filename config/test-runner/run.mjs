#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runnerDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(runnerDir, '..', '..');
const settings = JSON.parse(readFileSync(path.join(runnerDir, 'coverage.json'), 'utf8'));

const args = ['--test', '--experimental-test-coverage'];
for (const [key, value] of Object.entries(settings.thresholds)) {
  args.push(`--test-coverage-${key}=${value}`);
}
for (const pattern of settings.exclude ?? []) {
  args.push(`--test-coverage-exclude=${pattern}`);
}
for (const glob of settings.testGlobs) {
  args.push(glob);
}

const result = spawnSync(process.execPath, args, {
  cwd: projectRoot,
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  console.error(`Unable to start test runner: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
