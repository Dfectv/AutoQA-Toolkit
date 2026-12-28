import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { adapters } from './adapters/registry.ts';

import type {
  Analysis,
  Evidence,
  LanguageFinding,
  ProjectFinding,
  SetupPlan,
} from './types.ts';

// Skip conventional dependency, build, cache and version-control folders.
const ignored = new Set([
  '.git', '.hg', '.svn', 'node_modules', 'vendor', 'dist',
  'build', 'target', 'bin', 'obj', 'coverage', '.next', '.nuxt',
  '.venv', 'venv', '__pycache__', '.gradle', '.dart_tool',
  '.build', '.idea', '.pytest_cache', '.autoqa',
  'playwright-report', 'test-results',
]);

// Build manifests that also establish independent project scopes.
const boundaryPatterns = [
  /^(?:package\.json|pyproject\.toml|requirements(?:-[\w-]+)?\.txt)$/i,
  /^(?:setup\.py|setup\.cfg|Pipfile|pom\.xml)$/i,
  /^(?:build|settings)\.gradle(?:\.kts)?$/i,
  /^.*\.csproj$/i,
  /^(?:CMakeLists\.txt|Makefile|Cargo\.toml|go\.mod)$/i,
  /^(?:composer\.json|Package\.swift|Gemfile|.*\.gemspec|pubspec\.yaml)$/i,
];

// Other build files supply evidence without creating a new scope.
const buildPatterns = [
  ...boundaryPatterns,
  /^tsconfig(?:\.[\w-]+)?\.json$/i,
  /^.*\.slnx?$/i,
  /^go\.work$/i,
];

// Limit the amount of filesystem data and evidence processed per scan.
const MAX_FILES = 100_000;
const MAX_CONTENT_BYTES = 512 * 1024;
const MAX_EVIDENCE = 12;

interface ScannedFile {
  path: string;
  name: string;
  dir: string;
}

// Use forward slashes in reports on every operating system.
const portable = (path: string) => path.split(sep).join('/');

const evidence = (
  file: ScannedFile,
  kind: Evidence['kind'],
): Evidence => ({ path: portable(file.path), kind });

/**
 * Inspect repository structure without executing or modifying target files.
 */
export async function analyzeProject(input: string): Promise<Analysis> {
  const root = await realpath(resolve(input));

  if (!(await lstat(root)).isDirectory()) {
    throw new Error('Project path must be a directory.');
  }

  const warnings: string[] = [];
  const files: ScannedFile[] = [];
  const stack = ['.'];
  let complete = true;

  // Traverse directories iteratively and skip symbolic links.
  while (stack.length && files.length < MAX_FILES) {
    const dir = stack.pop()!;

    try {
      const entries = await readdir(join(root, dir), {
        withFileTypes: true,
      });

      entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));

      for (const entry of entries) {
        if (files.length >= MAX_FILES) {
          complete = false;
          break;
        }

        if (entry.isSymbolicLink()) continue;

        const path = join(dir, entry.name);

        if (entry.isDirectory()) {
          if (!ignored.has(entry.name.toLowerCase())) {
            stack.push(path);
          }
        } else if (entry.isFile()) {
          files.push({ path, name: entry.name, dir });
        }
      }
    } catch (error) {
      complete = false;

      const code = (error as NodeJS.ErrnoException).code ?? 'unknown error';

      warnings.push(`Cannot scan ${portable(dir)}: ${code}`);
    }
  }

  if (stack.length || files.length >= MAX_FILES) {
    complete = false;

    const limit = MAX_FILES.toLocaleString('en-US');

    warnings.push(`File scan stopped at the ${limit} file safety limit.`);
  }

  files.sort((a, b) => a.path.localeCompare(b.path, 'en'));

  // Assign each file to its nearest ancestor with a project manifest.
  const boundaries = new Set([
    '.',
    ...files
      .filter(f => boundaryPatterns.some(p => p.test(f.name)))
      .map(f => f.dir),
  ]);

  const groups = new Map<string, ScannedFile[]>();

  const groupFor = (file: ScannedFile) => {
    let dir = file.dir;

    while (!boundaries.has(dir) && dir !== '.') {
      dir = dirname(dir);
    }

    return dir;
  };

  for (const file of files) {
    const scope = groupFor(file);

    if (!groups.has(scope)) groups.set(scope, []);

    groups.get(scope)!.push(file);
  }

  // Cache selected file contents so shared framework rules do not
  // reread them. A null value indicates incomplete inspection.
  const contentCache = new Map<string, string | null>();

  const getContent = async (file: ScannedFile): Promise<string | null> => {
    if (contentCache.has(file.path)) {
      return contentCache.get(file.path)!;
    }

    let result: string | null = null;

    try {
      const stat = await lstat(join(root, file.path));

      if (stat.isSymbolicLink() || !stat.isFile()) {
        throw new Error('Not a regular file');
      }

      if (stat.size > MAX_CONTENT_BYTES) {
        warnings.push(
          `Skipped framework inspection of large file: ${portable(file.path)}`,
        );

        complete = false;
      } else {
        result = await readFile(join(root, file.path), 'utf8');
      }
    } catch (error) {
      complete = false;

      const code = (error as NodeJS.ErrnoException).code ?? 'unknown error';

      warnings.push(`Cannot inspect ${portable(file.path)}: ${code}`);
    }

    contentCache.set(file.path, result);

    return result;
  };

  // Evaluate language and framework rules independently in each project.
  const projects: ProjectFinding[] = [];

  for (const [dir, group] of groups) {
    const languages: LanguageFinding[] = [];
    const gradleScript = /^(?:build|settings)\.gradle\.kts$/i;

    const hasTS = group.some(f =>
      /\.(?:ts|tsx|mts|cts)$/i.test(f.name) ||
      /^tsconfig(?:\.[\w-]+)?\.json$/i.test(f.name),
    );

    const hasKotlin = group.some(f =>
      /\.(?:kt|kts)$/i.test(f.name) && !gradleScript.test(f.name),
    );

    for (const adapter of adapters) {
      // Keep configuration files available for framework detection.
      // AutoQA's Vitest configuration must not introduce JavaScript
      // into TypeScript projects. Kotlin build scripts are similarly
      // excluded from application source detection.
      const source = group.filter(f =>
        adapter.extensions.includes(extname(f.name).toLowerCase()) &&
        !(adapter.name === 'JavaScript' &&
          f.name.toLowerCase() === 'vitest.config.autoqa.mjs') &&
        !(adapter.name === 'Kotlin' && gradleScript.test(f.name)),
      );

      // Shared JS/JVM manifests should not imply an extra language alone.
      const manifests = group.filter(f =>
        adapter.manifests.test(f.name) &&
        !(adapter.name === 'JavaScript' && hasTS && !source.length) &&
        !(adapter.name === 'Java' && hasKotlin && !source.length),
      );

      if (!source.length && !manifests.length) continue;

      // Record configuration and dependency evidence for each framework.
      const frameworks: LanguageFinding['frameworks'] = [];

      for (const rule of adapter.frameworks) {
        const signals: Evidence[] = [];

        for (const file of group) {
          if (rule.files?.test(file.name)) {
            signals.push(evidence(file, 'configuration'));
          }

          if (rule.manifest?.test(file.name) && rule.content) {
            const content = await getContent(file);

            if (content !== null && rule.content.test(content)) {
              signals.push(evidence(file, 'dependency'));
            }
          }
        }

        if (signals.length) {
          frameworks.push({
            name: rule.name,
            evidence: signals.slice(0, MAX_EVIDENCE),
          });
        }
      }

      languages.push({
        language: adapter.name,
        evidence: [
          ...manifests.map(f => evidence(f, 'manifest')),
          ...source.map(f => evidence(f, 'source')),
        ].slice(0, MAX_EVIDENCE),
        sourceCount: source.length,
        frameworks,
      });
    }

    const buildFiles = group
      .filter(f => buildPatterns.some(p => p.test(f.name)))
      .map(f => portable(f.path));

    if (languages.length || buildFiles.length) {
      projects.push({
        directory: portable(dir),
        buildFiles,
        languages,
      });
    }
  }

  // Return deterministic project ordering, with the repository root first.
  projects.sort((a, b) =>
    a.directory === '.' ? -1 :
      b.directory === '.' ? 1 : a.directory.localeCompare(b.directory, 'en'),
  );

  return {
    root,
    projects,
    scannedFiles: files.length,
    warnings,
    complete,
  };
}

/**
 * Recommend next steps without installing frameworks or creating files.
 */
export function createSetupPlan(analysis: Analysis): SetupPlan[] {
  return analysis.projects.flatMap(project =>
    project.languages.map(finding => {
      const adapter = adapters.find(
        a => a.name === finding.language,
      )!;

      const detectedFrameworks = finding.frameworks.map(f => f.name);
      const hasFramework = detectedFrameworks.length > 0;

      // Prefer existing configurations over competing framework suggestions.
      return {
        directory: project.directory,
        language: finding.language,
        detectedFrameworks,
        recommendedFrameworks: hasFramework ? [] : adapter.recommended,
        action: hasFramework ? 'inspect-existing' : 'consider-setup',
        nextStep: hasFramework
          ? 'Review and preserve existing framework configuration; ' +
            'verify its runnable test commands.'
          : adapter.setup,
      };
    }),
  );
}