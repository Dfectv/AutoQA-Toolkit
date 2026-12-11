/** A candidate executable and its optional version-check arguments. */
export interface ExecutableProbe {
  command: string;

  // Null means discovery only; do not execute this candidate.
  versionArgs: readonly string[] | null;
}

/** A development tool with one or more executable names to try. */
export interface ToolDefinition {
  name: string;
  probes: readonly ExecutableProbe[];
}

/** At least one tool in this group is needed for the selected baseline. */
export interface ToolGroup<T extends string> {
  name: string;
  alternatives: readonly T[];
}

/** A general-purpose toolchain profile, not a project readiness guarantee. */
export interface LanguageProfile<T extends string> {
  language: string;
  required: readonly ToolGroup<T>[];
  optional: readonly T[];
}

/** Outcome of an explicitly requested version command. */
export type VersionCheck =
  | { status: 'version-reported'; versionOutput: string }
  | { status: 'version-unavailable'; reason: string };

/** Discovery or version-check result for one logical development tool. */
export type ToolProbeResult = { name: string } & (
  | { status: 'missing'; reason: string }
  | ({ command: string; path: string } & (
    | { status: 'found'; reason: string }
    | VersionCheck
  ))
);