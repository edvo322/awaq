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
