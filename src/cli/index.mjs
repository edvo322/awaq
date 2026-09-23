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
