export interface FrameworkRule {
  name: string;
  files?: RegExp;
  manifest?: RegExp;
  content?: RegExp;
}

export interface LanguageAdapter {
  name: string;
  extensions: readonly string[];
  manifests: RegExp;
  frameworks: readonly FrameworkRule[];
  recommended: readonly string[];
  setup: string;
}

export interface Evidence {
  path: string;
  kind: 'source' | 'manifest' | 'configuration' | 'dependency';
}

export interface LanguageFinding {
  language: string;
  evidence: Evidence[];
  sourceCount: number;
  frameworks: { name: string; evidence: Evidence[] }[];
}

export interface ProjectFinding {
  directory: string;
  buildFiles: string[];
  languages: LanguageFinding[];
}

export interface Analysis {
  root: string;
  projects: ProjectFinding[];
  scannedFiles: number;
  warnings: string[];
  complete: boolean;
}

export interface SetupPlan {
  directory: string;
  language: string;
  detectedFrameworks: string[];
  recommendedFrameworks: readonly string[];
  action: 'inspect-existing' | 'consider-setup';
  nextStep: string;
}
