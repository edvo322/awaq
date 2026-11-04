import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ContentError, ERROR_CODES } from '../../src/core/errors.mjs';

export const schemaConfigPath = fileURLToPath(new URL('./defaults.json', import.meta.url));

const rawDefaults = JSON.parse(readFileSync(schemaConfigPath, 'utf8'));

export const CONTENT_SCHEMA = Object.freeze(structuredClone(rawDefaults));

export const DATE_FORMATS = Object.freeze({
  'YYYY-MM-DD': /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  'YYYY-MM-DDTHH:mm:ssZ': /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/,
});

export const FRONTMATTER_KEY_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

function schemaError(message) {
  return new ContentError(ERROR_CODES.INVALID_SCHEMA, message);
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
export function resolveContentSchema(overrides = {}) {
  if (overrides === undefined || overrides === null) {
    return structuredClone(CONTENT_SCHEMA);
  }
  if (!isPlainObject(overrides)) {
    throw schemaError('content schema must be a JSON object');
  }

  const merged = structuredClone(CONTENT_SCHEMA);
  for (const section of ['fileName', 'frontmatter', 'structure', 'links', 'paths']) {
    if (overrides[section] !== undefined) {
      if (!isPlainObject(overrides[section])) {
        throw schemaError(`content schema.${section} must be an object`);
      }
      Object.assign(merged[section], overrides[section]);
    }
  }
  for (const key of ['version', 'strict', 'encoding', 'allowBom']) {
    if (overrides[key] !== undefined) {
      merged[key] = overrides[key];
    }
  }

  assertPositiveInt(merged.version, 'content schema.version');
  assertBoolean(merged.strict, 'content schema.strict');
  assertBoolean(merged.allowBom, 'content schema.allowBom');
  if (merged.encoding !== 'utf-8') {
    throw schemaError('content schema.encoding must be "utf-8"');
  }

  const { fileName, frontmatter, structure, links, paths } = merged;
  if (typeof fileName.extension !== 'string' || !fileName.extension.startsWith('.') || fileName.extension.length === 1) {
    throw schemaError('content schema.fileName.extension must start with "." and include an extension');
  }
  assertPositiveInt(fileName.maxLength, 'content schema.fileName.maxLength');
  assertStringArray(fileName.forbiddenNames, 'content schema.fileName.forbiddenNames');
  assertBoolean(fileName.allowSpaces, 'content schema.fileName.allowSpaces');
  assertBoolean(fileName.allowUnicode, 'content schema.fileName.allowUnicode');

  assertStringArray(frontmatter.required, 'content schema.frontmatter.required');
  assertStringArray(frontmatter.optional, 'content schema.frontmatter.optional');
  assertStringArray(frontmatter.dateFields, 'content schema.frontmatter.dateFields');
  assertBoolean(frontmatter.allowUnknown, 'content schema.frontmatter.allowUnknown');
  assertPositiveInt(frontmatter.maxFields, 'content schema.frontmatter.maxFields');
  assertPositiveInt(frontmatter.maxTitleLength, 'content schema.frontmatter.maxTitleLength');
  if (!(frontmatter.dateFormat in DATE_FORMATS)) {
    throw schemaError(`content schema.frontmatter.dateFormat must be one of: ${Object.keys(DATE_FORMATS).join(', ')}`);
  }
  const knownFields = new Set([...frontmatter.required, ...frontmatter.optional]);
  for (const field of frontmatter.required) {
    if (!FRONTMATTER_KEY_RE.test(field)) {
      throw schemaError(`Invalid frontmatter field name: ${field}`);
    }
  }

  assertBoolean(structure.requireFrontmatter, 'content schema.structure.requireFrontmatter');
  assertBoolean(structure.requireH1, 'content schema.structure.requireH1');
  assertBoolean(structure.requireSingleH1, 'content schema.structure.requireSingleH1');
  for (const key of ['minHeadingLevel', 'maxHeadingLevel', 'maxHeadingLength', 'maxLineLength']) {
    assertPositiveInt(structure[key], `content schema.structure.${key}`);
  }
  if (structure.minHeadingLevel < 1 || structure.maxHeadingLevel > 6 || structure.minHeadingLevel > structure.maxHeadingLevel) {
    throw schemaError('content schema.structure heading levels must satisfy 1 <= minHeadingLevel <= maxHeadingLevel <= 6');
  }

  assertStringArray(links.allowedProtocols, 'content schema.links.allowedProtocols');
  assertBoolean(links.allowRelative, 'content schema.links.allowRelative');
  assertPositiveInt(links.maxUrlLength, 'content schema.links.maxUrlLength');

  assertStringArray(paths.forbiddenSegments, 'content schema.paths.forbiddenSegments');
  assertStringArray(paths.forbiddenCharacters, 'content schema.paths.forbiddenCharacters');

  if (!knownFields.has('title')) {
    throw schemaError('content schema.frontmatter must declare "title" in required or optional');
  }
  return merged;
}

export { CONTENT_SCHEMA as defaultContentSchema };
