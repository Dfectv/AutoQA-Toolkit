import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafeRelativePath } from '../src/setup/validator.ts';

/**
 * Verify that every supplied path is rejected by the validator.
 */
function assertRejectedPaths(paths: string[]): void {
  for (const path of paths) {
    assert.throws(
      () => assertSafeRelativePath(path),
      /Unsafe generated file path/,
      `Expected rejection of ${JSON.stringify(path)}`,
    );
  }
}

/**
 * Verify that valid repository-relative paths are accepted.
 */
test('accepts valid relative file paths', () => {
  const paths = [
    'vitest.config.ts',
    'pytest.ini',
    'tests/example.test.ts',
    'tests/test_example.py',
    'packages/api/tests/test_api.py',
    'tests/my test.ts',
    '.github/workflows/tests.yml',
  ];

  for (const path of paths) {
    assert.doesNotThrow(() => assertSafeRelativePath(path));
  }
});

/**
 * Verify that empty and ambiguous path components are rejected.
 */
test('rejects empty and ambiguous paths', () => {
  assertRejectedPaths([
    '',
    '.',
    './tests/example.ts',
    'tests//example.ts',
    'tests/',
  ]);
});

/**
 * Verify that generators cannot propose absolute filesystem paths.
 */
test('rejects absolute paths', () => {
  assertRejectedPaths([
    '/etc/example',
    'C:/Users/example.ts',
    'C:\\Users\\example.ts',
    '//server/share/example.ts',
    '\\\\server\\share\\example.ts',
  ]);
});

/**
 * Verify that parent-directory traversal cannot escape the repository.
 */
test('rejects directory traversal paths', () => {
  assertRejectedPaths([
    '../example.ts',
    '../../example.ts',
    'tests/../example.ts',
    'tests/../../example.ts',
    '..\\example.ts',
  ]);
});

/**
 * Verify that generated filenames remain portable across platforms.
 */
test('rejects invalid filename characters', () => {
  assertRejectedPaths([
    'tests/example?.ts',
    'tests/example*.ts',
    'tests/example|.ts',
    'tests/example".ts',
    'tests/example<.ts',
    'tests/example>.ts',
    'tests/example:stream',
    'tests\\example.ts',
    'tests/example\0.ts',
    'tests/example\n.ts',
  ]);
});

/**
 * Verify that Windows reserved device names are rejected.
 */
test('rejects Windows reserved device names', () => {
  assertRejectedPaths([
    'CON',
    'con.txt',
    'PRN',
    'AUX',
    'NUL',
    'COM1',
    'LPT1',
    'tests/COM9.txt',
    'tests/LPT9.ts',
    'tests/ConIn$',
    'tests/ConOut$',
  ]);
});

/**
 * Verify that ambiguous whitespace and trailing periods are rejected.
 */
test('rejects ambiguous filename endings', () => {
  assertRejectedPaths([
    ' tests/example.ts',
    'tests /example.ts',
    'tests/example.ts ',
    'tests/example.ts.',
    'tests./example.ts',
  ]);
});

/**
 * Verify that generators cannot target version-control metadata.
 */
test('rejects protected version-control directories', () => {
  assertRejectedPaths([
    '.git/config',
    '.git/hooks/example',
    '.GIT/config',
    '.hg/store/example',
    '.svn/example',
    'packages/api/.git/config',
  ]);
});