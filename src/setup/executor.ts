import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  writeFileSync,
} from 'node:fs';

import { join } from 'node:path';

import {
  inspectFile,
  inspectInfrastructurePlan,
} from './inspection.ts';

import type {
  InfrastructurePlan,
  PlannedFile,
} from './types.ts';

import { assertSafeRelativePath } from './validator.ts';

/**
 * Report completed work separately from any interrupted file.
 * Paths in this report are relative to the repository root.
 */
export interface SetupExecution {
  readonly status: 'applied' | 'unchanged' | 'blocked' | 'failed';
  readonly created: readonly string[];
  readonly directories: readonly string[];
  readonly unchanged: readonly string[];
  readonly errors: readonly string[];
  readonly interruptedFile?: string;
}

/**
 * Stop if a destination changes after the initial inspection.
 */
function requireMissingFile(root: string, file: PlannedFile): void {
  const current = inspectFile(root, file);

  if (current.status !== 'create') {
    throw new Error(`${file.path}: ${current.reason}`);
  }
}

/**
 * Create missing parents one level at a time. Recheck the full
 * destination before proceeding through each directory.
 */
function prepareParents(
  root: string,
  file: PlannedFile,
  directories: string[],
): void {
  const parts = file.path.split('/');
  parts.pop();

  let relative = '';

  for (const part of parts) {
    relative = relative ? `${relative}/${part}` : part;

    requireMissingFile(root, file);

    const directory = join(root, relative);
    const entry = lstatSync(directory, {
      throwIfNoEntry: false,
    });

    if (entry) {
      if (entry.isSymbolicLink() || !entry.isDirectory()) {
        throw new Error(`Unsafe parent directory: ${relative}`);
      }

      continue;
    }

    mkdirSync(directory);
    directories.push(relative);
  }
}

/**
 * Apply a fresh plan produced by the infrastructure planner.
 * The CLI must call this function only for an explicit --apply.
 */
export function applyInfrastructurePlan(
  plan: InfrastructurePlan,
): SetupExecution {
  const created: string[] = [];
  const directories: string[] = [];
  const unchanged: string[] = [];
  const errors: string[] = [];

  const report = { created, directories, unchanged, errors };
  const inspection = inspectInfrastructurePlan(plan);

  if (!inspection.canApply) {
    errors.push(...inspection.warnings);

    for (const file of inspection.files) {
      if (file.status === 'unsafe' || file.status === 'conflict') {
        errors.push(`${file.path}: ${file.reason}`);
      }
    }

    return { ...report, status: 'blocked' };
  }

  const pending: PlannedFile[] = [];
  let interruptedFile: string | undefined;

  try {
    // Validate all project scopes before making any changes.
    // A deleted project must not be recreated by the executor.
    for (const proposal of plan.proposals) {
      if (proposal.files.length === 0) {
        continue;
      }

      if (proposal.status !== 'proposed') {
        throw new Error('Unexpected files in a skipped proposal.');
      }

      const scope = proposal.directory;

      if (scope !== '.') {
        assertSafeRelativePath(scope);

        const entry = lstatSync(join(plan.root, scope));

        if (entry.isSymbolicLink() || !entry.isDirectory()) {
          throw new Error(`Invalid project directory: ${scope}`);
        }
      }

      for (const file of proposal.files) {
        if (scope !== '.' && !file.path.startsWith(`${scope}/`)) {
          throw new Error(`File outside project scope: ${file.path}`);
        }

        const current = inspectFile(plan.root, file);

        if (current.status === 'unchanged') {
          unchanged.push(file.path);
        } else if (current.status === 'create') {
          pending.push(file);
        } else {
          throw new Error(`${file.path}: ${current.reason}`);
        }
      }
    }

    for (const file of pending) {
      prepareParents(plan.root, file, directories);
      requireMissingFile(plan.root, file);

      // Exclusive creation fails if another file already exists.
      const destination = join(plan.root, file.path);
      const descriptor = openSync(destination, 'wx');

      interruptedFile = file.path;

      try {
        writeFileSync(descriptor, file.content, 'utf8');
      } finally {
        closeSync(descriptor);
      }

      created.push(file.path);
      interruptedFile = undefined;
    }

    return {
      ...report,
      status: created.length > 0 ? 'applied' : 'unchanged',
    };
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));

    return {
      ...report,
      status: 'failed',
      ...(interruptedFile === undefined ? {} : { interruptedFile }),
    };
  }
}