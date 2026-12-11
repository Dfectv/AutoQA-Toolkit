import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runDoctor } from '../src/diagnostics/doctor.ts';
import type { DoctorProbe } from '../src/diagnostics/doctor.ts';
import { tools } from '../src/diagnostics/registry.ts';

// Simulate PATH discovery without relying on installed development tools.
function fakeProbe(...available: string[]): DoctorProbe {
  const names = new Set(available);

  return (tool, versions) => {
    if (!names.has(tool.name)) {
      return { name: tool.name, status: 'missing', reason: 'Not found' };
    }

    const command = tool.probes[0].command;
    const details = { name: tool.name, command, path: `/tools/${command}` };

    return versions
      ? { ...details, status: 'version-reported', versionOutput: '1.0' }
      : { ...details, status: 'found', reason: 'Discovered' };
  };
}

// A full report should include every language and registered tool once.
test('doctor reports all 14 language profiles and registered tools', () => {
  const report = runDoctor({}, fakeProbe());
  const ids = report.tools.map(tool => tool.id);

  assert.equal(report.languages.length, 14);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.sort(), Object.keys(tools).sort());
});

test('doctor reports operating system and architecture', () => {
  const report = runDoctor({ language: 'Go' }, fakeProbe());

  assert.deepEqual(report.system, {
    platform: process.platform,
    architecture: process.arch,
    nodeVersion: process.version,
  });
});

test('doctor filters language names without case sensitivity', () => {
  const report = runDoctor({ language: '  PYTHON  ' }, fakeProbe());

  assert.deepEqual(report.languages.map(item => item.language), ['Python']);
  assert.deepEqual(
    report.tools.map(tool => tool.id),
    ['python', 'pip', 'uv', 'pytest'],
  );
});

// Invalid filters should never start executable discovery.
test('doctor rejects unknown languages before probing', () => {
  const probe: DoctorProbe = () => {
    throw new Error('Unexpected probe');
  };

  assert.throws(
    () => runDoctor({ language: 'unknown' }, probe),
    /Unknown language/,
  );
});

// One compiler can satisfy a group even when alternatives are missing.
test('doctor accepts one detected compiler alternative', () => {
  const report = runDoctor({ language: 'C++' }, fakeProbe('MSVC'));
  const language = report.languages[0];
  const group = language.required[0];

  assert.equal(language.status, 'baseline-detected');
  assert.equal(group.status, 'detected');
  assert.deepEqual(group.detected, ['msvc']);
  assert.equal(group.recommendation, undefined);
});

test('doctor recommends alternatives when a required group is missing', () => {
  const report = runDoctor({ language: 'C++' }, fakeProbe());
  const language = report.languages[0];
  const group = language.required[0];

  assert.equal(language.status, 'baseline-incomplete');
  assert.equal(group.status, 'missing');
  assert.deepEqual(group.detected, []);
  assert.match(group.recommendation ?? '', /G\+\+, Clang\+\+, MSVC/);
});

test('doctor requires every required group to be detected', () => {
  const report = runDoctor({ language: 'Rust' }, fakeProbe('Rust compiler'));
  const language = report.languages[0];

  assert.equal(language.status, 'baseline-incomplete');
  assert.deepEqual(
    language.required.map(group => group.status),
    ['detected', 'missing'],
  );
});

test('missing optional tools do not block baseline detection', () => {
  const report = runDoctor({ language: 'Python' }, fakeProbe('Python'));
  const language = report.languages[0];

  assert.equal(language.status, 'baseline-detected');
  assert.deepEqual(language.optional, ['pip', 'uv', 'pytest']);
  const missing = report.tools.filter(tool => tool.status === 'missing');

  assert.equal(missing.length, 3);
});

// An unavailable version must not erase successful executable discovery.
test('doctor preserves detection when a version is unavailable', () => {
  const probe: DoctorProbe = tool => ({
    name: tool.name,
    command: 'go',
    path: '/tools/go',
    status: 'version-unavailable',
    reason: 'Timed out',
  });

  const report = runDoctor({ language: 'Go', versions: true }, probe);

  assert.equal(report.languages[0].status, 'baseline-detected');
  assert.equal(report.tools[0].status, 'version-unavailable');
});

// Shared logical tools must be probed once, not once per language.
test('doctor caches shared tool results for one run', () => {
  const calls = new Map<string, number>();
  const simulate = fakeProbe();

  const probe: DoctorProbe = (tool, versions) => {
    calls.set(tool.name, (calls.get(tool.name) ?? 0) + 1);
    return simulate(tool, versions);
  };

  runDoctor({}, probe);

  assert.equal(calls.get('Node.js'), 1);
  assert.equal(calls.get('MSVC'), 1);
  assert.equal(calls.get('Java runtime'), 1);
  assert.ok([...calls.values()].every(count => count === 1));
});

test('doctor does not reuse cached results across separate runs', () => {
  const first = runDoctor({ language: 'Go' }, fakeProbe('Go'));
  const second = runDoctor({ language: 'Go' }, fakeProbe());

  assert.equal(first.languages[0].status, 'baseline-detected');
  assert.equal(second.languages[0].status, 'baseline-incomplete');
});

test('doctor requests version checks only when explicitly enabled', () => {
  const simulate = fakeProbe('Go');
  const flags: boolean[] = [];

  const probe: DoctorProbe = (tool, versions) => {
    flags.push(versions);
    return simulate(tool, versions);
  };

  const discovery = runDoctor({ language: 'Go' }, probe);
  const checked = runDoctor({ language: 'Go', versions: true }, probe);

  assert.deepEqual(flags, [false, true]);
  assert.equal(discovery.versionsRequested, false);
  assert.equal(discovery.tools[0].status, 'found');
  assert.equal(checked.versionsRequested, true);
  assert.equal(checked.tools[0].status, 'version-reported');
});

test('doctor reports can be serialized as JSON without losing results', () => {
  const report = runDoctor({ language: 'Go' }, fakeProbe('Go'));

  assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});