import assert from 'node:assert/strict';

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import {
  inspectInfrastructurePlan,
} from '../src/setup/inspection.ts';

import type {
  InfrastructurePlan,
  PlannedFile,
} from '../src/setup/types.ts';

/**
 * Create an isolated temporary repository for each test.
 */
function createRepository(context: TestContext): string {
  const root = realpathSync(
    mkdtempSync(join(tmpdir(), 'autoqa-inspection-')),
  );

  context.after(() => {
    rmSync(root, {
      recursive: true,
      force: true,
    });
  });

  return root;
}

/**
 * Construct a proposed infrastructure file.
 */
function proposedFile(
  path: string,
  content = 'generated content\n',
): PlannedFile {
  return {
    path,
    content,
    description: 'Generated infrastructure file',
  };
}

/**
 * Construct an infrastructure plan for filesystem inspection.
 */
function createPlan(
  root: string,
  files: readonly PlannedFile[],
  complete = true,
): InfrastructurePlan {
  return {
    root,
    complete,
    warnings: [],
    proposals: [
      {
        directory: '.',
        languages: ['TypeScript'],
        generatorId: 'vitest',
        framework: 'Vitest',
        selectedLanguage: 'TypeScript',
        status: 'proposed',
        files,
        dependencies: [],
        nextSteps: [],
        warnings: [],
      },
    ],
  };
}

test('inspection identifies missing destination files', (context) => {
  const root = createRepository(context);

  const plan = createPlan(root, [
    proposedFile('vitest.config.autoqa.mjs'),
  ]);

  const inspection = inspectInfrastructurePlan(plan);

  assert.equal(inspection.complete, true);
  assert.equal(inspection.canApply, true);
  assert.equal(inspection.files[0].status, 'create');
  assert.deepEqual(readdirSync(root), []);
});

test('inspection does not create missing directories', (context) => {
  const root = createRepository(context);

  const plan = createPlan(root, [
    proposedFile('tests/autoqa/smoke.test.ts'),
  ]);

  const inspection = inspectInfrastructurePlan(plan);

  assert.equal(inspection.files[0].status, 'create');
  assert.equal(inspection.canApply, true);
  assert.equal(existsSync(join(root, 'tests')), false);
});

test('inspection recognizes identical existing files', (context) => {
  const root = createRepository(context);
  const file = proposedFile('config.mjs');

  writeFileSync(join(root, file.path), file.content);

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [file]),
  );

  assert.equal(inspection.files[0].status, 'unchanged');
  assert.equal(inspection.canApply, true);

  assert.equal(
    readFileSync(join(root, file.path), 'utf8'),
    file.content,
  );
});

test('inspection detects different existing contents', (context) => {
  const root = createRepository(context);
  const file = proposedFile('config.mjs', 'abc');

  writeFileSync(join(root, file.path), 'xyz');

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [file]),
  );

  assert.equal(inspection.files[0].status, 'conflict');
  assert.equal(inspection.complete, true);
  assert.equal(inspection.canApply, false);

  assert.equal(
    readFileSync(join(root, file.path), 'utf8'),
    'xyz',
  );
});

test('inspection detects existing files of different sizes', (context) => {
  const root = createRepository(context);
  const file = proposedFile('config.mjs', 'short');

  writeFileSync(join(root, file.path), 'existing configuration');

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [file]),
  );

  assert.equal(inspection.files[0].status, 'conflict');
  assert.equal(inspection.canApply, false);
});

test('inspection recognizes identical empty files', (context) => {
  const root = createRepository(context);
  const file = proposedFile('empty.txt', '');

  writeFileSync(join(root, file.path), '');

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [file]),
  );

  assert.equal(inspection.files[0].status, 'unchanged');
  assert.equal(inspection.canApply, true);
});

test('inspection rejects directories at file destinations', (context) => {
  const root = createRepository(context);

  mkdirSync(join(root, 'config.mjs'));

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile('config.mjs')]),
  );

  assert.equal(inspection.files[0].status, 'conflict');
  assert.equal(inspection.canApply, false);
});

test('inspection rejects files used as parent directories', (context) => {
  const root = createRepository(context);

  writeFileSync(join(root, 'tests'), 'existing file');

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [
      proposedFile('tests/autoqa/smoke.test.ts'),
    ]),
  );

  assert.equal(inspection.files[0].status, 'conflict');
  assert.equal(inspection.canApply, false);
});

test('inspection rejects linked parent directories', (context) => {
  const root = createRepository(context);

  const outside = createRepository(context);

  symlinkSync(
    outside,
    join(root, 'tests'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [
      proposedFile('tests/autoqa/smoke.test.ts'),
    ]),
  );

  assert.equal(inspection.files[0].status, 'unsafe');
  assert.equal(inspection.complete, false);
  assert.equal(inspection.canApply, false);
  assert.deepEqual(readdirSync(outside), []);
});

test('inspection rejects existing file symbolic links', (context) => {
  const root = createRepository(context);

  const outside = createRepository(context);
  const destination = join(outside, 'existing.txt');

  writeFileSync(destination, 'preserve this file');

  try {
    symlinkSync(destination, join(root, 'config.mjs'), 'file');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (
      process.platform === 'win32' &&
      (code === 'EPERM' || code === 'EACCES')
    ) {
      context.skip('File symbolic link permissions unavailable.');
      return;
    }

    throw error;
  }

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile('config.mjs')]),
  );

  assert.equal(inspection.files[0].status, 'unsafe');
  assert.equal(inspection.canApply, false);

  assert.equal(
    readFileSync(destination, 'utf8'),
    'preserve this file',
  );
});

test('inspection rejects dangling symbolic links', (context) => {
  const root = createRepository(context);

  try {
    symlinkSync(
      join(root, 'nonexistent.txt'),
      join(root, 'config.mjs'),
      'file',
    );
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;

    if (
      process.platform === 'win32' &&
      (code === 'EPERM' || code === 'EACCES')
    ) {
      context.skip('File symbolic link permissions unavailable.');
      return;
    }

    throw error;
  }

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile('config.mjs')]),
  );

  assert.equal(inspection.files[0].status, 'unsafe');
  assert.equal(inspection.canApply, false);
});

test('inspection detects case-insensitive collisions', (context) => {
  const root = createRepository(context);

  writeFileSync(join(root, 'Config.mjs'), 'existing file');

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile('config.mjs')]),
  );

  assert.equal(inspection.files[0].status, 'conflict');
  assert.equal(inspection.canApply, false);
});

test('inspection detects Unicode filename collisions', (context) => {
  const root = createRepository(context);

  const composed = 'caf\u00e9.txt';
  const decomposed = 'cafe\u0301.txt';

  writeFileSync(join(root, composed), 'existing file');

  // Some filesystems normalize filenames during creation.
  const existing = readdirSync(root)[0];

  const proposed =
    existing === composed ? decomposed : composed;

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile(proposed)]),
  );

  assert.equal(inspection.files[0].status, 'conflict');
  assert.equal(inspection.canApply, false);
});

test('inspection rejects unsafe relative paths', (context) => {
  const root = createRepository(context);

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile('../outside.txt')]),
  );

  assert.equal(inspection.files[0].status, 'unsafe');
  assert.equal(inspection.canApply, false);
});

test('inspection rejects nonexistent repository roots', (context) => {
  const root = createRepository(context);

  const inspection = inspectInfrastructurePlan(
    createPlan(join(root, 'missing'), [
      proposedFile('config.mjs'),
    ]),
  );

  assert.equal(inspection.complete, false);
  assert.equal(inspection.canApply, false);
  assert.equal(inspection.files[0].status, 'unsafe');
});

test('inspection blocks incomplete repository analysis', (context) => {
  const root = createRepository(context);

  const inspection = inspectInfrastructurePlan(
    createPlan(
      root,
      [proposedFile('config.mjs')],
      false,
    ),
  );

  assert.equal(inspection.complete, false);
  assert.equal(inspection.canApply, false);
  assert.equal(inspection.files[0].status, 'unsafe');
  assert.deepEqual(readdirSync(root), []);
});

test('inspection blocks the entire plan on a conflict', (context) => {
  const root = createRepository(context);

  writeFileSync(join(root, 'existing.txt'), 'preserve this');

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [
      proposedFile('new.txt'),
      proposedFile('existing.txt'),
    ]),
  );

  assert.equal(inspection.files[0].status, 'create');
  assert.equal(inspection.files[1].status, 'conflict');
  assert.equal(inspection.canApply, false);

  assert.equal(existsSync(join(root, 'new.txt')), false);

  assert.equal(
    readFileSync(join(root, 'existing.txt'), 'utf8'),
    'preserve this',
  );
});

test('inspection bounds existing file comparisons', (context) => {
  const root = createRepository(context);
  const content = 'a'.repeat(1024 * 1024 + 1);

  writeFileSync(join(root, 'large.txt'), content);

  const inspection = inspectInfrastructurePlan(
    createPlan(root, [proposedFile('large.txt', content)]),
  );

  assert.equal(inspection.files[0].status, 'unsafe');
  assert.equal(inspection.canApply, false);
});

test('inspection handles an empty infrastructure plan', (context) => {
  const root = createRepository(context);

  const inspection = inspectInfrastructurePlan(
    createPlan(root, []),
  );

  assert.equal(inspection.complete, true);
  assert.equal(inspection.canApply, true);
  assert.deepEqual(inspection.files, []);
  assert.deepEqual(readdirSync(root), []);
});