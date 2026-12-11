import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adapters } from '../src/adapters/registry.ts';
import {
  getLanguageProfile,
  languageProfiles,
  tools,
} from '../src/diagnostics/registry.ts';

// Every supported analyzer language must have a diagnostics profile.
test('diagnostics profiles cover all supported languages', () => {
  const names = languageProfiles.map(profile => profile.language);

  assert.equal(names.length, 14);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(names.sort(), adapters.map(a => a.name).sort());
});

// Validate the registry without invoking any installed development tools.
test('every tool has a valid executable probe', () => {
  for (const tool of Object.values(tools)) {
    assert.ok(tool.name.trim());
    assert.ok(tool.probes.length > 0);

    for (const probe of tool.probes) {
      assert.match(probe.command, /^[\w.+-]+$/);

      if (probe.versionArgs !== null) {
        assert.ok(probe.versionArgs.length > 0);
        assert.ok(probe.versionArgs.every(arg => arg.trim()));
      }
    }
  }
});

// Required groups and optional entries must reference registered tools.
test('language profiles reference valid and unique tools', () => {
  for (const profile of languageProfiles) {
    assert.ok(profile.required.length > 0, profile.language);

    const required = profile.required.flatMap(group => {
      assert.ok(group.name.trim());
      assert.ok(group.alternatives.length > 0);
      return group.alternatives;
    });

    const ids = [...required, ...profile.optional];

    for (const id of ids) {
      assert.ok(Object.hasOwn(tools, id), id);
    }

    assert.equal(new Set(ids).size, ids.length, profile.language);
  }
});

// Catch unused tool definitions as the registry grows.
test('every registered tool belongs to a language profile', () => {
  const referenced = new Set(languageProfiles.flatMap(profile => [
    ...profile.required.flatMap(group => group.alternatives),
    ...profile.optional,
  ]));

  assert.deepEqual([...referenced].sort(), Object.keys(tools).sort());
});

// Compilers and package managers can satisfy a group independently.
test('profiles preserve compiler and package manager alternatives', () => {
  assert.deepEqual(getLanguageProfile('C++')?.required[0].alternatives, [
    'gpp', 'clangpp', 'msvc',
  ]);

  assert.deepEqual(
    getLanguageProfile('JavaScript')?.required[1].alternatives,
    ['npm', 'pnpm', 'yarn', 'bun'],
  );
});

// Project-local tooling must not be required as a global installation.
test('TypeScript and pytest are optional environment checks', () => {
  assert.ok(getLanguageProfile('TypeScript')?.optional.includes('tsc'));
  assert.ok(getLanguageProfile('Python')?.optional.includes('pytest'));
});

// Avoid executing tools whose version commands may not be read-only.
test('discovery-only tools have no version arguments', () => {
  for (const id of ['msvc', 'pytest', 'composer', 'flutter'] as const) {
    assert.equal(tools[id].probes[0].versionArgs, null);
  }
});

// The future CLI will accept language names without case sensitivity.
test('language lookup ignores case and surrounding whitespace', () => {
  assert.equal(getLanguageProfile('  PYTHON  ')?.language, 'Python');
  assert.equal(getLanguageProfile('c#')?.language, 'C#');
  assert.equal(getLanguageProfile('c++')?.language, 'C++');
  assert.equal(getLanguageProfile('unknown'), undefined);
});