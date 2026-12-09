/** Heuristic filename and content rules for detecting a testing framework. */
export interface FrameworkRule {
  name: string;

  // Match a configuration filename directly.
  files?: RegExp;

  // Match a filename whose contents should be inspected.
  manifest?: RegExp;

  // Match framework signals inside the selected file.
  content?: RegExp;
}

/** Language-specific detection rules and suggested testing setup. */
export interface LanguageAdapter {
  name: string;
  extensions: readonly string[];
  manifests: RegExp;
  frameworks: readonly FrameworkRule[];
  recommended: readonly string[];
  setup: string;
}

/** A repository-relative file path and the reason it was matched. */
export interface Evidence {
  path: string;
  kind: 'source' | 'manifest' | 'configuration' | 'dependency';
}

/** Detected language, source-file count and supporting framework evidence. */
export interface LanguageFinding {
  language: string;
  evidence: Evidence[];
  sourceCount: number;
  frameworks: { name: string; evidence: Evidence[] }[];
}

/** A project scope inferred from build files and its detected languages. */
export interface ProjectFinding {
  directory: string;
  buildFiles: string[];
  languages: LanguageFinding[];
}

/** Complete scan result, including warnings about incomplete inspection. */
export interface Analysis {
  root: string;
  projects: ProjectFinding[];
  scannedFiles: number;
  warnings: string[];

  // False when a safety limit or filesystem error prevents full inspection.
  complete: boolean;
}

/** A read-only recommendation for one language within a project scope. */
export interface SetupPlan {
  directory: string;
  language: string;
  detectedFrameworks: string[];
  recommendedFrameworks: readonly string[];
  action: 'inspect-existing' | 'consider-setup';
  nextStep: string;
}