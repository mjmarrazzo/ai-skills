#!/usr/bin/env node
// PostToolUse hook: when a tool writes a dossier.json, validate it and hand any problems back to the agent.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

let file;
try {
  file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path;
} catch {
  process.exit(0);
}
if (!file || basename(file) !== 'dossier.json' || !existsSync(file)) process.exit(0);

// The workspace's own copy knows the schema version this dossier was written against.
const local = join(dirname(file), '.dossier', 'dossier.mjs');
const tool = existsSync(local) ? local : join(dirname(fileURLToPath(import.meta.url)), 'dossier.mjs');

const run = spawnSync(process.execPath, [tool, 'validate', file], { encoding: 'utf8' });
if (run.status === 0) process.exit(0);
process.stderr.write(`dossier.json is invalid after this edit. Fix these before continuing:\n${run.stderr}`);
process.exit(2);
