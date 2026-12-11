import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runDoctor } from '../src/diagnostics/doctor.ts';
import type { DoctorProbe } from '../src/diagnostics/doctor.ts';
import { formatDoctor } from '../src/diagnostics/format.ts';
import { tools } from '../src/diagnostics/registry.ts';

/** Simulate an environment where no development tools are available. */
const missing: DoctorProbe = tool => ({
  name: tool.name,
  status: 'missing',
  reason: 'Not found',
});

/** Simulate successful executable discovery without version execution. */
const discovered: DoctorProbe = tool => {
  const command = tool.probes[0].command;

  return {
    name: tool.name,
    command,
    path: `/tools/${command}`,
    status: 'found',
    reason: 'Version checks not requested.',
  };
};

// Discovering dotnet does not establish that an SDK is installed.
test('doctor distinguishes the .NET CLI from installed SDKs', () => {
  const report = runDoctor({ language: 'C#' }, discovered);
  const output = formatDoctor(report);

  assert.equal(report.tools[0].name, '.NET CLI');
  assert.equal(report.languages[0].required[0].name, '.NET CLI');
  assert.deepEqual(tools.dotnet.probes[0].versionArgs, ['--list-sdks']);
  assert.match(output, /\.NET CLI: found/);
  assert.doesNotMatch(output, /\.NET SDK: found/);
});

// Single-tool recommendations should not imply multiple alternatives.
test('format reports a recommendation for one missing tool', () => {
  const report = runDoctor({ language: 'Rust' }, missing);
  const output = formatDoctor(report);

  assert.match(
    output,
    /Recommendation: Make Rust compiler available on PATH\./,
  );

  assert.match(
    output,
    /Recommendation: Make Cargo available on PATH\./,
  );

  assert.doesNotMatch(output, /Make one of these tools/);
});

// Multiple alternatives should remain visible in the recommendation.
test('format reports recommendations for alternative tools', () => {
  const report = runDoctor({ language: 'C++' }, missing);
  const output = formatDoctor(report);

  const expected =
    'Make one of these tools available on PATH: G++, Clang++, MSVC.';

  assert.ok(output.includes(expected));
  assert.match(output, /Baselines incomplete: 1/);
});

// Discovery-only reports must clearly communicate their limitations.
test('format explains discovery-only behavior and limitations', () => {
  const report = runDoctor({ language: 'Go' }, discovered);
  const output = formatDoctor(report);

  assert.match(output, /Version checks: disabled/);
  assert.match(output, /No development tool commands were executed/);
  assert.match(output, /Detection does not guarantee project compatibility/);
  assert.match(output, /Baselines detected: 1/);
  assert.match(output, /Baselines incomplete: 0/);
  assert.match(output, /Development tools checked: 1/);
});

// Version output may contain several lines, such as SDK listings.
test('format preserves and indents multiline version output', () => {
  const probe: DoctorProbe = tool => ({
    name: tool.name,
    command: 'dotnet',
    path: '/tools/dotnet',
    status: 'version-reported',
    versionOutput: 'SDK A\nSDK B',
  });

  const report = runDoctor({
    language: 'C#',
    versions: true,
  }, probe);

  const output = formatDoctor(report);

  assert.match(output, /\.NET CLI: version-reported/);
  assert.match(output, /Version checks: enabled/);
  assert.ok(output.includes('      SDK A\n      SDK B'));
  assert.match(output, /Version commands may have tool-specific side effects/);
  assert.doesNotMatch(output, /No development tool commands were executed/);
});

// A failed version check must retain executable discovery evidence.
test('format reports unavailable versions with their reasons', () => {
  const probe: DoctorProbe = tool => ({
    name: tool.name,
    command: 'go',
    path: '/tools/go',
    status: 'version-unavailable',
    reason: 'Version check timed out.',
  });

  const report = runDoctor({
    language: 'Go',
    versions: true,
  }, probe);

  const output = formatDoctor(report);

  assert.match(output, /Go: version-unavailable/);
  assert.match(output, /Path: \/tools\/go/);
  assert.match(output, /Reason: Version check timed out\./);
  assert.match(output, /\[Go\] baseline-detected/);
});

// Shared tools should appear once in the detailed development tool list.
test('format does not duplicate shared development tool results', () => {
  const report = runDoctor({}, discovered);
  const output = formatDoctor(report);

  const matches = output.match(/^  Node\.js: found$/gm) ?? [];

  assert.equal(matches.length, 1);
  assert.match(output, /\[JavaScript\] baseline-detected/);
  assert.match(output, /\[TypeScript\] baseline-detected/);
  assert.match(output, /Language profiles checked: 14/);
  assert.match(output, /Development tools checked: 37/);
});