import type { ProjectFinding } from '../types.ts';

/**
 * A file proposed by an infrastructure generator.
 *
 * The path is relative to the selected project scope, rather than
 * necessarily being relative to the entire repository.
 */
export interface GeneratedFile {
  readonly path: string;
  readonly content: string;
  readonly description: string;
}

/**
 * A dependency recommended by an infrastructure generator.
 *
 * Dependencies are recommendations only. Generators must not install
 * packages or execute package manager commands.
 */
export interface DependencyRecommendation {
  readonly name: string;

  // Package ecosystem, such as npm, PyPI, Maven, or NuGet.
  readonly ecosystem: string;

  // True when the package is needed only during development or testing.
  readonly developmentOnly: boolean;

  readonly reason: string;
}

/**
 * Repository analysis information supplied to a generator.
 */
export interface GeneratorContext {
  readonly project: Readonly<ProjectFinding>;

  // The programming language selected for this generation request.
  readonly language: string;
}

/**
 * Infrastructure proposals returned by a generator.
 *
 * Returning this information does not modify the target repository.
 */
export interface GeneratorResult {
  readonly files: readonly GeneratedFile[];
  readonly dependencies: readonly DependencyRecommendation[];
  readonly nextSteps: readonly string[];
  readonly warnings: readonly string[];
}

/**
 * Common contract implemented by every testing infrastructure generator.
 *
 * A generator may support multiple languages when they share a testing
 * ecosystem, such as JavaScript and TypeScript using Vitest.
 */
export interface SetupGenerator {
  readonly id: string;
  readonly framework: string;
  readonly languages: readonly string[];

  /**
   * Generate infrastructure proposals without modifying the filesystem.
   */
  generate(context: GeneratorContext): GeneratorResult;
}

/**
 * Lookup interface for registered infrastructure generators.
 */
export interface GeneratorRegistry {
  readonly generators: readonly SetupGenerator[];

  /**
   * Find a generator by its unique identifier.
   */
  findById(id: string): SetupGenerator | undefined;

  /**
   * Find every generator supporting the selected programming language.
   */
  findByLanguage(language: string): readonly SetupGenerator[];
}

/**
 * A generated file with a repository-relative destination.
 *
 * Unlike GeneratedFile, this path includes the project scope.
 */
export interface PlannedFile {
  readonly path: string;
  readonly content: string;
  readonly description: string;
}

/**
 * The result of infrastructure planning for one generator and scope.
 */
export interface InfrastructureProposal {
  readonly directory: string;
  readonly languages: readonly string[];

  // Optional when no compatible generator is available.
  readonly generatorId?: string;
  readonly framework?: string;
  readonly selectedLanguage?: string;

  readonly status: 'proposed' | 'skipped' | 'unsupported';

  readonly files: readonly PlannedFile[];
  readonly dependencies: readonly DependencyRecommendation[];
  readonly nextSteps: readonly string[];
  readonly warnings: readonly string[];
}

/**
 * Complete infrastructure planning report for a repository.
 *
 * The complete flag describes the underlying repository analysis,
 * not whether every language has a supported generator.
 */
export interface InfrastructurePlan {
  readonly root: string;
  readonly complete: boolean;
  readonly proposals: readonly InfrastructureProposal[];
  readonly warnings: readonly string[];
}

/**
 * Optional filters controlling infrastructure planning.
 */
export interface InfrastructurePlanOptions {
  readonly language?: string;
}