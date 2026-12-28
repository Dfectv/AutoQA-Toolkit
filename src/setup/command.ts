import { lstatSync } from 'node:fs';
import { resolve } from 'node:path';

import { analyzeProject } from '../analyzer.ts';

import {
  applyInfrastructurePlan,
  type SetupExecution,
} from './executor.ts';

import {
  inspectInfrastructurePlan,
  type InfrastructureInspection,
} from './inspection.ts';

import {
  createInfrastructurePlan,
} from './planner.ts';

import type {
  InfrastructurePlan,
} from './types.ts';

/**
 * Options accepted by the infrastructure setup command.
 */
export interface SetupCommandOptions {
  readonly language?: string;
  readonly apply?: boolean;
}

/**
 * Combined planning, inspection, and optional execution results.
 */
export interface SetupCommandReport {
  readonly mode: 'preview' | 'apply';
  readonly plan: InfrastructurePlan;
  readonly inspection: InfrastructureInspection;
  readonly execution?: SetupExecution;
  readonly success: boolean;
}

/**
 * Analyze a repository and prepare its testing infrastructure.
 *
 * File creation requires explicit authorization. Dependencies
 * and generated tests are never automatically executed.
 */
export async function runSetupCommand(
  path: string,
  options: SetupCommandOptions = {},
): Promise<SetupCommandReport> {
  if (!path.trim()) {
    throw new Error('The project path cannot be empty.');
  }

  if (
    options.language !== undefined &&
    !options.language.trim()
  ) {
    throw new Error('The language filter cannot be empty.');
  }

  // Reject a directly linked repository root before the analyzer
  // resolves it to its underlying filesystem destination.
  const root = resolve(path);
  const entry = lstatSync(root);

  if (entry.isSymbolicLink()) {
    throw new Error(
      'Setup does not accept a symbolic link as the project root.',
    );
  }

  if (!entry.isDirectory()) {
    throw new Error('Setup requires a project directory.');
  }

  const analysis = await analyzeProject(root);

  const plan = createInfrastructurePlan(
    analysis,
    options.language === undefined
      ? {}
      : { language: options.language },
  );

  const inspection = inspectInfrastructurePlan(plan);

  if (options.apply !== true) {
    return {
      mode: 'preview',
      plan,
      inspection,
      success: inspection.canApply,
    };
  }

  // The executor performs its own fresh filesystem inspection.
  // Never proceed if the original inspection already found a problem.
  if (!inspection.canApply) {
    const errors = inspection.files
      .filter(
        (file) =>
          file.status === 'unsafe' ||
          file.status === 'conflict',
      )
      .map((file) => `${file.path}: ${file.reason}`);

    return {
      mode: 'apply',
      plan,
      inspection,
      execution: {
        status: 'blocked',
        created: [],
        directories: [],
        unchanged: [],
        errors: [...inspection.warnings, ...errors],
      },
      success: false,
    };
  }

  const execution = applyInfrastructurePlan(plan);

  return {
    mode: 'apply',
    plan,
    inspection,
    execution,
    success:
      execution.status === 'applied' ||
      execution.status === 'unchanged',
  };
}

/**
 * Format setup results for interactive terminal use.
 */
export function formatSetupReport(
  report: SetupCommandReport,
): string {
  const { plan, inspection, execution } = report;

  const lines = [
    'AutoQA Test Infrastructure Setup',
    '',
    `Project: ${plan.root}`,
    `Mode: ${report.mode}`,
    `Analysis complete: ${plan.complete ? 'yes' : 'no'}`,
  ];

  const inspectedFiles = new Map(
    inspection.files.map((file) => [file.path, file]),
  );

  if (plan.proposals.length === 0) {
    lines.push(
      '',
      'No infrastructure proposals available.',
    );
  }

  for (const proposal of plan.proposals) {
    const languages = proposal.languages.join(', ');

    lines.push(
      '',
      `[${proposal.directory}] ${languages}`,
      `  Status: ${proposal.status}`,
    );

    if (proposal.framework) {
      lines.push(`  Framework: ${proposal.framework}`);
    }

    if (proposal.files.length > 0) {
      lines.push('  File inspection:');

      for (const file of proposal.files) {
        const inspected = inspectedFiles.get(file.path);

        lines.push(
          `    ${inspected?.status ?? 'unknown'}: ${file.path}`,
          `      ${file.description}`,
        );

        if (
          inspected?.status === 'unsafe' ||
          inspected?.status === 'conflict'
        ) {
          lines.push(`      Reason: ${inspected.reason}`);
        }
      }
    }

    if (proposal.dependencies.length > 0) {
      lines.push('  Recommended dependencies:');

      for (const dependency of proposal.dependencies) {
        const usage = dependency.developmentOnly
          ? 'development'
          : 'runtime';

        lines.push(
          `    ${dependency.name} (${dependency.ecosystem}, ${usage})`,
          `      ${dependency.reason}`,
        );
      }
    }

    if (proposal.nextSteps.length > 0) {
      lines.push('  Recommended next steps:');

      for (const step of proposal.nextSteps) {
        lines.push(`    - ${step}`);
      }
    }

    for (const warning of proposal.warnings) {
      lines.push(`  Warning: ${warning}`);
    }
  }

  for (const warning of inspection.warnings) {
    lines.push(`Warning: ${warning}`);
  }

  const count = (status: string): number =>
    inspection.files.filter(
      (file) => file.status === status,
    ).length;

  lines.push(
    '',
    'Inspection summary:',
    `  Files inspected: ${inspection.files.length}`,
    `  Files to create: ${count('create')}`,
    `  Identical files: ${count('unchanged')}`,
    `  Conflicts: ${count('conflict')}`,
    `  Unsafe destinations: ${count('unsafe')}`,
  );

  if (execution) {
    lines.push(
      '',
      'Execution summary:',
      `  Status: ${execution.status}`,
      `  Files created: ${execution.created.length}`,
      `  Directories created: ${execution.directories.length}`,
      `  Files unchanged: ${execution.unchanged.length}`,
    );

    for (const directory of execution.directories) {
      lines.push(`  Created directory: ${directory}`);
    }

    for (const file of execution.created) {
      lines.push(`  Created file: ${file}`);
    }

    if (execution.interruptedFile) {
      lines.push(
        `  Interrupted file: ${execution.interruptedFile}`,
        '  Review this file before attempting setup again.',
      );
    }

    for (const error of execution.errors) {
      lines.push(`  Error: ${error}`);
    }
  } else {
    lines.push('', 'Preview only. No files were changed.');

    if (inspection.canApply && count('create') > 0) {
      lines.push('Use --apply to create the proposed files.');
    }

    if (!inspection.canApply) {
      lines.push(
        'Resolve inspection issues before applying setup.',
      );
    }
  }

  lines.push(
    '',
    'No dependencies were automatically installed.',
    'No project tests were executed.',
  );

  return lines.join('\n');
}