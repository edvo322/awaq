import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { resolveConfig } from '../../src/core/config.mjs';
import { ERROR_CODES } from '../../src/core/errors.mjs';
import { listSources, loadSource, loadSources, resolveSourcePath, sha256 } from '../../src/core/loader/index.mjs';
import { resolveContentSchema } from '../../config/content-schema/index.mjs';
import { createFixtureDir } from '../helpers/fixtures.mjs';
