import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  type Stats,
} from 'node:fs';

import {
  isAbsolute,
  join,
  resolve,
} from 'node:path';

import type {
  InfrastructurePlan,
  PlannedFile,
} from './types.ts';

import { assertSafeRelativePath } from './validator.ts';

/**
 * Possible filesystem states for a proposed file.
 */
export type FileInspectionStatus =
  | 'create'
  | 'unchanged'
  | 'conflict'
  | 'unsafe';

/**
 * Filesystem inspection results for an individual proposed file.
 */
export interface FileInspection {
  readonly path: string;
  readonly status: FileInspectionStatus;
  readonly reason: string;
}

/**
 * Read-only filesystem inspection results for an infrastructure plan.
 */
export interface InfrastructureInspection {
  readonly root: string;
  readonly complete: boolean;
  readonly canApply: boolean;
  readonly files: readonly FileInspection[];
  readonly warnings: readonly string[];
}

// Generated infrastructure files should be small.
const maxComparisonBytes = 1024 * 1024;

/**
 * Normalize filenames for portable collision detection.
 */
function normalizeName(name: string): string {
  return name.normalize('NFC').toLowerCase();
}

/**
 * Create an inspection result without modifying the filesystem.
 */
function result(
  file: PlannedFile,
  status: FileInspectionStatus,
  reason: string,
): FileInspection {
  return {
    path: file.path,
    status,
    reason,
  };
}

/**
 * Verify that two filesystem observations describe the same file.
 */
function sameFile(first: Stats, second: Stats): boolean {
  return (
    first.isFile() &&
    second.isFile() &&
    first.dev === second.dev &&
    first.ino === second.ino &&
    first.size === second.size &&
    first.mtimeMs === second.mtimeMs &&
    first.ctimeMs === second.ctimeMs
  );
}

/**
 * Compare an existing regular file against the proposed contents.
 *
 * Reading is bounded to prevent unexpected large-file consumption.
 * File identity is checked before and after reading.
 */
function compareExistingFile(
  file: PlannedFile,
  destination: string,
  observed: Stats,
): FileInspection {
  const expected = Buffer.from(file.content, 'utf8');

  // Different file sizes cannot contain identical bytes.
  if (observed.size !== expected.length) {
    return result(
      file,
      'conflict',
      'An existing file contains different contents.',
    );
  }

  if (expected.length > maxComparisonBytes) {
    return result(
      file,
      'unsafe',
      'The file exceeds the safe comparison size limit.',
    );
  }

  // Use additional link and blocking protections where available.
  let flags = constants.O_RDONLY;

  if (process.platform !== 'win32') {
    flags |= constants.O_NOFOLLOW ?? 0;
    flags |= constants.O_NONBLOCK ?? 0;
  }

  const descriptor = openSync(destination, flags);

  try {
    const before = fstatSync(descriptor);

    if (!sameFile(observed, before)) {
      return result(
        file,
        'unsafe',
        'The file changed before it could be inspected.',
      );
    }

    // One additional byte allows unexpected growth to be detected.
    const buffer = Buffer.alloc(expected.length + 1);

    let bytesRead = 0;

    while (bytesRead < buffer.length) {
      const count = readSync(
        descriptor,
        buffer,
        bytesRead,
        buffer.length - bytesRead,
        bytesRead,
      );

      if (count === 0) {
        break;
      }

      bytesRead += count;
    }

    const after = fstatSync(descriptor);

    if (!sameFile(before, after)) {
      return result(
        file,
        'unsafe',
        'The file changed during inspection.',
      );
    }

    if (
      bytesRead === expected.length &&
      buffer.subarray(0, bytesRead).equals(expected)
    ) {
      return result(
        file,
        'unchanged',
        'An identical file already exists.',
      );
    }

    return result(
      file,
      'conflict',
      'An existing file contains different contents.',
    );
  } finally {
    closeSync(descriptor);
  }
}

/**
 * Inspect every component of a proposed repository-relative path.
 *
 * Existing symbolic links, directory junctions, ambiguous filenames,
 * and incompatible filesystem entries are rejected.
 */
export function inspectFile(
  root: string,
  file: PlannedFile,
): FileInspection {
  try {
    assertSafeRoot(root);
    assertSafeRelativePath(file.path);

    const components = file.path.split('/');

    let parent = root;

    for (let index = 0; index < components.length; index++) {
      const component = components[index];
      const destination = join(parent, component);
      const isTarget = index === components.length - 1;

      // Inspect actual directory entries to detect filename aliases
      // and collisions on case-insensitive filesystems.
      const entries = readdirSync(parent);

      const collisions = entries.filter(
        (entry) =>
          normalizeName(entry) === normalizeName(component) &&
          entry !== component,
      );

      if (collisions.length > 0) {
        return result(
          file,
          'conflict',
          'The path has a case or Unicode filename collision.',
        );
      }

      const exactMatch = entries.includes(component);

      const entry = lstatSync(destination, {
        throwIfNoEntry: false,
      });

      if (!entry) {
        if (exactMatch) {
          return result(
            file,
            'unsafe',
            'A filesystem entry changed during inspection.',
          );
        }

        // A missing component means the remaining destination
        // does not currently exist.
        return result(
          file,
          'create',
          'The proposed destination does not exist.',
        );
      }

      // Reject filesystem aliases that resolve without an exact
      // directory entry, including potential Windows short names.
      if (!exactMatch) {
        return result(
          file,
          'unsafe',
          'The path resolves through an ambiguous filename alias.',
        );
      }

      if (entry.isSymbolicLink()) {
        return result(
          file,
          'unsafe',
          'The path contains a symbolic link or directory junction.',
        );
      }

      // Verify that the existing entry resolves to its expected path.
      if (realpathSync(destination) !== destination) {
        return result(
          file,
          'unsafe',
          'The path resolves to an unexpected filesystem location.',
        );
      }

      if (isTarget) {
        if (!entry.isFile()) {
          return result(
            file,
            'conflict',
            'The destination exists and is not a regular file.',
          );
        }

        return compareExistingFile(file, destination, entry);
      }

      if (!entry.isDirectory()) {
        return result(
          file,
          'conflict',
          'A parent path exists and is not a directory.',
        );
      }

      parent = destination;
    }

    return result(
      file,
      'unsafe',
      'The destination could not be verified.',
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    return result(
      file,
      'unsafe',
      `Filesystem inspection failed: ${message}`,
    );
  }
}

/**
 * Verify that a plan targets an existing canonical directory.
 */
function assertSafeRoot(root: string): void {
  if (!isAbsolute(root)) {
    throw new Error('The repository root must be an absolute path.');
  }

  const entry = lstatSync(root);

  if (entry.isSymbolicLink() || !entry.isDirectory()) {
    throw new Error('The repository root is not a regular directory.');
  }

  if (realpathSync(root) !== resolve(root)) {
    throw new Error('The repository root is not a canonical path.');
  }
}

/**
 * Inspect an infrastructure plan without creating or modifying files.
 *
 * Any conflicting or unsafe file prevents application of the plan.
 * This inspection describes the current filesystem state and must
 * be repeated before file creation.
 */
export function inspectInfrastructurePlan(
  plan: InfrastructurePlan,
): InfrastructureInspection {
  const files = plan.proposals.flatMap(
    (proposal) => proposal.files,
  );

  const warnings = [...plan.warnings];

  if (!plan.complete) {
    warnings.push(
      'Filesystem inspection requires complete repository analysis.',
    );

    return {
      root: plan.root,
      complete: false,
      canApply: false,
      files: files.map((file) =>
        result(file, 'unsafe', 'Repository analysis is incomplete.'),
      ),
      warnings,
    };
  }

  try {
    assertSafeRoot(plan.root);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    warnings.push(message);

    return {
      root: plan.root,
      complete: false,
      canApply: false,
      files: files.map((file) =>
        result(file, 'unsafe', message),
      ),
      warnings,
    };
  }

  const inspected = files.map(
    (file) => inspectFile(plan.root, file),
  );

  const complete = inspected.every(
    (file) => file.status !== 'unsafe',
  );

  const canApply = complete && inspected.every(
    (file) =>
      file.status === 'create' ||
      file.status === 'unchanged',
  );

  return {
    root: plan.root,
    complete,
    canApply,
    files: inspected,
    warnings,
  };
}