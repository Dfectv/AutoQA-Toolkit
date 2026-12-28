import { adapters } from '../adapters/registry.ts';
import {
  builtInGeneratorRegistry,
} from './generators/index.ts';
import { assertSafeRelativePath } from './validator.ts';
import type { Analysis, ProjectFinding } from '../types.ts';
import type {
  GeneratorRegistry,
  InfrastructurePlan,
  InfrastructurePlanOptions,
  InfrastructureProposal,
  SetupGenerator,
} from './types.ts';

/**
 * Tracks generated paths to prevent duplicate files and conflicts
 * between proposed files and their parent directories.
 */
interface PathClaims {
  files: Set<string>;
  directories: Set<string>;
}

/**
 * Groups languages sharing one generator within a project scope.
 */
interface GeneratorGroup {
  generator: SetupGenerator;
  languages: string[];
}

/**
 * Normalize language names for reliable comparisons.
 */
function normalize(language: string): string {
  return language.trim().toLowerCase();
}

/**
 * Normalize paths conservatively for cross-platform conflict checking.
 *
 * Case differences and equivalent Unicode representations are treated
 * as potential conflicts, even on case-sensitive filesystems.
 */
function pathKey(path: string): string {
  return path.normalize('NFC').toLowerCase();
}

/**
 * Validate an explicitly requested programming language.
 */
function validateLanguage(language?: string): string | undefined {
  if (language === undefined) {
    return undefined;
  }

  const normalized = normalize(language);

  const supported = adapters.some(
    adapter => normalize(adapter.name) === normalized,
  );

  if (!supported) {
    throw new Error(`Unknown language: ${language}`);
  }

  return normalized;
}

/**
 * Validate project scopes before generating any infrastructure.
 */
function collectScopes(
  projects: readonly ProjectFinding[],
): Set<string> {
  const scopes = new Set<string>();

  for (const project of projects) {
    if (project.directory !== '.') {
      assertSafeRelativePath(project.directory);
    }

    const key = pathKey(project.directory);

    if (scopes.has(key)) {
      throw new Error(
        `Conflicting project scope: ${project.directory}`,
      );
    }

    scopes.add(key);
  }

  return scopes;
}

/**
 * Confirm that a proposed file remains within its selected project
 * instead of entering a different nested project scope.
 */
function assertWithinScope(
  path: string,
  directory: string,
  scopes: ReadonlySet<string>,
): void {
  let owner = '.';
  let candidate = '';

  // The deepest matching project directory owns the proposed path.
  for (const component of pathKey(path).split('/')) {
    candidate = candidate
      ? `${candidate}/${component}`
      : component;

    if (scopes.has(candidate)) {
      owner = candidate;
    }
  }

  if (owner !== pathKey(directory)) {
    throw new Error(
      `Proposed path is outside project scope: ${path}`,
    );
  }
}

/**
 * Register a proposed file path and reject collisions.
 *
 * This detects both duplicate files and incompatible proposals where
 * one file would need to serve as another file's parent directory.
 */
function claimPath(path: string, claims: PathClaims): void {
  const key = pathKey(path);

  if (
    claims.files.has(key) ||
    claims.directories.has(key)
  ) {
    throw new Error(`Conflicting proposed path: ${path}`);
  }

  const components = key.split('/');
  const parents: string[] = [];

  // Build and validate each required parent directory.
  for (let index = 1; index < components.length; index++) {
    const parent = components.slice(0, index).join('/');

    if (claims.files.has(parent)) {
      throw new Error(`Conflicting proposed path: ${path}`);
    }

    parents.push(parent);
  }

  // Update the path claims only after all checks succeed.
  for (const parent of parents) {
    claims.directories.add(parent);
  }

  claims.files.add(key);
}

/**
 * Describe a language for which generation was skipped or unsupported.
 */
function emptyProposal(
  directory: string,
  language: string,
  status: 'skipped' | 'unsupported',
  reason: string,
): InfrastructureProposal {
  return {
    directory,
    languages: [language],
    status,
    files: [],
    dependencies: [],
    nextSteps: [],
    warnings: [reason],
  };
}

/**
 * Select a template language when multiple languages share a generator.
 *
 * TypeScript is preferred for mixed JavaScript and TypeScript projects.
 * Explicit language filtering occurs before this selection.
 */
function selectLanguage(languages: readonly string[]): string {
  return languages.find(
    language => normalize(language) === 'typescript',
  ) ?? languages[0];
}

/**
 * Generate proposals for one project scope and generator group.
 */
function buildProposal(
  project: ProjectFinding,
  group: GeneratorGroup,
  scopes: ReadonlySet<string>,
  claims: PathClaims,
): InfrastructureProposal {
  const language = selectLanguage(group.languages);

  const result = group.generator.generate({
    project,
    language,
  });

  const files = result.files.map(file => {
    // Validate generator-controlled paths before adding the project scope.
    assertSafeRelativePath(file.path);

    const path = project.directory === '.'
      ? file.path
      : `${project.directory}/${file.path}`;

    // Validate the resulting repository-relative destination.
    assertSafeRelativePath(path);
    assertWithinScope(path, project.directory, scopes);
    claimPath(path, claims);

    return {
      ...file,
      path,
    };
  });

  return {
    directory: project.directory,
    languages: group.languages,
    generatorId: group.generator.id,
    framework: group.generator.framework,
    selectedLanguage: language,
    status: files.length ? 'proposed' : 'skipped',
    files,
    dependencies: result.dependencies,
    nextSteps: result.nextSteps,
    warnings: result.warnings,
  };
}

/**
 * Convert repository analysis into a read-only infrastructure plan.
 *
 * Generators are grouped by project scope and identifier so shared
 * language ecosystems do not produce duplicate configurations.
 *
 * Incomplete analysis, unsafe paths, and conflicting proposals must
 * never proceed to infrastructure execution.
 */
export function createInfrastructurePlan(
  analysis: Analysis,
  options: InfrastructurePlanOptions = {},
  registry: GeneratorRegistry = builtInGeneratorRegistry,
): InfrastructurePlan {
  const selected = validateLanguage(options.language);

  const warnings = [...analysis.warnings];
  const proposals: InfrastructureProposal[] = [];

  // Refuse to plan infrastructure when repository inspection was incomplete.
  if (!analysis.complete) {
    warnings.push(
      'Infrastructure planning blocked by incomplete repository analysis.',
    );

    return {
      root: analysis.root,
      complete: false,
      proposals,
      warnings,
    };
  }

  const scopes = collectScopes(analysis.projects);

  const claims: PathClaims = {
    files: new Set(),
    directories: new Set(),
  };

  for (const project of analysis.projects) {
    const groups = new Map<string, GeneratorGroup>();

    for (const finding of project.languages) {
      const language = finding.language;

      // Apply the optional language filter.
      if (
        selected !== undefined &&
        normalize(language) !== selected
      ) {
        continue;
      }

      const generators = registry.findByLanguage(language);

      // Report recognized languages that lack infrastructure generators.
      if (!generators.length) {
        proposals.push(emptyProposal(
          project.directory,
          language,
          'unsupported',
          `No infrastructure generator available for ${language}.`,
        ));

        continue;
      }

      // Do not silently select between competing framework generators.
      if (generators.length > 1) {
        const names = generators.map(
          generator => generator.framework,
        );

        proposals.push(emptyProposal(
          project.directory,
          language,
          'skipped',
          `Multiple generators available: ${names.join(', ')}.`,
        ));

        continue;
      }

      const generator = generators[0];
      const existing = groups.get(generator.id);

      // Group languages using the same generator within this scope.
      if (existing) {
        existing.languages.push(language);
      } else {
        groups.set(generator.id, {
          generator,
          languages: [language],
        });
      }
    }

    // Generate one proposal per framework group.
    for (const group of groups.values()) {
      proposals.push(
        buildProposal(project, group, scopes, claims),
      );
    }
  }

  // Explain why an explicitly selected language produced no proposals.
  if (selected !== undefined && !proposals.length) {
    warnings.push(
      `Requested language was not detected: ${options.language}.`,
    );
  }

  return {
    root: analysis.root,
    complete: true,
    proposals,
    warnings,
  };
}