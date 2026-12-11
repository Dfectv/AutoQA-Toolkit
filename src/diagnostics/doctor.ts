import {
  getLanguageProfile,
  languageProfiles,
  tools,
} from './registry.ts';
import type { ToolId } from './registry.ts';
import { probeTool } from './probe.ts';
import type { ToolDefinition, ToolProbeResult } from './types.ts';

/** Options controlling the scope and execution of diagnostics. */
export interface DoctorOptions {
  language?: string;
  versions?: boolean;
}

/** A tool result paired with its unique registry identifier. */
export type ToolReport = ToolProbeResult & { id: ToolId };

/** A required group is detected if any alternative is found on PATH. */
export interface GroupReport {
  name: string;
  alternatives: readonly ToolId[];
  detected: ToolId[];
  status: 'detected' | 'missing';
  recommendation?: string;
}

/** Baseline detection results for a single language. */
export interface LanguageReport {
  language: string;
  status: 'baseline-detected' | 'baseline-incomplete';
  required: GroupReport[];
  optional: readonly ToolId[];
}

/** Structured environment report suitable for text or JSON output. */
export interface DoctorReport {
  system: {
    platform: NodeJS.Platform;
    architecture: string;
    nodeVersion: string;
  };
  versionsRequested: boolean;
  languages: LanguageReport[];
  tools: ToolReport[];
}

/** Injectable tool probe so tests do not need installed toolchains. */
export type DoctorProbe = (
  tool: ToolDefinition,
  versions: boolean,
) => ToolProbeResult;

/** Generate guidance for a missing tool or group of alternatives. */
function recommendTools(ids: readonly ToolId[]): string {
  const names = ids.map(id => tools[id].name);

  // A single missing tool does not require alternative-tool wording.
  if (names.length === 1) {
    return `Make ${names[0]} available on PATH.`;
  }

  return `Make one of these tools available on PATH: ${names.join(', ')}.`;
}

/** Inspect selected language profiles and combine their tool results. */
export function runDoctor(
  options: DoctorOptions = {},
  probe: DoctorProbe = probeTool,
): DoctorReport {
  const versions = options.versions ?? false;
  let profiles = languageProfiles;

  // Validate the filter before inspecting the environment.
  if (options.language !== undefined) {
    const profile = getLanguageProfile(options.language);

    if (!profile) {
      throw new Error(`Unknown language: ${options.language}`);
    }

    profiles = [profile];
  }

  // Each logical tool is checked only once per diagnostics run.
  const cache = new Map<ToolId, ToolReport>();

  const check = (id: ToolId): ToolReport => {
    const cached = cache.get(id);

    if (cached) return cached;

    const result: ToolReport = { ...probe(tools[id], versions), id };
    cache.set(id, result);

    return result;
  };

  const languages = profiles.map((profile): LanguageReport => {
    const required = profile.required.map((group): GroupReport => {
      // Failed version checks still provide evidence of PATH discovery.
      const detected = group.alternatives.filter(
        id => check(id).status !== 'missing',
      );

      const report: GroupReport = {
        name: group.name,
        alternatives: group.alternatives,
        detected,
        status: detected.length ? 'detected' : 'missing',
      };

      // Recommend tools only when no alternative has been detected.
      if (report.status === 'missing') {
        report.recommendation = recommendTools(group.alternatives);
      }

      return report;
    });

    // Optional tools are reported but never block baseline detection.
    for (const id of profile.optional) check(id);

    return {
      language: profile.language,
      status: required.every(group => group.status === 'detected')
        ? 'baseline-detected'
        : 'baseline-incomplete',
      required,
      optional: profile.optional,
    };
  });

  return {
    system: {
      platform: process.platform,
      architecture: process.arch,
      nodeVersion: process.version,
    },
    versionsRequested: versions,
    languages,
    tools: [...cache.values()],
  };
}