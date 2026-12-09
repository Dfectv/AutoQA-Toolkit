import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtemp, mkdir, writeFile, readFile, rm, symlink, readdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyzeProject, createSetupPlan } from '../src/analyzer.ts';
import { adapters } from '../src/adapters/registry.ts';

// Create isolated fixture repositories and remove them after each test.
async function fixture(
  t: TestContext,
  files: Record<string, string>,
) {
  const root = await mkdtemp(join(tmpdir(), 'autoqa-fixture-'));

  t.after(() => rm(root, { recursive: true, force: true }));

  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);

    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }

  return root;
}

// Each fixture declares a language and a representative framework signal.
interface LanguageCase {
  language: string;
  files: Record<string, string>;
  framework?: string;
}

const cases: LanguageCase[] = [
  {
    language: 'JavaScript',
    files: {
      'package.json': '{"devDependencies":{"vitest":"^3.0.0"}}',
      'src/index.js': 'export const add = (a,b) => a+b;',
    },
    framework: 'Vitest',
  },
  {
    language: 'TypeScript',
    files: {
      'tsconfig.json': '{}',
      'package.json': '{"devDependencies":{"@playwright/test":"*"}}',
      'src/main.ts': 'export const n: number = 1;',
    },
    framework: 'Playwright',
  },
  {
    language: 'Python',
    files: {
      'pyproject.toml': '[tool.pytest.ini_options]\n',
      'app.py': 'def add(a,b): return a+b',
    },
    framework: 'pytest',
  },
  {
    language: 'Java',
    files: {
      'pom.xml': '<groupId>org.junit.jupiter</groupId>',
      'src/main/java/App.java': 'class App {}',
    },
    framework: 'JUnit',
  },
  {
    language: 'C#',
    files: {
      'App.csproj': '<PackageReference Include="xunit" />',
      'Program.cs': 'class Program {}',
    },
    framework: 'xUnit',
  },
  {
    language: 'C',
    files: {
      'CMakeLists.txt': 'find_package(cmocka REQUIRED)',
      'src/main.c': 'int main(void) { return 0; }',
    },
    framework: 'CMocka',
  },
  {
    language: 'C++',
    files: {
      'CMakeLists.txt': 'find_package(GTest REQUIRED)',
      'src/main.cpp': 'int main() { return 0; }',
    },
    framework: 'GoogleTest',
  },
  {
    language: 'Rust',
    files: {
      'Cargo.toml': '[package]\nname="fixture"',
      'src/lib.rs': 'pub fn add(a: i32,b: i32) -> i32 { a+b }',
      '.config/nextest.toml': '[profile.default]',
    },
    framework: 'Cargo nextest',
  },
  {
    language: 'Go',
    files: {
      'go.mod': 'module fixture\nrequire github.com/stretchr/testify v1.9.0',
      'main.go': 'package main',
    },
    framework: 'Testify',
  },
  {
    language: 'PHP',
    files: {
      'composer.json': '{"require-dev":{"phpunit/phpunit":"*"}}',
      'src/app.php': '<?php',
    },
    framework: 'PHPUnit',
  },
  {
    language: 'Kotlin',
    files: {
      'build.gradle.kts':
        'testImplementation("io.kotest:kotest-runner-junit5")',
      'src/Main.kt': 'fun main() {}',
    },
    framework: 'Kotest',
  },
  {
    language: 'Swift',
    files: {
      'Package.swift': 'import PackageDescription',
      'Tests/AppTests.swift': 'import Testing',
    },
    framework: 'Swift Testing',
  },
  {
    language: 'Ruby',
    files: {
      'Gemfile': 'gem "rspec"',
      'lib/app.rb': 'def add(a,b); a+b; end',
    },
    framework: 'RSpec',
  },
  {
    language: 'Dart',
    files: {
      'pubspec.yaml': 'dev_dependencies:\n  test: any',
      'lib/main.dart': 'void main() {}',
    },
    framework: 'Dart test',
  },
];

// Run identical assertions against all supported language adapters.
for (const item of cases) {
  test(`detects ${item.language} and its framework signals`, async t => {
    const root = await fixture(t, item.files);
    const result = await analyzeProject(root);
    const languages = result.projects.flatMap(p => p.languages);

    assert.deepEqual(languages.map(l => l.language), [item.language]);
    assert.ok(languages[0].sourceCount > 0);
    assert.ok(languages[0].frameworks.some(f => f.name === item.framework));
    assert.equal(createSetupPlan(result)[0].action, 'inspect-existing');
    assert.equal(result.complete, true);
  });
}

// Ensure adding or removing an adapter also requires updating the fixtures.
test('registry has 14 unique languages and a fixture for every language',
  () => {
    assert.equal(new Set(adapters.map(a => a.name)).size, 14);

    assert.deepEqual(
      adapters.map(a => a.name).sort(),
      cases.map(c => c.language).sort(),
    );
  },
);

// Verify that separate manifests establish distinct project scopes.
test('detects mixed-language monorepo with separate project scopes',
  async t => {
    const root = await fixture(t, {
      'frontend/package.json': '{}',
      'frontend/app.tsx': '',
      'backend/pyproject.toml': '',
      'backend/app.py': '',
      'native/Cargo.toml': '',
      'native/src/main.rs': '',
    });

    const result = await analyzeProject(root);

    assert.deepEqual(
      result.projects.map(p => [
        p.directory,
        p.languages.map(l => l.language),
      ]),
      [
        ['backend', ['Python']],
        ['frontend', ['TypeScript']],
        ['native', ['Rust']],
      ],
    );
  },
);

// Shared .h headers are not sufficient to identify C or C++ on their own.
test('distinguishes C and C++ and ignores ambiguous header files', async t => {
  const root = await fixture(t, {
    'main.c': '',
    'main.cpp': '',
    'shared.h': '',
  });

  const result = await analyzeProject(root);

  assert.deepEqual(
    result.projects[0].languages.map(l => l.language),
    ['C', 'C++'],
  );
});

// Generated or downloaded files should not affect language detection.
test('ignores common generated directories', async t => {
  const root = await fixture(t, {
    'main.py': '',
    'node_modules/foo/main.js': '',
    '.git/example.rs': '',
    'target/foo.java': '',
    '.venv/foo.go': '',
    'dist/foo.php': '',
  });

  const result = await analyzeProject(root);

  assert.equal(result.scannedFiles, 1);

  assert.deepEqual(
    result.projects[0].languages.map(l => l.language),
    ['Python'],
  );
});

// Verify that links cannot introduce files from an external fixture.
test('does not follow directory or file symbolic links', async t => {
  const root = await fixture(t, { 'main.py': '' });
  const external = await fixture(t, { 'foreign.rs': '' });

  try {
    await symlink(
      external,
      join(root, 'outside'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );

    await symlink(
      join(external, 'foreign.rs'),
      join(root, 'linked.rs'),
      'file',
    );
  } catch (e) {
    // Skip only when the environment does not permit link creation.
    const code = (e as NodeJS.ErrnoException).code ?? '';

    if (['EPERM', 'EACCES', 'ENOSYS'].includes(code)) {
      t.skip('Symbolic links unavailable on this system.');
      return;
    }

    throw e;
  }

  const result = await analyzeProject(root);

  assert.equal(result.scannedFiles, 1);
});

// Suggest a framework only when no existing framework signal was detected.
test('plan recommends a framework when no existing signal is detected',
  async t => {
    const root = await fixture(t, { 'main.py': '' });
    const plan = createSetupPlan(await analyzeProject(root));

    assert.equal(plan[0].action, 'consider-setup');
    assert.ok(plan[0].recommendedFrameworks.includes('pytest'));
  },
);

// Confirm both file preservation and preference for existing frameworks.
test('analysis and planning leave files and contents unchanged', async t => {
  const original = '{"devDependencies":{"jest":"*"}}';

  const root = await fixture(t, {
    'package.json': original,
    'app.js': '',
  });

  const before = await readdir(root);
  const plan = createSetupPlan(await analyzeProject(root));

  assert.deepEqual(await readdir(root), before);
  assert.equal(await readFile(join(root, 'package.json'), 'utf8'), original);
  assert.deepEqual(plan[0].detectedFrameworks, ['Jest']);
  assert.deepEqual(plan[0].recommendedFrameworks, []);
});

// Exercise empty directories and invalid input paths.
test('handles an empty folder', async t => {
  const root = await fixture(t, {});
  const result = await analyzeProject(root);

  assert.deepEqual(result.projects, []);
  assert.deepEqual(createSetupPlan(result), []);
});

test('rejects a nonexistent project path', async t => {
  const root = await fixture(t, {});

  await assert.rejects(analyzeProject(join(root, 'missing')));
});

test('rejects a regular file as project path', async t => {
  const root = await fixture(t, { 'main.py': '' });

  await assert.rejects(
    analyzeProject(join(root, 'main.py')),
    /must be a directory/,
  );
});

// Oversized manifests must cause a warning and an incomplete scan result.
test('reports skipped large manifests rather than claiming complete inspection',
  async t => {
    const root = await fixture(t, {
      'package.json': ' '.repeat(513 * 1024),
      'app.js': '',
    });

    const result = await analyzeProject(root);

    assert.equal(result.complete, false);
    assert.ok(result.warnings.some(w => w.includes('large file')));
  },
);

// The Node test runner needs no external framework dependency.
test('recognizes Node built-in test runner in package scripts', async t => {
  const root = await fixture(t, {
    'package.json': '{"scripts":{"test":"node --test"}}',
    'main.js': '',
  });

  const result = await analyzeProject(root);
  const frameworks = result.projects[0].languages[0].frameworks;

  assert.ok(frameworks.some(f => f.name === 'Node.js test runner'));
});

// Launch the CLI as a subprocess to verify actual output and exit codes.
const cliPath = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

function cli(...args: string[]) {
  return spawnSync(process.execPath, [
    '--experimental-strip-types',
    '--disable-warning=ExperimentalWarning',
    cliPath,
    ...args,
  ], { encoding: 'utf8' });
}

test('CLI emits parseable analysis JSON', async t => {
  const root = await fixture(t, { 'main.py': '' });
  const result = cli('analyze', root, '--json');

  assert.equal(result.status, 0, result.stderr);

  assert.equal(
    JSON.parse(result.stdout).projects[0].languages[0].language,
    'Python',
  );
});

test('CLI emits parseable plan JSON', async t => {
  const root = await fixture(t, { 'main.rs': '' });
  const result = cli('plan', root, '--json');

  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).plan[0].language, 'Rust');
});

test('CLI lists all 14 languages', () => {
  const result = cli('languages', '--json');

  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).length, 14);
});

test('CLI rejects invalid commands with nonzero exit', () => {
  const result = cli('invalid');

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown command/);
});

test('CLI displays help', () => {
  const result = cli('--help');

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Read-only repository analysis/);
});