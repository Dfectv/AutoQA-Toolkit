import assert from 'node:assert/strict';

import { spawnSync } from 'node:child_process';

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

import type {
  SetupCommandReport,
} from '../src/setup/command.ts';

const cliPath = fileURLToPath(
  new URL('../src/cli.ts', import.meta.url),
);

/**
 * Run the actual CLI in an isolated child process.
 */
function cli(...args: string[]) {
  return spawnSync(process.execPath, [
    '--experimental-strip-types',
    '--disable-warning=ExperimentalWarning',
    cliPath,
    ...args,
  ], {
    encoding: 'utf8',
    timeout: 10_000,
    windowsHide: true,
  });
}

/**
 * Create an isolated repository containing fixture files.
 */
function repository(
  context: TestContext,
  files: Record<string, string> = {},
): string {
  const root = realpathSync(
    mkdtempSync(join(tmpdir(), 'autoqa-setup-cli-')),
  );

  context.after(() => {
    rmSync(root, { recursive: true, force: true });
  });

  for (const [path, content] of Object.entries(files)) {
    const destination = join(root, path);

    mkdirSync(join(destination, '..'), {
      recursive: true,
    });

    writeFileSync(destination, content);
  }

  return root;
}

/**
 * Parse a successful machine-readable setup report.
 */
function jsonReport(
  result: ReturnType<typeof cli>,
): SetupCommandReport {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');

  return JSON.parse(result.stdout) as SetupCommandReport;
}

test('setup CLI previews Python infrastructure by default', (t) => {
  const root = repository(t, {
    'main.py': 'print("example")',
  });

  const result = cli('setup', root);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /AutoQA Test Infrastructure Setup/);
  assert.match(result.stdout, /Mode: preview/);
  assert.match(result.stdout, /pytest\.autoqa\.ini/);
  assert.match(result.stdout, /No files were changed/);

  assert.deepEqual(readdirSync(root), ['main.py']);
});

test('setup CLI emits machine-readable preview reports', (t) => {
  const root = repository(t, {
    'main.py': '',
  });

  const report = jsonReport(cli('setup', root, '--json'));

  assert.equal(report.mode, 'preview');
  assert.equal(report.success, true);
  assert.equal(report.execution, undefined);
  assert.equal(report.inspection.canApply, true);
  assert.equal(report.inspection.files.length, 2);

  assert.deepEqual(readdirSync(root), ['main.py']);
});

test('setup CLI creates Python infrastructure on request', (t) => {
  const root = repository(t, {
    'main.py': '',
  });

  const report = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.equal(report.mode, 'apply');
  assert.equal(report.execution?.status, 'applied');
  assert.equal(report.execution?.created.length, 2);

  assert.ok(existsSync(join(root, 'pytest.autoqa.ini')));

  assert.ok(
    existsSync(join(root, 'tests/autoqa/test_smoke.py')),
  );
});

test('setup CLI creates JavaScript infrastructure', (t) => {
  const root = repository(t, {
    'package.json': '{}',
    'index.js': '',
  });

  const report = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.equal(report.execution?.status, 'applied');

  assert.ok(
    existsSync(join(root, 'vitest.config.autoqa.mjs')),
  );

  assert.ok(
    existsSync(join(root, 'tests/autoqa/smoke.test.mjs')),
  );

  assert.equal(
    readFileSync(join(root, 'package.json'), 'utf8'),
    '{}',
  );
});

test('setup CLI creates TypeScript infrastructure', (t) => {
  const root = repository(t, {
    'package.json': '{}',
    'index.ts': '',
  });

  const report = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.equal(report.execution?.status, 'applied');

  assert.ok(
    existsSync(join(root, 'tests/autoqa/smoke.test.ts')),
  );

  assert.equal(
    existsSync(join(root, 'tests/autoqa/smoke.test.mjs')),
    false,
  );
});

test('setup CLI supports case-insensitive filtering', (t) => {
  const root = repository(t, {
    'api/main.py': '',
    'api/pyproject.toml': '',
    'web/package.json': '{}',
    'web/index.ts': '',
  });

  const report = jsonReport(
    cli(
      'setup',
      root,
      '--language',
      'pYtHoN',
      '--apply',
      '--json',
    ),
  );

  assert.equal(report.execution?.status, 'applied');

  assert.ok(
    existsSync(join(root, 'api/pytest.autoqa.ini')),
  );

  assert.equal(
    existsSync(join(root, 'web/vitest.config.autoqa.mjs')),
    false,
  );
});

test('setup CLI preserves existing testing frameworks', (t) => {
  const root = repository(t, {
    'main.py': '',
    'pytest.ini': '[pytest]\n',
  });

  const report = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.equal(report.execution?.created.length, 0);

  assert.equal(
    readFileSync(join(root, 'pytest.ini'), 'utf8'),
    '[pytest]\n',
  );

  assert.equal(
    existsSync(join(root, 'pytest.autoqa.ini')),
    false,
  );
});

test('setup CLI remains idempotent across repeated runs', (t) => {
  const root = repository(t, {
    'main.py': '',
  });

  const first = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  const second = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.equal(first.execution?.created.length, 2);
  assert.equal(second.execution?.created.length, 0);

  assert.equal(second.execution?.status, 'unchanged');
});

test('setup CLI protects conflicting existing files', (t) => {
  const root = repository(t, {
    'main.py': '',
    'tests/autoqa/test_smoke.py': '# preserve this file\n',
  });

  const result = cli('setup', root, '--apply', '--json');

  assert.equal(result.status, 1);

  const report = JSON.parse(result.stdout) as SetupCommandReport;

  assert.equal(report.success, false);
  assert.equal(report.execution?.status, 'blocked');

  assert.equal(
    readFileSync(join(root, 'tests/autoqa/test_smoke.py'), 'utf8'),
    '# preserve this file\n',
  );

  assert.equal(
    existsSync(join(root, 'pytest.autoqa.ini')),
    false,
  );
});

test('setup CLI does not install dependencies', (t) => {
  const manifest = JSON.stringify({
    name: 'example-project',
    private: true,
  });

  const root = repository(t, {
    'package.json': manifest,
    'index.ts': '',
  });

  const result = cli('setup', root, '--apply');

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /No dependencies were automatically/);

  assert.equal(
    readFileSync(join(root, 'package.json'), 'utf8'),
    manifest,
  );

  assert.equal(existsSync(join(root, 'node_modules')), false);
  assert.equal(existsSync(join(root, 'package-lock.json')), false);
});

test('setup CLI reports unsupported programming languages', (t) => {
  const root = repository(t, {
    'main.go': 'package main\n',
  });

  const report = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.ok(
    report.plan.proposals.some(
      (proposal) => proposal.status === 'unsupported',
    ),
  );

  assert.equal(report.execution?.created.length, 0);
  assert.deepEqual(readdirSync(root), ['main.go']);
});

test('setup CLI rejects unknown language filters', (t) => {
  const root = repository(t, {
    'main.py': '',
  });

  const result = cli('setup', root, '--language', 'unknown');

  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.deepEqual(readdirSync(root), ['main.py']);
});

test('setup CLI rejects multiple project paths', (t) => {
  const root = repository(t);

  const result = cli('setup', root, root, '--apply');

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Too many arguments/);
  assert.deepEqual(readdirSync(root), []);
});

test('setup CLI rejects diagnostic version probing', (t) => {
  const root = repository(t);

  const result = cli('setup', root, '--versions');

  assert.equal(result.status, 1);
  assert.match(result.stderr, /only supported by doctor/);
});

test('CLI rejects apply outside infrastructure setup', (t) => {
  const root = repository(t);

  for (const command of ['analyze', 'plan', 'doctor', 'languages']) {
    const result = cli(command, root, '--apply');

    assert.equal(result.status, 1);
    assert.match(result.stderr, /only supported by setup/);
  }

  assert.deepEqual(readdirSync(root), []);
});

test('setup CLI handles an empty repository', (t) => {
  const root = repository(t);

  const report = jsonReport(
    cli('setup', root, '--apply', '--json'),
  );

  assert.equal(report.execution?.status, 'unchanged');
  assert.deepEqual(readdirSync(root), []);
});

test('CLI help documents infrastructure setup', () => {
  const result = cli('--help');

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /setup \[path\]/);
  assert.match(result.stdout, /--apply/);
  assert.match(result.stdout, /previews proposed changes/);
});