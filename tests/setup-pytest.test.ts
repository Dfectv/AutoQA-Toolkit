import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeProject } from '../src/analyzer.ts';
import {
  pytestGenerator,
} from '../src/setup/generators/pytest.ts';
import {
  builtInGeneratorRegistry,
} from '../src/setup/generators/index.ts';
import {
  assertSafeRelativePath,
} from '../src/setup/validator.ts';
import type { GeneratorContext } from '../src/setup/types.ts';
import type { LanguageFinding } from '../src/types.ts';

/**
 * Create a detected language finding for generator testing.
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
 * Create a Python project context without accessing the filesystem.
 */
function createContext(
  directory = '.',
  frameworks: readonly string[] = [],
): GeneratorContext {
  const manifest = directory === '.'
    ? 'pyproject.toml'
    : `${directory}/pyproject.toml`;

  return {
    language: 'Python',

    project: {
      directory,
      buildFiles: [manifest],
      languages: [
        createFinding('Python', frameworks),
      ],
    },
  };
}

/**
 * Verify registration of the Python generator.
 */
test('built-in registry includes the pytest generator', () => {
  assert.equal(
    builtInGeneratorRegistry.findById('pytest'),
    pytestGenerator,
  );

  assert.deepEqual(
    builtInGeneratorRegistry.findByLanguage('Python'),
    [pytestGenerator],
  );
});

/**
 * Verify that the expected Python infrastructure files are proposed.
 */
test('pytest generates Python infrastructure proposals', () => {
  const result = pytestGenerator.generate(createContext());

  assert.deepEqual(
    result.files.map(file => file.path),
    [
      'pytest.autoqa.ini',
      'tests/autoqa/test_smoke.py',
    ],
  );
});

/**
 * Verify that pytest discovers tests within the generated directory.
 */
test('pytest configuration isolates generated tests', () => {
  const result = pytestGenerator.generate(createContext());
  const configuration = result.files[0];

  assert.match(configuration.content, /\[pytest\]/);

  assert.match(
    configuration.content,
    /testpaths = tests\/autoqa/,
  );

  assert.match(
    configuration.content,
    /python_files = test_\*\.py/,
  );
});

/**
 * Distinguish infrastructure smoke tests from application tests.
 */
test('pytest generates an explicit infrastructure smoke test', () => {
  const result = pytestGenerator.generate(createContext());
  const smokeTest = result.files[1];

  assert.match(
    smokeTest.content,
    /def test_pytest_infrastructure\(\):/,
  );

  assert.match(smokeTest.content, /assert 2 \+ 2 == 4/);

  assert.ok(
    result.warnings.some(warning =>
      warning.includes('does not verify application functionality'),
    ),
  );
});

/**
 * Verify dependency recommendations and manual execution guidance.
 */
test('pytest recommends a development dependency and run command', () => {
  const result = pytestGenerator.generate(createContext());

  assert.equal(result.dependencies.length, 1);
  assert.equal(result.dependencies[0].name, 'pytest');
  assert.equal(result.dependencies[0].ecosystem, 'PyPI');
  assert.equal(result.dependencies[0].developmentOnly, true);

  assert.ok(
    result.nextSteps.includes(
      'python -m pytest -c pytest.autoqa.ini tests/autoqa',
    ),
  );

  // Existing dependency files must remain untouched.
  const protectedFiles = [
    'pyproject.toml',
    'requirements.txt',
    'Pipfile',
    'poetry.lock',
  ];

  assert.ok(
    result.files.every(
      file => !protectedFiles.includes(file.path),
    ),
  );
});

/**
 * Preserve scope-relative paths in nested projects.
 */
test('pytest preserves nested project scope boundaries', () => {
  const result = pytestGenerator.generate(
    createContext('packages/api'),
  );

  assert.deepEqual(
    result.files.map(file => file.path),
    [
      'pytest.autoqa.ini',
      'tests/autoqa/test_smoke.py',
    ],
  );
});

/**
 * Python standalone scripts do not require a package manifest.
 */
test('pytest supports Python projects without manifests', () => {
  const context = createContext();

  const result = pytestGenerator.generate({
    ...context,

    project: {
      ...context.project,
      buildFiles: [],
    },
  });

  assert.equal(result.files.length, 2);
  assert.equal(result.dependencies.length, 1);
});

/**
 * Preserve detected Python testing frameworks.
 */
test('pytest preserves existing testing frameworks', () => {
  const frameworks = ['pytest', 'unittest'];

  for (const framework of frameworks) {
    const result = pytestGenerator.generate(
      createContext('.', [framework]),
    );

    assert.deepEqual(result.files, []);
    assert.deepEqual(result.dependencies, []);

    assert.ok(
      result.warnings.some(warning => warning.includes(framework)),
    );
  }
});

/**
 * Unrelated language frameworks should not block Python setup.
 */
test('pytest ignores frameworks belonging to other languages', () => {
  const context = createContext();

  const result = pytestGenerator.generate({
    ...context,

    project: {
      ...context.project,
      languages: [
        createFinding('Python'),
        createFinding('TypeScript', ['Vitest']),
      ],
    },
  });

  assert.equal(result.files.length, 2);
});

/**
 * Reject unsupported languages and missing language findings.
 */
test('pytest rejects unsupported or undetected languages', () => {
  const context = createContext();

  assert.throws(
    () => pytestGenerator.generate({
      ...context,
      language: 'JavaScript',
    }),
    /does not support JavaScript/,
  );

  assert.throws(
    () => pytestGenerator.generate({
      ...context,

      project: {
        ...context.project,
        languages: [],
      },
    }),
    /Python was not detected/,
  );
});

/**
 * Verify deterministic output and portable generated file paths.
 */
test('pytest produces deterministic and safe proposals', () => {
  const context = createContext();

  const first = pytestGenerator.generate(context);
  const second = pytestGenerator.generate(context);

  assert.deepEqual(first, second);

  for (const file of first.files) {
    assert.doesNotThrow(() =>
      assertSafeRelativePath(file.path),
    );
  }
});

/**
 * Verify that the analyzer recognizes generated pytest infrastructure.
 *
 * A subsequent generation request must preserve the configuration.
 */
test('analyzer detects generated pytest configurations', async t => {
  const root = await mkdtemp(
    join(tmpdir(), 'autoqa-pytest-'),
  );

  // Remove the temporary fixture after the test completes.
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const result = pytestGenerator.generate(createContext());
  const configuration = result.files[0];

  await writeFile(
    join(root, 'main.py'),
    'print("Example")\n',
    'utf8',
  );

  await writeFile(
    join(root, configuration.path),
    configuration.content,
    'utf8',
  );

  const analysis = await analyzeProject(root);

  const project = analysis.projects.find(
    finding => finding.directory === '.',
  );

  assert.ok(project);

  const python = project.languages.find(
    finding => finding.language === 'Python',
  );

  assert.ok(python);

  assert.ok(
    python.frameworks.some(
      framework => framework.name === 'pytest',
    ),
  );

  // Existing generated configuration must prevent duplicate proposals.
  const repeated = pytestGenerator.generate({
    project,
    language: 'Python',
  });

  assert.deepEqual(repeated.files, []);
});

/**
 * Verify that additional standard pytest configurations are detected.
 */
test('analyzer recognizes standard pytest configuration files', async t => {
  const root = await mkdtemp(
    join(tmpdir(), 'autoqa-pytest-config-'),
  );

  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });

  await writeFile(
    join(root, 'main.py'),
    'print("Example")\n',
    'utf8',
  );

  const configurations = [
    'pytest.ini',
    '.pytest.ini',
    'pytest.toml',
    '.pytest.toml',
    'tox.ini',
  ];

  for (const filename of configurations) {
    const path = join(root, filename);

    await writeFile(path, '[pytest]\n', 'utf8');

    const analysis = await analyzeProject(root);

    const detected = analysis.projects.some(project =>
      project.languages.some(language =>
        language.language === 'Python' &&
        language.frameworks.some(
          framework => framework.name === 'pytest',
        ),
      ),
    );

    assert.ok(detected, `Failed to detect ${filename}`);

    await rm(path);
  }
});