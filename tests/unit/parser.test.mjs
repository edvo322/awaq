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
