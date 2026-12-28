import { test } from 'node:test';
import assert from 'node:assert/strict';

import { spawnSync } from 'node:child_process';

import {
  mkdtemp,
  writeFile,
  rm,
} from 'node:fs/promises';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  DoctorReport,
} from '../src/diagnostics/doctor.ts';

const cliPath = fileURLToPath(
  new URL('../src/cli.ts', import.meta.url),
);

/**
 * Launch the CLI with a controlled executable search environment.
 */
function cli(args: string[], path = '') {
  // Remove existing PATH variables, including Windows case variants.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      !['path', 'pathext'].includes(key.toLowerCase()),
    ),
  );

  env.PATH = path;
  env.PATHEXT = '.EXE;.CMD;.BAT;.COM';

  // Use the absolute Node executable because PATH may be empty.
  return spawnSync(process.execPath, [
    '--experimental-strip-types',
    '--disable-warning=ExperimentalWarning',
    cliPath,
    ...args,
  ], {
    env,
    encoding: 'utf8',
    timeout: 10_000,
    windowsHide: true,
  });
}

/**
 * Verify successful execution before parsing a JSON diagnostics report.
 */
function jsonReport(result: ReturnType<typeof cli>): DoctorReport {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');

  return JSON.parse(result.stdout) as DoctorReport;
}

// Verify complete JSON output without depending on installed toolchains.
test('doctor CLI emits JSON for all 14 language profiles', () => {
  const report = jsonReport(cli(['doctor', '--json']));

  assert.equal(report.languages.length, 14);
  assert.equal(report.versionsRequested, false);
  assert.equal(report.system.platform, process.platform);
  assert.equal(report.system.architecture, process.arch);
  assert.ok(report.tools.length > 0);
  assert.ok(report.tools.every(tool => tool.status === 'missing'));
});

// Verify that language filtering is connected to the actual CLI.
test('doctor CLI supports case-insensitive language filtering', () => {
  const report = jsonReport(cli([
    'doctor',
    '--language',
    'PYTHON',
    '--json',
  ]));

  assert.deepEqual(
    report.languages.map(language => language.language),
    ['Python'],
  );

  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['python', 'pip', 'uv', 'pytest'],
  );
});

// An incomplete baseline is a diagnostic finding rather than a CLI
// execution failure.
test('doctor CLI reports missing tools in human-readable output', () => {
  const result = cli(['doctor', '--language', 'Rust']);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /AutoQA Environment Diagnostics/);
  assert.match(result.stdout, /\[Rust\] baseline-incomplete/);
  assert.match(result.stdout, /Recommendation:/);
  assert.match(result.stdout, /Rust compiler: missing/);
  assert.match(result.stdout, /Baselines incomplete: 1/);
  assert.match(result.stdout, /Version checks: disabled/);

  assert.match(
    result.stdout,
    /No development tool commands were executed/,
  );
});

// Create a discovery fixture without installing or executing Go.
test('doctor CLI reports a detected baseline without execution', async t => {
  const root = await mkdtemp(join(tmpdir(), 'autoqa-doctor-cli-'));

  t.after(() => rm(root, {
    recursive: true,
    force: true,
  }));

  const name = process.platform === 'win32' ? 'go.exe' : 'go';

  await writeFile(join(root, name), '', { mode: 0o755 });

  const result = cli(['doctor', '--language', 'Go'], root);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[Go\] baseline-detected/);
  assert.match(result.stdout, /Go: found/);
  assert.match(result.stdout, /Baselines detected: 1/);
  assert.match(result.stdout, /Version checks: disabled/);
});

// Version checking must be explicitly requested through the CLI.
test('doctor CLI accepts the opt-in versions flag', () => {
  const report = jsonReport(cli([
    'doctor',
    '--language',
    'Go',
    '--versions',
    '--json',
  ]));

  assert.equal(report.versionsRequested, true);
  assert.equal(report.tools[0].status, 'missing');
});

// Invalid language filters must produce a nonzero exit code.
test('doctor CLI rejects an unknown language', () => {
  const result = cli(['doctor', '--language', 'unknown']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown language/);
  assert.equal(result.stdout, '');
});

// Doctor inspects the environment rather than a repository path.
test('doctor CLI rejects unexpected positional arguments', () => {
  const result = cli(['doctor', 'unexpected']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not accept positional arguments/);
});

// Language filtering is supported by diagnostics and infrastructure
// setup but must not silently change repository analysis behavior.
test('CLI rejects language filtering outside doctor and setup', () => {
  const result = cli(['analyze', '--language', 'Python']);

  assert.equal(result.status, 1);

  assert.match(
    result.stderr,
    /only supported by doctor and setup/,
  );
});

// Development tool version probing remains exclusive to diagnostics.
test('CLI rejects version probing outside doctor', () => {
  const result = cli(['languages', '--versions']);

  assert.equal(result.status, 1);
  assert.match(result.stderr, /only supported by doctor/);
});

// Help output must document environment diagnostics and its options.
test('CLI help documents environment diagnostics', () => {
  const result = cli(['--help']);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /doctor/);
  assert.match(result.stdout, /--language/);
  assert.match(result.stdout, /--versions/);
});