import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGeneratorRegistry } from '../src/setup/registry.ts';
import type { SetupGenerator } from '../src/setup/types.ts';

/**
 * Create a mock generator for independent registry testing.
 */
function createMockGenerator(
  id: string,
  languages: readonly string[],
  framework = id,
): SetupGenerator {
  return {
    id,
    framework,
    languages,

    generate() {
      return {
        files: [],
        dependencies: [],
        nextSteps: [],
        warnings: [],
      };
    },
  };
}

// Reusable mock generators representing our initial target languages.
const vitest = createMockGenerator(
  'vitest',
  ['JavaScript', 'TypeScript'],
  'Vitest',
);

const pytest = createMockGenerator(
  'pytest',
  ['Python'],
  'pytest',
);

/**
 * Verify that generators retain their registration order.
 */
test('registry lists all registered generators', () => {
  const registry = createGeneratorRegistry([vitest, pytest]);

  assert.deepEqual(
    registry.generators.map(generator => generator.id),
    ['vitest', 'pytest'],
  );
});

/**
 * Verify that lookups ignore case and surrounding whitespace.
 */
test('registry normalizes lookup values', () => {
  const registry = createGeneratorRegistry([vitest, pytest]);

  assert.equal(registry.findById(' VITEST '), vitest);

  assert.deepEqual(
    registry.findByLanguage(' python '),
    [pytest],
  );
});

/**
 * Verify that a single generator can support multiple languages.
 */
test('registry supports shared language generators', () => {
  const registry = createGeneratorRegistry([vitest, pytest]);

  assert.deepEqual(
    registry.findByLanguage('JavaScript'),
    [vitest],
  );

  assert.deepEqual(
    registry.findByLanguage('TypeScript'),
    [vitest],
  );
});

/**
 * Verify that unknown lookups return no matching generators.
 */
test('registry handles unknown identifiers and languages', () => {
  const registry = createGeneratorRegistry([vitest, pytest]);

  assert.equal(registry.findById('unknown'), undefined);

  assert.deepEqual(
    registry.findByLanguage('UnknownLanguage'),
    [],
  );

  // Rust is a recognized language but has no generator registered yet.
  assert.deepEqual(registry.findByLanguage('Rust'), []);
});

/**
 * Verify that multiple frameworks can support one language.
 */
test('registry supports alternative testing frameworks', () => {
  const jest = createMockGenerator(
    'jest',
    ['JavaScript'],
    'Jest',
  );

  const registry = createGeneratorRegistry([vitest, jest]);

  assert.deepEqual(
    registry.findByLanguage('JavaScript'),
    [vitest, jest],
  );
});

/**
 * Prevent ambiguous generator identifier lookups.
 */
test('registry rejects duplicate generator identifiers', () => {
  assert.throws(
    () => createGeneratorRegistry([vitest, vitest]),
    /Duplicate generator identifier/,
  );
});

/**
 * Require consistent generator identifier formatting.
 */
test('registry rejects invalid generator identifiers', () => {
  const identifiers = [
    '',
    'Vitest',
    'invalid identifier',
    '../generator',
    'generator_1',
  ];

  for (const id of identifiers) {
    const generator = createMockGenerator(id, ['Python']);

    assert.throws(
      () => createGeneratorRegistry([generator]),
      /Invalid generator identifier/,
    );
  }
});

/**
 * Require a framework name and at least one supported language.
 */
test('registry rejects incomplete generator definitions', () => {
  const missingFramework = createMockGenerator(
    'example',
    ['Python'],
    '',
  );

  const missingLanguages = createMockGenerator(
    'example',
    [],
  );

  assert.throws(
    () => createGeneratorRegistry([missingFramework]),
    /requires a framework name/,
  );

  assert.throws(
    () => createGeneratorRegistry([missingLanguages]),
    /requires a supported language/,
  );
});

/**
 * Reject unknown languages and repeated language declarations.
 */
test('registry rejects invalid language declarations', () => {
  const unknown = createMockGenerator(
    'example',
    ['UnknownLanguage'],
  );

  const duplicate = createMockGenerator(
    'example',
    ['Python', ' python '],
  );

  assert.throws(
    () => createGeneratorRegistry([unknown]),
    /Unsupported language/,
  );

  assert.throws(
    () => createGeneratorRegistry([duplicate]),
    /Duplicate language/,
  );
});

/**
 * Ensure registration and lookup never execute generator functions.
 */
test('registry does not execute generators during lookup', () => {
  const generator: SetupGenerator = {
    ...vitest,

    generate() {
      throw new Error('Generator must not be executed.');
    },
  };

  const registry = createGeneratorRegistry([generator]);

  assert.equal(registry.findById('vitest'), generator);

  assert.deepEqual(
    registry.findByLanguage('JavaScript'),
    [generator],
  );
});