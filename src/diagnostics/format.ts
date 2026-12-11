import type { DoctorReport, ToolReport } from './doctor.ts';
import type { ToolId } from './registry.ts';

/** Format an individual tool's discovery and version-check results. */
function formatTool(tool: ToolReport): string[] {
  const lines = [`  ${tool.name}: ${tool.status}`];

  if (tool.status === 'missing') {
    lines.push(`    Reason: ${tool.reason}`);
    return lines;
  }

  lines.push(`    Command: ${tool.command}`);
  lines.push(`    Path: ${tool.path}`);

  if (tool.status === 'version-reported') {
    lines.push('    Version output:');

    // Indent multiline version output to keep the report readable.
    for (const line of tool.versionOutput.split('\n')) {
      lines.push(`      ${line}`);
    }
  } else {
    lines.push(`    Reason: ${tool.reason}`);
  }

  return lines;
}

/** Convert a structured diagnostics report into readable terminal output. */
export function formatDoctor(report: DoctorReport): string {
  const lines = [
    'AutoQA Environment Diagnostics',
    '',
    'System information:',
    `  Operating system: ${report.system.platform}`,
    `  Architecture: ${report.system.architecture}`,
    `  Node.js version: ${report.system.nodeVersion}`,
    `  Version checks: ${report.versionsRequested ? 'enabled' : 'disabled'}`,
    '',
    'Language profiles:',
  ];

  // Resolve tool identifiers to their human-readable registry names.
  const names = new Map(
    report.tools.map(tool => [tool.id, tool.name]),
  );

  const toolNames = (ids: readonly ToolId[]): string =>
    ids.map(id => names.get(id) ?? id).join(', ');

  // Summarize the required and optional tools for each language.
  for (const language of report.languages) {
    lines.push('');
    lines.push(`[${language.language}] ${language.status}`);

    for (const group of language.required) {
      lines.push(`  Required: ${group.name} — ${group.status}`);
      lines.push(`    Alternatives: ${toolNames(group.alternatives)}`);

      if (group.detected.length) {
        lines.push(`    Detected: ${toolNames(group.detected)}`);
      }

      if (group.recommendation) {
        lines.push(`    Recommendation: ${group.recommendation}`);
      }
    }

    if (language.optional.length) {
      lines.push(`  Optional: ${toolNames(language.optional)}`);
    }
  }

  // Report shared tools once instead of repeating them for every language.
  lines.push('');
  lines.push('Development tools:');

  for (const tool of report.tools) {
    lines.push(...formatTool(tool));
  }

  // Summarize detection results without claiming project compatibility.
  const detected = report.languages.filter(
    language => language.status === 'baseline-detected',
  ).length;

  const incomplete = report.languages.length - detected;

  lines.push('');
  lines.push('Summary:');
  lines.push(`  Language profiles checked: ${report.languages.length}`);
  lines.push(`  Baselines detected: ${detected}`);
  lines.push(`  Baselines incomplete: ${incomplete}`);
  lines.push(`  Development tools checked: ${report.tools.length}`);

  // Explain what discovery can and cannot establish.
  lines.push('');
  lines.push('Detection does not guarantee project compatibility.');
  lines.push('Tools outside searchable PATH entries may not be detected.');
  lines.push('AutoQA does not automatically install development tools.');

  if (report.versionsRequested) {
    lines.push('Version commands may have tool-specific side effects.');
  } else {
    lines.push('No development tool commands were executed.');
  }

  return lines.join('\n');
}