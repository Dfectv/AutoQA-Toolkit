import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createInfrastructurePlan,
} from '../src/setup/planner.ts';
import {
  createGeneratorRegistry,
} from '../src/setup/registry.ts';
import type { SetupGenerator } from '../src/setup/types.ts';
import type {
  Analysis,
  LanguageFinding,
  ProjectFinding,
} from '../src/types.ts';

/**
 * Create detected language information for planner testing.
 */
function finding(
  language: string,
  frameworks: readonly string[] = [],
): LanguageFinding {
  return {
    language,
    sourceCount: 1,
    evidence: [],
    frameworks: frameworks.map(name => ({
      name,
      evidence: [],
    })),
  };
}

/**
 * Create an independent project scope.
 */
function project(
  directory: string,
  languages: LanguageFinding[],
  buildFiles: string[] = [],
): ProjectFinding {
  return {
    directory,
    languages,
    buildFiles,
  };
}

/**
 * Create repository analysis without accessing the filesystem.
 */
function analysis(
  projects: ProjectFinding[],
  complete = true,
): Analysis {
  return {
    root: 'fixture-root',
    projects,
    scannedFiles: projects.length,
    warnings: [],
    complete,
  };
}

/**
 * Create a mock generator with controlled output paths.
 */
function mockGenerator(
  paths: readonly string[],
): SetupGenerator {
  return {
    id: 'example',
    framework: 'Example',
    languages: ['Python'],

    generate() {
      return {
        files: paths.map(path => ({
          path,
          content: 'Example content',
          description: 'Mock generated file',
        })),
        dependencies: [],
        nextSteps: [],
        warnings: [],
      };
    },
  };
}

/**
 * Verify infrastructure planning for a root JavaScript project.
 */
test('planner generates root project infrastructure proposals', () => {
  const input = analysis([
    project('.', [finding('JavaScript')], ['package.json']),
  ]);

  const plan = createInfrastructurePlan(input);
  const proposal = plan.proposals[0];

  assert.equal(plan.proposals.length, 1);
  assert.equal(proposal.status, 'proposed');
  assert.equal(proposal.generatorId, 'vitest');

  assert.deepEqual(
    proposal.files.map(file => file.path),
    [
      'vitest.config.autoqa.mjs',
      'tests/autoqa/smoke.test.mjs',
    ],
  );
});

/**
 * Verify repository-relative paths for independent nested projects.
 */
test('planner preserves separate monorepo project scopes', () => {
  const input = analysis([
    project('apps/web', [finding('TypeScript')], [
      'apps/web/package.json',
    ]),
    project('apps/api', [finding('Python')]),
  ]);

  const plan = createInfrastructurePlan(input);

  assert.equal(plan.proposals.length, 2);

  assert.deepEqual(
    plan.proposals[0].files.map(file => file.path),
    [
      'apps/web/vitest.config.autoqa.mjs',
      'apps/web/tests/autoqa/smoke.test.ts',
    ],
  );

  assert.deepEqual(
    plan.proposals[1].files.map(file => file.path),
    [
      'apps/api/pytest.autoqa.ini',
      'apps/api/tests/autoqa/test_smoke.py',
    ],
  );
});

/**
 * Prevent duplicate Vitest setup in mixed JavaScript and TypeScript scopes.
 */
test('planner groups shared generators and prefers TypeScript', () => {
  const input = analysis([
    project('.', [
      finding('JavaScript'),
      finding('TypeScript'),
    ], ['package.json']),
  ]);

  const plan = createInfrastructurePlan(input);

  assert.equal(plan.proposals.length, 1);

  const proposal = plan.proposals[0];

  assert.equal(proposal.selectedLanguage, 'TypeScript');

  assert.deepEqual(
    proposal.languages,
    ['JavaScript', 'TypeScript'],
  );

  assert.equal(proposal.files.length, 2);

  assert.equal(
    proposal.files[1].path,
    'tests/autoqa/smoke.test.ts',
  );
});

/**
 * Respect explicit language selection regardless of capitalization.
 */
test('planner supports case-insensitive language filtering', () => {
  const input = analysis([
    project('.', [
      finding('JavaScript'),
      finding('TypeScript'),
      finding('Python'),
    ], ['package.json']),
  ]);

  const plan = createInfrastructurePlan(input, {
    language: ' javascript ',
  });

  assert.equal(plan.proposals.length, 1);
  assert.equal(plan.proposals[0].selectedLanguage, 'JavaScript');

  assert.equal(
    plan.proposals[0].files[1].path,
    'tests/autoqa/smoke.test.mjs',
  );
});

/**
 * Allow independent testing ecosystems within the same project scope.
 */
test('planner supports different generators in one project', () => {
  const input = analysis([
    project('.', [
      finding('JavaScript'),
      finding('Python'),
    ], ['package.json']),
  ]);

  const plan = createInfrastructurePlan(input);

  assert.equal(plan.proposals.length, 2);

  assert.deepEqual(
    plan.proposals.map(proposal => proposal.generatorId),
    ['vitest', 'pytest'],
  );

  const paths = plan.proposals.flatMap(
    proposal => proposal.files.map(file => file.path),
  );

  assert.equal(paths.length, 4);
  assert.equal(new Set(paths).size, 4);
});

/**
 * Preserve existing frameworks, including shared language configurations.
 */
test('planner preserves existing testing infrastructure', () => {
  const input = analysis([
    project('.', [
      finding('JavaScript'),
      finding('TypeScript', ['Vitest']),
    ], ['package.json']),
  ]);

  const plan = createInfrastructurePlan(input, {
    language: 'JavaScript',
  });

  assert.equal(plan.proposals.length, 1);
  assert.equal(plan.proposals[0].status, 'skipped');
  assert.deepEqual(plan.proposals[0].files, []);
});

/**
 * Recognized languages without generators are explicitly reported.
 */
test('planner reports recognized but unsupported languages', () => {
  const input = analysis([
    project('native', [finding('Rust')], [
      'native/Cargo.toml',
    ]),
  ]);

  const plan = createInfrastructurePlan(input);

  assert.equal(plan.proposals.length, 1);
  assert.equal(plan.proposals[0].status, 'unsupported');
  assert.deepEqual(plan.proposals[0].files, []);
});

/**
 * Distinguish unknown languages from recognized but undetected ones.
 */
test('planner validates requested language filters', () => {
  const input = analysis([
    project('.', [finding('Python')]),
  ]);

  assert.throws(
    () => createInfrastructurePlan(input, {
      language: 'UnknownLanguage',
    }),
    /Unknown language/,
  );

  const plan = createInfrastructurePlan(input, {
    language: 'Rust',
  });

  assert.deepEqual(plan.proposals, []);
  assert.match(plan.warnings.join(' '), /not detected/);
});

/**
 * Prevent infrastructure planning from incomplete repository scans.
 */
test('planner blocks incomplete repository analysis', () => {
  const generator: SetupGenerator = {
    ...mockGenerator([]),

    generate() {
      throw new Error('Generator must not be executed.');
    },
  };

  const registry = createGeneratorRegistry([generator]);

  const input = {
    ...analysis([
      project('.', [finding('Python')]),
    ], false),
    warnings: ['A manifest could not be inspected.'],
  };

  const plan = createInfrastructurePlan(input, {}, registry);

  assert.equal(plan.complete, false);
  assert.deepEqual(plan.proposals, []);

  assert.ok(
    plan.warnings.includes('A manifest could not be inspected.'),
  );

  assert.match(
    plan.warnings.join(' '),
    /blocked by incomplete repository analysis/,
  );
});

/**
 * Reject unsafe output paths supplied by generators.
 */
test('planner rejects unsafe generator output paths', () => {
  const registry = createGeneratorRegistry([
    mockGenerator(['../outside.txt']),
  ]);

  const input = analysis([
    project('.', [finding('Python')]),
  ]);

  assert.throws(
    () => createInfrastructurePlan(input, {}, registry),
    /Unsafe generated file path/,
  );
});

/**
 * Reject unsafe project directory information.
 */
test('planner rejects unsafe project scopes', () => {
  const input = analysis([
    project('../outside', [finding('Python')]),
  ]);

  assert.throws(
    () => createInfrastructurePlan(input),
    /Unsafe generated file path/,
  );
});

/**
 * Prevent duplicate files, case collisions, and file-directory collisions.
 */
test('planner rejects conflicting proposed paths', () => {
  const input = analysis([
    project('.', [finding('Python')]),
  ]);

  const conflicts = [
    ['tests/example.py', 'tests/example.py'],
    ['tests/example.py', 'tests/EXAMPLE.py'],
    ['tests/example', 'tests/example/file.py'],
    ['tests/example/file.py', 'tests/example'],
  ];

  for (const paths of conflicts) {
    const registry = createGeneratorRegistry([
      mockGenerator(paths),
    ]);

    assert.throws(
      () => createInfrastructurePlan(input, {}, registry),
      /Conflicting proposed path/,
    );
  }
});

/**
 * Prevent generators from writing into another nested project scope.
 */
test('planner rejects paths crossing nested project boundaries', () => {
  const input = analysis([
    project('.', [finding('Python')]),
    project('tests/autoqa', [finding('Python')]),
  ]);

  assert.throws(
    () => createInfrastructurePlan(input),
    /outside project scope/,
  );
});

/**
 * Avoid silently selecting between competing framework generators.
 */
test('planner skips ambiguous framework selections', () => {
  const registry = createGeneratorRegistry([
    mockGenerator(['example.txt']),
    {
      ...mockGenerator(['alternative.txt']),
      id: 'alternative',
      framework: 'Alternative',
    },
  ]);

  const input = analysis([
    project('.', [finding('Python')]),
  ]);

  const plan = createInfrastructurePlan(input, {}, registry);

  assert.equal(plan.proposals[0].status, 'skipped');
  assert.deepEqual(plan.proposals[0].files, []);

  assert.match(
    plan.proposals[0].warnings.join(' '),
    /Multiple generators available/,
  );
});

/**
 * Repeated planning must produce deterministic results without changing
 * the original repository analysis.
 */
test('planner remains deterministic and preserves its input', () => {
  const input = analysis([
    project('.', [
      finding('TypeScript'),
      finding('Python'),
    ], ['package.json']),
  ]);

  const snapshot = JSON.stringify(input);

  const first = createInfrastructurePlan(input);
  const second = createInfrastructurePlan(input);

  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(input), snapshot);
});

/**
 * Handle empty repositories without inventing language findings.
 */
test('planner handles an empty repository analysis', () => {
  const plan = createInfrastructurePlan(analysis([]));

  assert.equal(plan.complete, true);
  assert.deepEqual(plan.proposals, []);
  assert.deepEqual(plan.warnings, []);
});