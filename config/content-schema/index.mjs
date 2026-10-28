import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const schemaConfigPath = fileURLToPath(new URL('./defaults.json', import.meta.url));

const rawDefaults = JSON.parse(readFileSync(schemaConfigPath, 'utf8'));

export const CONTENT_SCHEMA = Object.freeze(structuredClone(rawDefaults));

export const DATE_FORMATS = Object.freeze({
  'YYYY-MM-DD': /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  'YYYY-MM-DDTHH:mm:ssZ': /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/,
});

export const FRONTMATTER_KEY_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

function schemaError(message) {
  const error = new Error(message);
  error.name = 'ContentSchemaError';
  return error;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function assertStringArray(value, label, { min = 0 } = {}) {
  if (!Array.isArray(value) || value.length < min || value.some((item) => typeof item !== 'string' || item.trim() === '')) {
    throw schemaError(`${label} must be an array of non-empty strings${min ? ` with at least ${min} item(s)` : ''}`);
  }
}

function assertPositiveInt(value, label) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw schemaError(`${label} must be a positive safe integer`);
  }
}

function assertBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw schemaError(`${label} must be a boolean`);
  }
}

/**
 * Validate and merge a partial content schema against the packaged defaults.
 * @param {unknown} [overrides]
 * @returns {object} A deep-cloned effective schema.
 */
