import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import {
  candidatePaths,
  canRunVersion,
  findExecutable,
  probeTool,
  readVersion,
} from '../src/diagnostics/probe.ts';
import type { ProbeServices } from '../src/diagnostics/probe.ts';
import type { ToolDefinition } from '../src/diagnostics/types.ts';

// Synthetic PATH values make platform-specific ordering tests deterministic.
test('Unix discovery ignores empty and relative PATH entries', () => {
  const env = { PATH: ':/usr/bin:.:relative:/opt/tools:/usr/bin' };

  assert.deepEqual(candidatePaths('python3', env, 'linux'), [
    '/usr/bin/python3',
    '/opt/tools/python3',
  ]);
});

test('Windows discovery respects PATH and PATHEXT ordering', () => {
  const env = {
    Path: '"C:\\Program Files\\Tools";relative;D:\\bin;\\local',
    Pathext: '.EXE;.CMD;.PS1',
  };

  assert.deepEqual(candidatePaths('npm', env, 'win32'), [
    'C:\\Program Files\\Tools\\npm.exe',
    'C:\\Program Files\\Tools\\npm.cmd',
    'D:\\bin\\npm.exe',
    'D:\\bin\\npm.cmd',
  ]);
});

test('discovery rejects paths and shell expressions as commands', () => {
  for (const command of ['../node', 'a/b', 'a; b', 'node --version']) {
    assert.throws(() => candidatePaths(command), /bare executable/);
  }
});

// Use a real temporary filesystem without installing any development tools.
test('discovery selects regular executable files in PATH order', async t => {
  const root = await mkdtemp(join(tmpdir(), 'autoqa-probe-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const dirs = ['first', 'second', 'third'].map(name => join(root, name));
  for (const dir of dirs) await mkdir(dir);

  const name = process.platform === 'win32' ? 'sample.exe' : 'sample';
  await mkdir(join(dirs[0], name));
  await writeFile(join(dirs[1], name), '', { mode: 0o755 });
  await writeFile(join(dirs[2], name), '', { mode: 0o755 });

  const env = { PATH: dirs.join(delimiter), PATHEXT: '.EXE' };

  assert.equal(findExecutable('sample', env), join(dirs[1], name));
  assert.equal(findExecutable('missing', env), undefined);
});

// Discovery alone must never launch a candidate or a Windows shell shim.
test('version eligibility excludes relative paths and Windows shims', () => {
  assert.equal(canRunVersion('node', 'linux'), false);
  assert.equal(canRunVersion('/usr/bin/node', 'linux'), true);
  assert.equal(canRunVersion('C:\\Tools\\npm.cmd', 'win32'), false);
  assert.equal(canRunVersion('C:\\Tools\\node.exe', 'win32'), true);
  assert.equal(canRunVersion('\\Tools\\node.exe', 'win32'), false);

  const alias = 'C:\\Users\\u\\Microsoft\\WindowsApps\\python.exe';
  assert.equal(canRunVersion(alias, 'win32'), false);
});

const tool: ToolDefinition = {
  name: 'Example',
  probes: [
    { command: 'example', versionArgs: ['--version'] },
    { command: 'example2', versionArgs: ['--version'] },
  ],
};

// Inject fake services so registry tests do not depend on installed tools.
test('default discovery never calls the version service', () => {
  const services: ProbeServices = {
    find: command => `/tools/${command}`,
    version: () => { throw new Error('Unexpected execution'); },
  };

  assert.deepEqual(probeTool(tool, false, services), {
    name: 'Example',
    command: 'example',
    path: '/tools/example',
    status: 'found',
    reason: 'Version checks not requested.',
  });
});

test('missing executables do not trigger version execution', () => {
  const services: ProbeServices = {
    find: () => undefined,
    version: () => { throw new Error('Unexpected execution'); },
  };

  assert.equal(probeTool(tool, true, services).status, 'missing');
});

test('discovery-only definitions are never executed', () => {
  const definition: ToolDefinition = {
    name: 'Discovery only',
    probes: [{ command: 'example', versionArgs: null }],
  };
  const services: ProbeServices = {
    find: () => '/tools/example',
    version: () => { throw new Error('Unexpected execution'); },
  };

  assert.equal(probeTool(definition, true, services).status, 'found');
});

test('version probing tries aliases and records the successful command', () => {
  const services: ProbeServices = {
    find: command => `/tools/${command}`,
    version: path => path.endsWith('example2')
      ? { status: 'version-reported', versionOutput: '2.0' }
      : { status: 'version-unavailable', reason: 'Unavailable' },
  };

  assert.deepEqual(probeTool(tool, true, services), {
    name: 'Example',
    command: 'example2',
    path: '/tools/example2',
    status: 'version-reported',
    versionOutput: '2.0',
  });
});

test('failed version checks preserve executable discovery evidence', () => {
  const services: ProbeServices = {
    find: command => `/tools/${command}`,
    version: () => ({ status: 'version-unavailable', reason: 'Failed' }),
  };

  assert.deepEqual(probeTool(tool, true, services), {
    name: 'Example',
    command: 'example',
    path: '/tools/example',
    status: 'version-unavailable',
    reason: 'Failed',
  });
});

// Node is the only real executable these tests need on the host system.
test('version checks capture standard output and standard error', () => {
  const stdout = readVersion(process.execPath, ['--version']);
  const stderr = readVersion(process.execPath, [
    '-e', 'console.error("example 1.2.3")',
  ]);

  assert.deepEqual(stdout, {
    status: 'version-reported', versionOutput: process.version,
  });
  assert.deepEqual(stderr, {
    status: 'version-reported', versionOutput: 'example 1.2.3',
  });
});

test('version checks report unsuccessful and empty responses', () => {
  const failed = readVersion(process.execPath, ['-e', 'process.exit(7)']);
  const empty = readVersion(process.execPath, ['-e', '']);

  assert.equal(failed.status, 'version-unavailable');
  assert.equal(empty.status, 'version-unavailable');
});

test('version checks time out when a child does not finish', () => {
  const result = readVersion(process.execPath, [
    '-e', 'setInterval(() => {}, 1000)',
  ], 200);

  assert.equal(result.status, 'version-unavailable');
  if (result.status === 'version-unavailable') {
    assert.match(result.reason, /timed out/i);
  }
});

test('version output is bounded and strips terminal control characters', () => {
  const result = readVersion(process.execPath, [
    '-e', 'process.stdout.write("\\x1b" + "x".repeat(5000))',
  ]);

  assert.deepEqual(result, {
    status: 'version-reported', versionOutput: 'x'.repeat(4096),
  });
});