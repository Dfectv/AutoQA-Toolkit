import assert from 'node:assert/strict';

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import { applyInfrastructurePlan } from '../src/setup/executor.ts';
import { inspectInfrastructurePlan } from '../src/setup/inspection.ts';
import type { InfrastructurePlan } from '../src/setup/types.ts';

function repository(context: TestContext): string {
  const root = realpathSync(
    mkdtempSync(join(tmpdir(), 'autoqa-executor-')),
  );

  context.after(() => {
    rmSync(root, { recursive: true, force: true });
  });

  return root;
}

function planFor(
  root: string,
  paths: string[],
  directory = '.',
): InfrastructurePlan {
  return {
    root,
    complete: true,
    warnings: [],
    proposals: [
      {
        directory,
        languages: ['Python'],
        generatorId: 'pytest',
        framework: 'pytest',
        selectedLanguage: 'Python',
        status: 'proposed',
        files: paths.map((path) => ({
          path,
          content: `# ${path}\n`,
          description: 'Infrastructure test fixture',
        })),
        dependencies: [],
        nextSteps: [],
        warnings: [],
      },
    ],
  };
}

test('executor creates files and shared parent directories', (t) => {
  const root = repository(t);
  const paths = [
    'pytest.autoqa.ini',
    'tests/autoqa/test_smoke.py',
    'tests/autoqa/test_second.py',
  ];

  const result = applyInfrastructurePlan(planFor(root, paths));

  assert.equal(result.status, 'applied');
  assert.deepEqual(result.created, paths);
  assert.deepEqual(result.directories, ['tests', 'tests/autoqa']);
  assert.deepEqual(result.errors, []);

  for (const path of paths) {
    assert.equal(readFileSync(join(root, path), 'utf8'), `# ${path}\n`);
  }
});

test('executor leaves identical files untouched on repeat runs', (t) => {
  const root = repository(t);
  const path = 'pytest.autoqa.ini';
  const plan = planFor(root, [path]);

  applyInfrastructurePlan(plan);
  const before = statSync(join(root, path), { bigint: true });

  const result = applyInfrastructurePlan(plan);
  const after = statSync(join(root, path), { bigint: true });

  assert.equal(result.status, 'unchanged');
  assert.deepEqual(result.unchanged, [path]);
  assert.deepEqual(result.created, []);
  assert.equal(after.ino, before.ino);
  assert.equal(after.mtimeNs, before.mtimeNs);
});

test('executor creates only the missing files', (t) => {
  const root = repository(t);
  const path = 'pytest.autoqa.ini';

  writeFileSync(join(root, path), `# ${path}\n`);

  const result = applyInfrastructurePlan(
    planFor(root, [path, 'tests/autoqa/test_smoke.py']),
  );

  assert.equal(result.status, 'applied');
  assert.deepEqual(result.unchanged, [path]);
  assert.deepEqual(result.created, ['tests/autoqa/test_smoke.py']);
});

test('executor blocks all writes when a later file conflicts', (t) => {
  const root = repository(t);
  const existing = join(root, 'pytest.autoqa.ini');

  writeFileSync(existing, 'custom configuration');

  const result = applyInfrastructurePlan(
    planFor(root, ['tests/autoqa/test_smoke.py', 'pytest.autoqa.ini']),
  );

  assert.equal(result.status, 'blocked');
  assert.deepEqual(result.created, []);
  assert.deepEqual(result.directories, []);
  assert.equal(existsSync(join(root, 'tests')), false);
  assert.equal(readFileSync(existing, 'utf8'), 'custom configuration');
});

test('executor rechecks files created after preview', (t) => {
  const root = repository(t);
  const path = 'pytest.autoqa.ini';
  const plan = planFor(root, [path]);

  assert.equal(inspectInfrastructurePlan(plan).canApply, true);

  writeFileSync(join(root, path), 'created after preview');

  const result = applyInfrastructurePlan(plan);

  assert.equal(result.status, 'blocked');
  assert.equal(
    readFileSync(join(root, path), 'utf8'),
    'created after preview',
  );
});

test('executor blocks a linked parent introduced after preview', (t) => {
  const root = repository(t);
  const outside = repository(t);
  const plan = planFor(root, ['tests/autoqa/test_smoke.py']);

  assert.equal(inspectInfrastructurePlan(plan).canApply, true);

  symlinkSync(
    outside,
    join(root, 'tests'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );

  const result = applyInfrastructurePlan(plan);

  assert.equal(result.status, 'blocked');
  assert.deepEqual(readdirSync(outside), []);
});

test('executor refuses incomplete analysis', (t) => {
  const root = repository(t);

  const result = applyInfrastructurePlan({
    ...planFor(root, ['pytest.autoqa.ini']),
    complete: false,
  });

  assert.equal(result.status, 'blocked');
  assert.deepEqual(readdirSync(root), []);
});

test('executor blocks unsafe paths before creating files', (t) => {
  const root = repository(t);

  const result = applyInfrastructurePlan(
    planFor(root, ['new.txt', '../outside.txt']),
  );

  assert.equal(result.status, 'blocked');
  assert.deepEqual(readdirSync(root), []);
});

test('executor respects nested project directories', (t) => {
  const root = repository(t);
  mkdirSync(join(root, 'api'));

  const result = applyInfrastructurePlan(
    planFor(root, ['api/tests/autoqa/test_smoke.py'], 'api'),
  );

  assert.equal(result.status, 'applied');
  assert.deepEqual(result.directories, ['api/tests', 'api/tests/autoqa']);
  assert.equal(existsSync(join(root, 'tests')), false);
});

test('executor refuses to recreate a missing project scope', (t) => {
  const root = repository(t);

  const result = applyInfrastructurePlan(
    planFor(root, ['api/pytest.autoqa.ini'], 'api'),
  );

  assert.equal(result.status, 'failed');
  assert.deepEqual(readdirSync(root), []);
});

test('executor refuses files outside their declared scope', (t) => {
  const root = repository(t);
  mkdirSync(join(root, 'api'));

  const result = applyInfrastructurePlan(
    planFor(root, ['pytest.autoqa.ini'], 'api'),
  );

  assert.equal(result.status, 'failed');
  assert.deepEqual(readdirSync(root), ['api']);
});

test('executor handles an empty plan without creating files', (t) => {
  const root = repository(t);
  const result = applyInfrastructurePlan(planFor(root, []));

  assert.equal(result.status, 'unchanged');
  assert.deepEqual(result.created, []);
  assert.deepEqual(readdirSync(root), []);
});