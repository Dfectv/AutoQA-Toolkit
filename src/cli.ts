#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { analyzeProject, createSetupPlan } from './analyzer.ts';
import { adapters } from './adapters/registry.ts';
import { runDoctor } from './diagnostics/doctor.ts';
import { formatDoctor } from './diagnostics/format.ts';
import type { Analysis, SetupPlan } from './types.ts';

// Keep the usage text aligned with supported commands and options.
const HELP = `AutoQA Toolkit 0.2.0
Read-only repository analysis and test setup planning.
Development environment diagnostics.

Usage:
  npm run autoqa -- analyze [path] [--json]
  npm run autoqa -- plan [path] [--json]
  npm run autoqa -- languages [--json]
  npm run autoqa -- doctor [--language name] [--versions] [--json]
  npm run autoqa -- --help

Options:
  --json       Output machine-readable JSON (use npm --silent).
  --language   Restrict diagnostics to one programming language.
  --versions   Enable development tool version checks.
  --help, -h   Show this help.
  --version    Show version.

The --language and --versions options are exclusive to doctor.

Analysis and planning do not execute or modify target code.
Diagnostics discover tools without executing them by default.
Version commands may have tool-specific side effects.
No command automatically installs dependencies.
`;

/** Render repository findings in a human-readable format. */
function printAnalysis(analysis: Analysis): void {
  console.log(`Project: ${analysis.root}`);
  console.log(`Files scanned: ${analysis.scannedFiles}`);

  const complete = analysis.complete ? 'yes' : 'no';

  console.log(`Scan complete within scope: ${complete}`);

  if (!analysis.projects.length) {
    console.log('No recognized projects or language signals found.');
  }

  for (const project of analysis.projects) {
    console.log(`\n[${project.directory}]`);

    if (project.buildFiles.length) {
      console.log(`  Build/config files: ${project.buildFiles.join(', ')}`);
    }

    if (!project.languages.length) {
      console.log('  No specific language detected.');
    }

    for (const language of project.languages) {
      const names = language.frameworks.map(f => f.name).join(', ');
      const paths = language.evidence.map(e => e.path).join(', ');

      console.log(
        `  ${language.language} (${language.sourceCount} source-file signals)`,
      );

      console.log(`    Framework signals: ${names || 'none detected'}`);
      console.log(`    Evidence: ${paths}`);
    }
  }
}

/** Render proposed setup actions without changing the target repository. */
function printPlan(analysis: Analysis, plan: SetupPlan[]): void {
  console.log(`Read-only setup plan: ${analysis.root}`);

  const complete = analysis.complete ? 'yes' : 'no';

  console.log(`Scan complete within scope: ${complete}`);

  if (!plan.length) {
    console.log('No language-specific setup recommendations available.');
  }

  for (const item of plan) {
    console.log(`\n[${item.directory}] ${item.language} — ${item.action}`);

    if (item.detectedFrameworks.length) {
      console.log(`  Detected: ${item.detectedFrameworks.join(', ')}`);
    }

    if (item.recommendedFrameworks.length) {
      console.log(`  Suggested: ${item.recommendedFrameworks.join(', ')}`);
    }

    console.log(`  Next: ${item.nextStep}`);
  }

  console.log('\nNo files were changed.');
}

/** Parse command-line arguments and dispatch the requested command. */
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' },
      language: { type: 'string' },
      versions: { type: 'boolean' },
    },
  });

  if (values.help) {
    console.log(HELP);
    return;
  }

  if (values.version) {
    console.log('0.2.0');
    return;
  }

  const [command, ...args] = positionals;

  // Diagnostics-specific options must not affect other commands.
  if (
    command !== 'doctor' &&
    (values.language !== undefined || values.versions)
  ) {
    throw new Error(
      '--language and --versions are only supported by doctor.',
    );
  }

  if (!command) {
    console.log(HELP);
    return;
  }

  // Validate positional arguments before inspecting the environment.
  if (command === 'doctor') {
    if (args.length) {
      throw new Error('Doctor does not accept positional arguments.');
    }

    const report = runDoctor({
      language: values.language,
      versions: values.versions ?? false,
    });

    console.log(
      values.json
        ? JSON.stringify(report, null, 2)
        : formatDoctor(report),
    );

    return;
  }

  // List supported languages without scanning a target repository.
  if (command === 'languages') {
    if (args.length) {
      throw new Error('Too many arguments. See --help.');
    }

    const result = adapters.map(adapter => ({
      language: adapter.name,
      recommendedFrameworks: adapter.recommended,
    }));

    console.log(
      values.json
        ? JSON.stringify(result, null, 2)
        : result.map(adapter =>
          `${adapter.language}: ` +
          adapter.recommendedFrameworks.join(', '),
        ).join('\n'),
    );

    return;
  }

  if (command !== 'analyze' && command !== 'plan') {
    throw new Error(`Unknown command: ${command}. See --help.`);
  }

  if (args.length > 1) {
    throw new Error('Too many arguments. See --help.');
  }

  // Both analysis and planning use the same repository inspection results.
  const [path = '.'] = args;
  const analysis = await analyzeProject(path);

  if (command === 'analyze') {
    if (values.json) {
      console.log(JSON.stringify(analysis, null, 2));
    } else {
      printAnalysis(analysis);
    }
  } else {
    const plan = createSetupPlan(analysis);

    if (values.json) {
      console.log(JSON.stringify({
        root: analysis.root,
        complete: analysis.complete,
        plan,
        warnings: analysis.warnings,
      }, null, 2));
    } else {
      printPlan(analysis, plan);
    }
  }

  // Warnings go to stderr in text mode; JSON includes them in its payload.
  if (!values.json) {
    for (const warning of analysis.warnings) {
      console.error(`Warning: ${warning}`);
    }
  }
}

// Report failures with a nonzero exit code for scripts and CI pipelines.
main().catch(error => {
  const message = error instanceof Error ? error.message : String(error);

  console.error(`AutoQA: ${message}`);

  process.exitCode = 1;
});