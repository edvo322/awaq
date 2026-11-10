import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ContentError, ERROR_CODES, normalizeError } from '../errors.mjs';
import { validateEncoding, validateFileName, validateSourcePath } from '../validator/index.mjs';

const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

/**
 * Compute a lowercase hex SHA-256 digest of a buffer or string.
 * @param {string | Uint8Array} bufferOrString
 * @returns {string}
 */
export function sha256(bufferOrString) {
  return createHash('sha256').update(bufferOrString).digest('hex');
}

/**
 * Resolve a source reference (file name, relative path, absolute path or descriptor)
 * to an absolute path inside the configured content directory.
 * @param {string | {name?: string, path?: string}} source
 * @param {object} [config]
 * @returns {{name: string, path: string}}
 */
export function resolveSourcePath(source, config = {}) {
  const raw = typeof source === 'string' ? source : source?.path ?? source?.name;
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'source must be a non-empty string or { name | path }');
  }
  const schema = config.contentSchema;
  if (schema) {
    validateSourcePath(raw, schema);
  }

  const baseDir = config.contentDir ? path.resolve(config.contentDir) : process.cwd();
  const absolute = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(baseDir, raw);
  if (
    config.contentDir &&
    raw !== config.archiveFileName &&
    absolute !== baseDir &&
    !absolute.startsWith(`${baseDir}${path.sep}`)
  ) {
    throw new ContentError(
      ERROR_CODES.INVALID_PATH,
      `Source path escapes content directory: ${raw}`,
      { file: raw },
    );
  }
  const name = path.basename(absolute);
  if (schema) {
    validateFileName(name, schema);
  }
  return { name, path: absolute };
}

/**
 * Read a single Markdown source with UTF-8, size and emptiness validation.
 * @param {string | {name?: string, path?: string}} source
 * @param {object} [config]
 * @param {{label?: string, allowEmpty?: boolean}} [options]
 * @returns {Promise<{name: string, path: string, bytes: number, sha256: string, text: string, encoding: string}>}
 */
export async function loadSource(source, config = {}, options = {}) {
  const label = options.label ?? 'Document';
  const { name, path: filePath } = resolveSourcePath(source, config);

  let info;
  try {
    info = await stat(filePath);
  } catch (error) {
    const normalized = normalizeError(error, { file: filePath });
    throw new ContentError(
      normalized.code,
      `${label} not found at ${filePath}: ${error.message}`,
      { file: filePath, cause: error },
    );
  }
  if (!info.isFile()) {
    throw new ContentError(ERROR_CODES.SOURCE_NOT_FILE, `${label} path is not a regular file: ${filePath}`, {
      file: filePath,
    });
  }
  if (info.size === 0 && !options.allowEmpty) {
    throw new ContentError(ERROR_CODES.SOURCE_EMPTY, `${label} is empty: ${filePath}`, { file: filePath });
  }
  const maxBytes = config.maxContentBytes;
  if (Number.isSafeInteger(maxBytes) && maxBytes > 0 && info.size > maxBytes) {
    throw new ContentError(
      ERROR_CODES.SOURCE_TOO_LARGE,
      `${label} exceeds maxContentBytes (${maxBytes}): ${info.size}`,
      { file: filePath, details: [info.size, maxBytes] },
    );
  }

  let buffer;
  try {
    buffer = await readFile(filePath);
  } catch (error) {
    const normalized = normalizeError(error, { file: filePath });
    throw new ContentError(
      normalized.code,
      `Unable to read ${label.toLowerCase()} at ${filePath}: ${error.message}`,
      { file: filePath, cause: error },
    );
  }
  if (buffer.length === 0 && !options.allowEmpty) {
    throw new ContentError(ERROR_CODES.SOURCE_EMPTY, `${label} is empty: ${filePath}`, { file: filePath });
  }

  let text;
  if (config.contentSchema) {
    try {
      text = validateEncoding(buffer, {
        file: filePath,
        encoding: config.contentSchema.encoding,
        allowBom: config.contentSchema.allowBom,
      });
    } catch (error) {
      if (error instanceof ContentError && error.code === ERROR_CODES.INVALID_ENCODING) {
        throw new ContentError(
          ERROR_CODES.INVALID_ENCODING,
          `${label} encoding check failed: ${error.message}`,
          { file: filePath, line: error.line, cause: error },
        );
      }
      throw error;
    }
  } else {
    try {
      text = utf8Decoder.decode(buffer);
    } catch (error) {
      throw new ContentError(ERROR_CODES.INVALID_DOCUMENT, `${label} is not valid UTF-8: ${filePath}`, {
        file: filePath,
        cause: error,
      });
    }
  }

  return {
    name,
    path: filePath,
    bytes: buffer.length,
    sha256: sha256(buffer),
    text,
    encoding: 'utf-8',
  };
}

/**
 * List Markdown source descriptors in the configured content directory.
 * @param {object} config
 * @returns {Promise<Array<{name: string, path: string}>>}
 */
export async function listSources(config) {
  const { contentDir, markdownExtension } = config ?? {};
  if (typeof contentDir !== 'string' || contentDir.trim() === '') {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'config.contentDir must be a non-empty string');
  }
  if (typeof markdownExtension !== 'string' || markdownExtension === '') {
    throw new ContentError(ERROR_CODES.INVALID_OPTION, 'config.markdownExtension must be a non-empty string');
  }

  let entries;
  try {
    entries = await readdir(contentDir, { withFileTypes: true });
  } catch (error) {
    throw new ContentError(
      ERROR_CODES.SOURCE_NOT_FOUND,
      `Unable to read content directory ${contentDir}: ${error.message}`,
      { cause: error },
    );
  }

  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(markdownExtension))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
    .map((entry) => {
      if (config.contentSchema) {
        validateFileName(entry.name, config.contentSchema);
      }
      return { name: entry.name, path: path.join(contentDir, entry.name) };
    });
}

/**
 * Load every Markdown source in the configured content directory.
 * @param {object} config
 * @returns {Promise<Array<object>>}
 */
export async function loadSources(config) {
  const refs = await listSources(config);
  const results = [];
  for (const ref of refs) {
    results.push(await loadSource(ref, config));
  }
  return results;
}
