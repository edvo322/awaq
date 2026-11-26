#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { inspectArchive, listContentFiles } from '../core/archive.mjs';
import { loadConfig } from '../core/config.mjs';
import { ContentError, ERROR_CODES, EXIT_CODES, formatError, normalizeError } from '../core/errors.mjs';
import { createContentPipeline, getDefaultConfig, resolveConfig } from '../public-api/index.mjs';
import { createLogger, formatWarning } from '../utils/logger/index.mjs';

const USAGE = `awaq-content-baseline

Usage:
  node src/cli/index.mjs [command] [options]

Commands:
  help        Show this help message (default)
  inventory   List archived markdown documents with byte size and SHA-256
  verify      Verify the archived baseline document integrity and metadata
  root        Print the resolved project root
  defaults    Print the effective default configuration as JSON
  index       Generate a sorted Markdown index (or JSON with --json)
  summary     Generate a directory summary of all content documents
  check       Check links and internal references across all documents
  batch       Render all documents as a single combined output

Options:
  --config <path>       Load a custom config file (also --config=<path>)
  --format <format>     Output format: text, json, markdown, index, summary
  --sort-by <field>     Index sort field: name, title, bytes, date
  --order <order>       Index sort order: asc, desc
  --group-by <field>    Index grouping: none, date
  --title <text>        Title for generated index/summary output
  --json                Emit machine-readable JSON for index/summary
  --include-metadata    Include frontmatter, links and stats in JSON output
  -h, --help            Show this help message
`;

const KNOWN_COMMANDS = Object.freeze([
  'inventory', 'verify', 'root', 'defaults', 'index', 'summary', 'check', 'batch',
]);

const VALUE_OPTIONS = Object.freeze({
  '--config': 'configPath',
  '--format': 'format',
  '--sort-by': 'sortBy',
  '--order': 'order',
  '--group-by': 'groupBy',
  '--title': 'title',
});

const FLAG_OPTIONS = Object.freeze({
  '--json': 'json',
  '--include-metadata': 'includeMetadata',
});

function cliError(code, message) {
  return new ContentError(code, message);
}

/**
 * Parse CLI arguments into a command and options.
 * @param {string[]} argv
 * @returns {{command: string, configPath?: string, format?: string, sortBy?: string, order?: string, groupBy?: string, title?: string, json?: boolean, includeMetadata?: boolean}}
 */
export function parseArgs(argv) {
  if (!Array.isArray(argv)) {
    throw cliError(ERROR_CODES.INVALID_OPTION, 'argv must be an array');
  }
  let command = getDefaultConfig().cli.defaultCommand;
  const options = {};

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      command = 'help';
    } else if (token.startsWith('-')) {
      const [flag, inlineValue] = token.split(/=(.*)/s);
      if (VALUE_OPTIONS[flag]) {
        const value = inlineValue ?? argv[i + 1];
        if (value === undefined || value === '' || value.startsWith('--')) {
          throw cliError(
            ERROR_CODES.INVALID_OPTION,
            flag === '--config' ? '--config requires a file path' : `${flag} requires a value`,
          );
        }
        options[VALUE_OPTIONS[flag]] = value;
        if (inlineValue === undefined) i += 1;
      } else if (FLAG_OPTIONS[flag] && inlineValue === undefined) {
        options[FLAG_OPTIONS[flag]] = true;
      } else {
        throw cliError(ERROR_CODES.INVALID_OPTION, `Unknown option: ${token}`);
      }
    } else if (command === 'help') {
      command = token;
    } else {
      throw cliError(ERROR_CODES.INVALID_OPTION, `Unexpected argument: ${token}`);
    }
  }

  return { command, ...options };
}

function formatLinkReport(report) {
  const lines = [
    `Checked ${report.documentCount} document(s), ${report.linkCount} link(s):`,
    `  external: ${report.external.length}`,
    `  internal: ${report.internal.length}`,
    `  issues: ${report.issues.length}`,
  ];
  for (const issue of report.issues) {
    lines.push(`[${issue.code}] ${issue.file}:${issue.line}:${issue.column}: ${issue.message}`);
  }
  return lines.join('\n');
}

/**
 * Run the CLI and return a process exit code.
 * @param {string[]} argv
 * @param {{stdout?: (text: string) => void, stderr?: (text: string) => void}} [io]
 * @returns {Promise<number>}
 */
export async function run(argv, io = {}) {
  const logger = createLogger(io);
  const stderr = io.stderr ?? ((text) => process.stderr.write(`${text}\n`));

  try {
    const args = parseArgs(argv);
    const { command } = args;
    if (command === 'help') {
      logger.info(USAGE.trimEnd());
      return EXIT_CODES.SUCCESS;
    }
    if (!KNOWN_COMMANDS.includes(command)) {
      logger.error(cliError(ERROR_CODES.INVALID_OPTION, `Unknown command: ${command}`));
      logger.info(USAGE.trimEnd());
      return EXIT_CODES.FAILURE;
    }

    const config = await loadConfig(args.configPath);
    if (command === 'root') {
      logger.info(config.projectRoot);
      return EXIT_CODES.SUCCESS;
    }
    if (command === 'defaults') {
      const effective = resolveConfig(config);
      logger.info(JSON.stringify({
        projectName: effective.projectName,
        version: effective.version,
        contentDir: effective.contentDir,
        archiveFileName: effective.archiveFileName,
        markdownExtension: effective.markdownExtension,
        maxContentBytes: effective.maxContentBytes,
        pipeline: effective.pipeline,
        cli: effective.cli,
      }, null, 2));
      return EXIT_CODES.SUCCESS;
    }
    if (command === 'inventory') {
      const files = await listContentFiles(config);
      for (const file of files) {
        logger.info(`${file.name}\t${file.bytes} bytes\tsha256:${file.sha256}`);
      }
      if (files.length === 0) {
        stderr(formatWarning(
          `No markdown documents found in content directory: ${config.contentDir}`,
        ));
      }
      return files.length === 0 ? EXIT_CODES.FAILURE : EXIT_CODES.SUCCESS;
    }
    if (command === 'verify') {
      const archive = await inspectArchive(config);
      logger.info(`OK ${archive.name} (${archive.bytes} bytes, sha256:${archive.sha256})`);
      return EXIT_CODES.SUCCESS;
    }

    const pipeline = await createContentPipeline(config);

    if (command === 'check') {
      const report = await pipeline.checkLinks();
      logger.info(formatLinkReport(report));
      return report.ok ? EXIT_CODES.SUCCESS : EXIT_CODES.FAILURE;
    }

    const batchOpts = {
      format: args.format,
      includeMetadata: args.includeMetadata,
      title: args.title,
      sortBy: args.sortBy,
      order: args.order,
      groupBy: args.groupBy,
      json: args.json,
    };
    if (command === 'index') {
      batchOpts.format = args.json ? 'index' : (args.format ?? 'index');
      batchOpts.renderAll = true;
    } else if (command === 'summary') {
      batchOpts.format = args.json ? 'summary' : (args.format ?? 'summary');
      batchOpts.renderAll = true;
    } else if (command === 'batch') {
      batchOpts.format = args.format ?? config.pipeline.defaultFormat;
      batchOpts.renderAll = true;
    }

    const bundle = await pipeline.processBatch(undefined, batchOpts);
    logger.info(bundle.output);
    if (bundle.linkReport.issues.length > 0) {
      stderr(formatWarning(`${bundle.linkReport.issues.length} link issue(s) detected; run "check" for details`));
    }
    return EXIT_CODES.SUCCESS;
  } catch (error) {
    return logger.error(normalizeError(error));
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exitCode = await run(process.argv.slice(2));
}

export { formatError };
