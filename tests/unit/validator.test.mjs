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
