#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const runnerDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(runnerDir, '..', '..');
const settings = JSON.parse(readFileSync(path.join(runnerDir, 'coverage.json'), 'utf8'));

