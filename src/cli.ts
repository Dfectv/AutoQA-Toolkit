#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { analyzeProject, createSetupPlan } from './analyzer.ts';
import { adapters } from './adapters/registry.ts';

const HELP = `AutoQA Toolkit 0.1.0
Read-only repository analysis and test setup planning.

Usage:
  npm run autoqa -- analyze [path] [--json]
  npm run autoqa -- plan [path] [--json]
  npm run autoqa -- languages [--json]
  npm run autoqa -- --help

Options:
  --json       Output machine-readable JSON (use npm --silent).
  --help, -h   Show this help.
  --version    Show version.

No command installs dependencies, executes target code, or modifies the target.
`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ args: process.argv.slice(2), allowPositionals: true, options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' } } });
  if (values.help || (!positionals.length && !values.version)) { console.log(HELP); return; }
  if (values.version) { console.log('0.1.0'); return; }
  const [command, path = '.', ...extra] = positionals;
  if (extra.length || (command === 'languages' && positionals.length > 1)) throw new Error('Too many arguments. See --help.');
  if (command === 'languages') {
    const result = adapters.map(a => ({ language: a.name, recommendedFrameworks: a.recommended }));
    console.log(values.json ? JSON.stringify(result, null, 2) : result.map(a => `${a.language}: ${a.recommendedFrameworks.join(', ')}`).join('\n'));
    return;
  }
  if (command !== 'analyze' && command !== 'plan') throw new Error(`Unknown command: ${command}. See --help.`);
  const analysis = await analyzeProject(path);
  if (command === 'analyze') {
    if (values.json) console.log(JSON.stringify(analysis, null, 2));
    else {
      console.log(`Project: ${analysis.root}\nFiles scanned: ${analysis.scannedFiles}\nScan complete within scope: ${analysis.complete ? 'yes' : 'no'}`);
      if (!analysis.projects.length) console.log('No recognized projects or language signals found.');
      for (const p of analysis.projects) {
        console.log(`\n[${p.directory}]`);
        if (p.buildFiles.length) console.log(`  Build/config files: ${p.buildFiles.join(', ')}`);
        if (!p.languages.length) console.log('  No specific language detected.');
        for (const l of p.languages) {
          console.log(`  ${l.language} (${l.sourceCount} source-file signals)`);
          console.log(`    Framework signals: ${l.frameworks.map(f => f.name).join(', ') || 'none detected'}`);
          console.log(`    Evidence: ${l.evidence.map(e => e.path).join(', ')}`);
        }
      }
    }
  } else {
    const plan = createSetupPlan(analysis);
    if (values.json) console.log(JSON.stringify({ root: analysis.root, complete: analysis.complete, plan, warnings: analysis.warnings }, null, 2));
    else {
      console.log(`Read-only setup plan: ${analysis.root}\nScan complete within scope: ${analysis.complete ? 'yes' : 'no'}`);
      if (!plan.length) console.log('No language-specific setup recommendations available.');
      for (const item of plan) {
        console.log(`\n[${item.directory}] ${item.language} — ${item.action}`);
        if (item.detectedFrameworks.length) console.log(`  Detected: ${item.detectedFrameworks.join(', ')}`);
        if (item.recommendedFrameworks.length) console.log(`  Suggested: ${item.recommendedFrameworks.join(', ')}`);
        console.log(`  Next: ${item.nextStep}`);
      }
      console.log('\nNo files were changed.');
    }
  }
  if (!values.json) for (const warning of analysis.warnings) console.error(`Warning: ${warning}`);
}

main().catch(error => { console.error(`AutoQA: ${error instanceof Error ? error.message : String(error)}`); process.exitCode = 1; });
