import { spawnSync } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { posix, win32 } from 'node:path';
import type {
  ToolDefinition,
  ToolProbeResult,
  VersionCheck,
} from './types.ts';

const VERSION_TIMEOUT_MS = 3_000;
const MAX_CAPTURE_BYTES = 32 * 1024;
const MAX_REPORT_CHARS = 4_096;

// Only consider conventional Windows executable and command shim types.
const WINDOWS_EXTENSIONS = ['.com', '.exe', '.bat', '.cmd'];

/** Read environment keys using Windows case-insensitive semantics. */
function envValue(
  env: NodeJS.ProcessEnv,
  name: string,
  platform: NodeJS.Platform,
): string | undefined {
  if (platform !== 'win32') return env[name];

  const key = Object.keys(env).find(
    item => item.toLowerCase() === name.toLowerCase(),
  );

  return key === undefined ? undefined : env[key];
}

/** Reject relative paths, including Windows current-drive paths. */
function fullyQualified(
  path: string,
  platform: NodeJS.Platform,
): boolean {
  if (platform === 'win32') {
    return /^(?:[a-z]:[\\/]|[\\/]{2})/i.test(path);
  }

  return posix.isAbsolute(path);
}

/** Build candidate paths without reading files or invoking a shell. */
export function candidatePaths(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string[] {
  // Registry commands are bare executable names, never paths or shell code.
  if (!/^[\w][\w.+-]*$/.test(command)) {
    throw new Error('Expected a bare executable name.');
  }

  const windows = platform === 'win32';
  const pathApi = windows ? win32 : posix;
  const path = envValue(env, 'PATH', platform) ?? '';
  const entries = path.split(pathApi.delimiter);
  const pathExt = envValue(env, 'PATHEXT', platform);

  const extensions = windows
    ? (pathExt || WINDOWS_EXTENSIONS.join(';'))
      .split(';')
      .map(ext => ext.trim().toLowerCase())
      .filter(ext => WINDOWS_EXTENSIONS.includes(ext))
    : [''];

  // Do not implicitly search the current directory or relative PATH entries.
  const candidates = entries.flatMap(entry => {
    const directory = windows ? entry.replace(/^"(.*)"$/, '$1') : entry;

    if (!fullyQualified(directory, platform)) return [];

    return extensions.map(ext => pathApi.join(directory, command + ext));
  });

  return [...new Set(candidates)];
}

/** Find the first matching regular executable available through PATH. */
export function findExecutable(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  for (const path of candidatePaths(command, env)) {
    try {
      if (!statSync(path).isFile()) continue;

      // Unix executables must have execute permission for the current user.
      if (process.platform !== 'win32') {
        accessSync(path, constants.X_OK);
      }

      return path;
    } catch {
      // Missing or inaccessible candidates do not stop the PATH search.
    }
  }

  return undefined;
}

/** Identify paths eligible for direct, opt-in version execution. */
export function canRunVersion(
  path: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (!fullyQualified(path, platform)) return false;
  if (platform !== 'win32') return true;

  // Never launch Windows Store aliases or shell command shims directly.
  const appAlias = /[\\/]Microsoft[\\/]WindowsApps(?:[\\/]|$)/i;

  return /\.exe$/i.test(path) && !appAlias.test(path);
}

/** Capture a bounded version response from an explicitly trusted tool. */
export function readVersion(
  path: string,
  args: readonly string[],
  timeoutMs = VERSION_TIMEOUT_MS,
): VersionCheck {
  if (!canRunVersion(path)) {
    return {
      status: 'version-unavailable',
      reason: 'Executable requires a shell or is an application alias.',
    };
  }

  // Avoid the target project as cwd; some tools inspect local configuration.
  // This is not a sandbox. Installed tools may still have side effects.
  const result = spawnSync(path, [...args], {
    cwd: tmpdir(),
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: MAX_CAPTURE_BYTES,
  });

  if (result.error) {
    const code = (result.error as NodeJS.ErrnoException).code;

    return {
      status: 'version-unavailable',
      reason: code === 'ETIMEDOUT'
        ? 'Version check timed out.'
        : `Version check failed (${code ?? 'unknown error'}).`,
    };
  }

  if (result.status !== 0) {
    return {
      status: 'version-unavailable',
      reason: `Version command did not exit successfully (${result.status}).`,
    };
  }

  // Java and some other tools report their version on standard error.
  // Remove terminal control characters and retain bounded, raw output.
  const output = [result.stdout, result.stderr]
    .filter(Boolean)
    .join('\n')
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '')
    .trim()
    .slice(0, MAX_REPORT_CHARS);

  if (!output) {
    return {
      status: 'version-unavailable',
      reason: 'Version command returned no output.',
    };
  }

  return { status: 'version-reported', versionOutput: output };
}

/** Injectable discovery and execution services for deterministic tests. */
export interface ProbeServices {
  find: (command: string) => string | undefined;
  version: (path: string, args: readonly string[]) => VersionCheck;
}

const defaultServices: ProbeServices = {
  find: findExecutable,
  version: readVersion,
};

/** Discover a tool, optionally trying its declared version commands. */
export function probeTool(
  tool: ToolDefinition,
  versions = false,
  services: ProbeServices = defaultServices,
): ToolProbeResult {
  let firstFound: ToolProbeResult | undefined;

  for (const probe of tool.probes) {
    const path = services.find(probe.command);

    if (!path) continue;

    const details = { name: tool.name, command: probe.command, path };

    if (!versions || probe.versionArgs === null) {
      const found: ToolProbeResult = {
        ...details,
        status: 'found',
        reason: versions
          ? 'Discovery-only tool.'
          : 'Version checks not requested.',
      };

      if (!versions) return found;

      firstFound ??= found;
      continue;
    }

    const checked: ToolProbeResult = {
      ...details,
      ...services.version(path, probe.versionArgs),
    };

    if (checked.status === 'version-reported') return checked;

    // An alias may still work when the first executable cannot report a
    // version. Preserve evidence of the first discovered executable.
    firstFound ??= checked;
  }

  return firstFound ?? {
    name: tool.name,
    status: 'missing',
    reason: 'No matching executable found on searchable PATH entries.',
  };
}