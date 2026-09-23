#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { inspectArchive, listContentFiles } from '../core/archive.mjs';
import { loadConfig } from '../core/config.mjs';

const USAGE = `awaq-content-baseline

Usage:
  node src/cli/index.mjs [command] [--config <path>]

Commands:
  help        Show this help message (default)
  inventory   List archived markdown documents with byte size and SHA-256
  verify      Verify the archived baseline document integrity and metadata
  root        Print the resolved project root
`;

/**
 * Parse CLI arguments into a command and options.
 * @param {string[]} argv
 * @returns {{command: string, configPath?: string}}
 */
export function parseArgs(argv) {
  let command = 'help';
  let configPath;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--config') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('--config requires a file path');
      }
      configPath = value;
      i += 1;
    } else if (token.startsWith('--config=')) {
      const value = token.slice('--config='.length);
      if (value === '') {
        throw new Error('--config requires a file path');
      }
      configPath = value;
    } else if (token === '--help' || token === '-h') {
      command = 'help';
    } else if (token.startsWith('-')) {
      throw new Error(`Unknown option: ${token}`);
    } else if (command === 'help') {
      command = token;
    } else {
      throw new Error(`Unexpected argument: ${token}`);
    }
  }

  return configPath === undefined ? { command } : { command, configPath };
}

/**
 * Run the CLI and return a process exit code.
 * @param {string[]} argv
 * @param {{stdout?: (text: string) => void, stderr?: (text: string) => void}} [io]
 * @returns {Promise<number>}
 */
