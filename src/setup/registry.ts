import { adapters } from '../adapters/registry.ts';
import type {
  GeneratorRegistry,
  SetupGenerator,
} from './types.ts';

// Obtain supported languages from the existing analyzer registry.
// This prevents the two registries from maintaining separate lists.
const supportedLanguages = new Set(
  adapters.map(adapter => normalize(adapter.name)),
);

/**
 * Normalize identifiers and language names for consistent lookup.
 */
function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Validate generator definitions before making them available.
 *
 * Invalid or conflicting registrations are rejected immediately.
 */
function validateGenerators(
  generators: readonly SetupGenerator[],
): void {
  const identifiers = new Set<string>();

  for (const generator of generators) {
    // Require consistent, portable generator identifiers.
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(generator.id)) {
      throw new Error(
        `Invalid generator identifier: ${generator.id}`,
      );
    }

    // Every generator must have a unique identifier.
    if (identifiers.has(generator.id)) {
      throw new Error(
        `Duplicate generator identifier: ${generator.id}`,
      );
    }

    identifiers.add(generator.id);

    // Require a meaningful testing framework name.
    if (!generator.framework.trim()) {
      throw new Error(
        `Generator ${generator.id} requires a framework name.`,
      );
    }

    // Every generator must support at least one language.
    if (!generator.languages.length) {
      throw new Error(
        `Generator ${generator.id} requires a supported language.`,
      );
    }

    const languages = new Set<string>();

    for (const language of generator.languages) {
      const normalized = normalize(language);

      // Reject languages unknown to the repository analyzer.
      if (!supportedLanguages.has(normalized)) {
        throw new Error(
          `Unsupported language in ${generator.id}: ${language}`,
        );
      }

      // Reject duplicate language registrations in one generator.
      if (languages.has(normalized)) {
        throw new Error(
          `Duplicate language in ${generator.id}: ${language}`,
        );
      }

      languages.add(normalized);
    }
  }
}

/**
 * Create a validated registry of infrastructure generators.
 *
 * Registration and lookup do not execute generators, install
 * dependencies, or modify target files.
 *
 * Multiple generators may support the same language, allowing
 * users to choose between compatible testing frameworks later.
 */
export function createGeneratorRegistry(
  entries: readonly SetupGenerator[],
): GeneratorRegistry {
  validateGenerators(entries);

  // Copy and freeze the collection to prevent registration changes.
  const generators = Object.freeze([...entries]);

  return {
    generators,

    findById(id: string): SetupGenerator | undefined {
      const identifier = normalize(id);

      return generators.find(
        generator => generator.id === identifier,
      );
    },

    findByLanguage(language: string): readonly SetupGenerator[] {
      const name = normalize(language);

      return generators.filter(generator =>
        generator.languages.some(
          supported => normalize(supported) === name,
        ),
      );
    },
  };
}