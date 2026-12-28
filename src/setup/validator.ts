// Reject invalid characters to keep generated paths portable.
const invalidCharacters = /[<>:"\\|?*\x00-\x1f\x7f]/;

// Windows reserves these names even when an extension is present.
const reservedDeviceNames = /^(con|prn|aux|nul|conin\$|conout\$)$/i;
const reservedPortNames = /^(com|lpt)[0-9¹²³]$/i;

// Prevent generators from targeting version-control metadata.
const protectedDirectories = new Set([
  '.git',
  '.hg',
  '.svn',
]);

/**
 * Validate a repository-relative path proposed by a setup generator.
 *
 * Paths must use forward slashes and remain portable across Windows,
 * Linux, and macOS.
 *
 * This function performs lexical validation only. Filesystem checks,
 * symbolic link protection, and conflict detection are handled separately.
 *
 * @param path - The proposed repository-relative file path.
 * @throws Error when the path is unsafe or unsupported.
 */
export function assertSafeRelativePath(path: string): void {
  const components = path.split('/');

  for (const component of components) {
    // Reject absolute paths, empty components, and directory traversal.
    if (
      !component ||
      component === '.' ||
      component === '..'
    ) {
      throwUnsafePath(path);
    }

    // Reject drive prefixes, control characters, backslashes,
    // and other unsupported filename characters.
    if (invalidCharacters.test(component)) {
      throwUnsafePath(path);
    }

    // Reject ambiguous filenames that Windows may normalize differently.
    if (
      component.trim() !== component ||
      component.endsWith('.')
    ) {
      throwUnsafePath(path);
    }

    // Device names remain reserved when followed by a file extension.
    const baseName = component.split('.')[0].trimEnd();

    if (
      reservedDeviceNames.test(baseName) ||
      reservedPortNames.test(baseName)
    ) {
      throwUnsafePath(path);
    }

    // Protect version-control directories regardless of capitalization.
    if (protectedDirectories.has(component.toLowerCase())) {
      throwUnsafePath(path);
    }
  }
}

/**
 * Report an invalid generated path without modifying the filesystem.
 */
function throwUnsafePath(path: string): never {
  throw new Error(
    `Unsafe generated file path: ${JSON.stringify(path)}`,
  );
}