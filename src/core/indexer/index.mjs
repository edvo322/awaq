import { ContentError, ERROR_CODES } from '../errors.mjs';

export const SORT_FIELDS = Object.freeze(['name', 'title', 'bytes', 'date']);
export const GROUP_FIELDS = Object.freeze(['none', 'date']);
export const SORT_ORDERS = Object.freeze(['asc', 'desc']);

const DEFAULT_INDEX_OPTIONS = Object.freeze({
  sortBy: 'name',
  order: 'asc',
  groupBy: 'none',
});

/**
 * Resolve index options, validating supported sort, order and grouping values.
 * @param {object} [options]
 * @returns {{sortBy: string, order: string, groupBy: string}}
 */
export function resolveIndexOptions(options = {}) {
  const settings = { ...DEFAULT_INDEX_OPTIONS, ...options };
  if (!SORT_FIELDS.includes(settings.sortBy)) {
    throw new ContentError(
      ERROR_CODES.INVALID_OPTION,
      `Unsupported index sortBy: ${String(settings.sortBy)} (supported: ${SORT_FIELDS.join(', ')})`,
    );
  }
  if (!SORT_ORDERS.includes(settings.order)) {
    throw new ContentError(
      ERROR_CODES.INVALID_OPTION,
      `Unsupported index order: ${String(settings.order)} (supported: ${SORT_ORDERS.join(', ')})`,
    );
  }
  if (!GROUP_FIELDS.includes(settings.groupBy)) {
    throw new ContentError(
      ERROR_CODES.INVALID_OPTION,
      `Unsupported index groupBy: ${String(settings.groupBy)} (supported: ${GROUP_FIELDS.join(', ')})`,
    );
  }
  return settings;
}
