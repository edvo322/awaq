/**
 * Minimal zero-dependency logger providing consistent diagnostics for CLI and callers.
 */
import {
  EXIT_CODES,
  exitCodeForError,
  formatError,
  normalizeError,
} from '../../core/errors.mjs';

export { EXIT_CODES, exitCodeForError, formatError, normalizeError };

const DEFAULT_WRITE = (stream) => (text) => stream.write(`${text}\n`);

/**
 * Create a logger bound to injectable output streams.
 * @param {{stdout?: (text: string) => void, stderr?: (text: string) => void}} [io]
 * @returns {{info: (text: string) => void, warn: (text: string) => void, error: (error: unknown) => number}}
 */
export function createLogger(io = {}) {
  const stdout = io.stdout ?? DEFAULT_WRITE(process.stdout);
  const stderr = io.stderr ?? DEFAULT_WRITE(process.stderr);

  return {
    info(text) {
      stdout(String(text));
    },
    warn(text) {
      stderr(`Warning: ${String(text)}`);
    },
    /**
     * Print a normalized, code-prefixed diagnostic and return the matching exit code.
     * @param {unknown} error
     * @returns {number}
     */
    error(error) {
      const normalized = normalizeError(error);
      stderr(`Error: ${formatError(normalized)}`);
      return exitCodeForError(normalized);
    },
  };
}

/**
 * Format a human-readable warning line.
 * @param {string} message
 * @returns {string}
 */
export function formatWarning(message) {
  return `Warning: ${String(message)}`;
}
