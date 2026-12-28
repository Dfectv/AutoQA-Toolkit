import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vitestGenerator } from '../src/setup/generators/vitest.ts';
import {
  builtInGeneratorRegistry,
} from '../src/setup/generators/index.ts';
import {
  assertSafeRelativePath,
} from '../src/setup/validator.ts';
import type { GeneratorContext } from '../src/setup/types.ts';
import type { LanguageFinding } from '../src/types.ts';

/**
 * Create a language finding for testing generator behavior.
 */
function createFinding(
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
 * Create an independent project context without accessing the filesystem.
 */
function createContext(
  language: string,
  directory = '.',
  frameworks: readonly string[] = [],
): GeneratorContext {
  const manifest = directory === '.'
    ? 'package.json'
    : `${directory}/package.json`;

  return {
    language,

    project: {
      directory,
      buildFiles: [manifest],
      languages: [
        createFinding(language, frameworks),
      ],
    },
  };
}

/**
 * Verify that the real generator is available through the registry.
 */
test('built-in registry includes the Vitest generator', () => {
  assert.equal(
    builtInGeneratorRegistry.findById('vitest'),
    vitestGenerator,
  );

  assert.deepEqual(
    builtInGeneratorRegistry.findByLanguage('JavaScript'),
    [vitestGenerator],
  );

  assert.deepEqual(
    builtInGeneratorRegistry.findByLanguage('TypeScript'),
    [vitestGenerator],
  );
});

/**
 * Verify JavaScript infrastructure file proposals.
 */
test('Vitest generates JavaScript infrastructure proposals', () => {
  const result = vitestGenerator.generate(
    createContext('JavaScript'),
  );

  assert.deepEqual(
    result.files.map(file => file.path),
    [
      'vitest.config.autoqa.mjs',
      'tests/autoqa/smoke.test.mjs',
    ],
  );
});

/**
 * Verify TypeScript infrastructure file proposals.
 */
test('Vitest generates TypeScript infrastructure proposals', () => {
  const result = vitestGenerator.generate(
    createContext('TypeScript'),
  );

  assert.deepEqual(
    result.files.map(file => file.path),
    [
      'vitest.config.autoqa.mjs',
      'tests/autoqa/smoke.test.ts',
    ],
  );
});

/**
 * Both supported languages must share the same configuration.
 */
test('Vitest shares configuration across supported languages', () => {
  const javascript = vitestGenerator.generate(
    createContext('JavaScript'),
  );

  const typescript = vitestGenerator.generate(
    createContext('TypeScript'),
  );

  assert.deepEqual(
    javascript.files[0],
    typescript.files[0],
  );
});

/**
 * Verify that generated test discovery remains isolated.
 */
test('Vitest configuration isolates generated tests', () => {
  const result = vitestGenerator.generate(
    createContext('JavaScript'),
  );

  const configuration = result.files[0];

  assert.match(configuration.content, /vitest\/config/);
  assert.match(configuration.content, /environment: 'node'/);

  assert.ok(
    configuration.content.includes('tests/autoqa/**/*.test.'),
  );
});

/**
 * Distinguish infrastructure smoke tests from application tests.
 */
test('Vitest generates an explicit infrastructure smoke test', () => {
  const result = vitestGenerator.generate(
    createContext('TypeScript'),
  );

  const smokeTest = result.files[1];

  assert.match(smokeTest.content, /infrastructure smoke test/);
  assert.match(smokeTest.content, /from 'vitest'/);
  assert.match(smokeTest.content, /expect\(2 \+ 2\)\.toBe\(4\)/);

  assert.ok(
    result.warnings.some(warning =>
      warning.includes('does not verify application functionality'),
    ),
  );
});

/**
 * Verify dependency recommendations and manual execution guidance.
 */
test('Vitest recommends a development dependency and run command', () => {
  const result = vitestGenerator.generate(
    createContext('JavaScript'),
  );

  assert.equal(result.dependencies.length, 1);
  assert.equal(result.dependencies[0].name, 'vitest');
  assert.equal(result.dependencies[0].ecosystem, 'npm');
  assert.equal(result.dependencies[0].developmentOnly, true);

  assert.ok(
    result.nextSteps.includes(
      'vitest run --config vitest.config.autoqa.mjs',
    ),
  );

  // Existing package manifests and lockfiles must remain untouched.
  assert.ok(
    result.files.every(file =>
      file.path !== 'package.json' &&
      file.path !== 'package-lock.json',
    ),
  );
});

/**
 * Nested projects must receive scope-relative proposals.
 */
test('Vitest preserves nested project scope boundaries', () => {
  const result = vitestGenerator.generate(
    createContext('TypeScript', 'packages/web'),
  );

  assert.deepEqual(
    result.files.map(file => file.path),
    [
      'vitest.config.autoqa.mjs',
      'tests/autoqa/smoke.test.ts',
    ],
  );
});

/**
 * Do not generate infrastructure without a recognized package manifest.
 */
test('Vitest skips projects without package.json', () => {
  const context = createContext('JavaScript');

  const result = vitestGenerator.generate({
    ...context,

    project: {
      ...context.project,
      buildFiles: [],
    },
  });

  assert.deepEqual(result.files, []);
  assert.deepEqual(result.dependencies, []);

  assert.match(result.warnings.join(' '), /No package\.json/);
});

/**
 * Existing testing infrastructure must take priority.
 */
test('Vitest preserves existing testing frameworks', () => {
  const frameworks = [
    'Vitest',
    'Jest',
    'Playwright',
    'Node.js test runner',
  ];

  for (const framework of frameworks) {
    const result = vitestGenerator.generate(
      createContext('JavaScript', '.', [framework]),
    );

    assert.deepEqual(result.files, []);
    assert.deepEqual(result.dependencies, []);

    assert.ok(
      result.warnings.some(warning => warning.includes(framework)),
    );
  }
});

/**
 * Existing frameworks must also be preserved in mixed-language projects.
 */
test('Vitest checks shared JavaScript and TypeScript frameworks', () => {
  const context = createContext('JavaScript');

  const result = vitestGenerator.generate({
    ...context,

    project: {
      ...context.project,
      languages: [
        createFinding('JavaScript'),
        createFinding('TypeScript', ['Jest']),
      ],
    },
  });

  assert.deepEqual(result.files, []);
  assert.match(result.warnings.join(' '), /Jest/);
});

/**
 * Reject generation requests that do not match project findings.
 */
test('Vitest rejects unsupported or undetected languages', () => {
  assert.throws(
    () => vitestGenerator.generate(createContext('Python')),
    /does not support Python/,
  );

  const context = createContext('JavaScript');

  assert.throws(
    () => vitestGenerator.generate({
      ...context,
      language: 'TypeScript',
    }),
    /was not detected/,
  );
});

/**
 * Verify deterministic output and portable generated paths.
 */
test('Vitest produces deterministic and safe proposals', () => {
  const context = createContext('TypeScript');

  const first = vitestGenerator.generate(context);
  const second = vitestGenerator.generate(context);

  assert.deepEqual(first, second);

  for (const file of first.files) {
    assert.doesNotThrow(() =>
      assertSafeRelativePath(file.path),
    );
  }
});