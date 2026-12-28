import assert from 'node:assert/strict';

import {
  mkdtemp,
  rm,
  writeFile,
} from 'node:fs/promises';

import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import { analyzeProject } from '../src/analyzer.ts';

const config = 'vitest.config.autoqa.mjs';

/**
 * Create a temporary Node.js project containing the requested files.
 */
async function fixture(
  t: TestContext,
  ...names: string[]
): Promise<string> {
  const root = await mkdtemp(
    join(tmpdir(), 'autoqa-language-'),
  );

  t.after(() => rm(root, {
    recursive: true,
    force: true,
  }));

  await writeFile(join(root, 'package.json'), '{}');

  for (const name of names) {
    await writeFile(join(root, name), '');
  }

  return root;
}

/**
 * Generated Vitest configurations must remain available as framework
 * evidence without introducing an additional programming language.
 */
test(
  'AutoQA config preserves TypeScript and supplies Vitest evidence',
  async t => {
    const root = await fixture(t, 'index.ts');

    const before = await analyzeProject(root);

    await writeFile(
      join(root, config),
      'export default {};',
    );

    const after = await analyzeProject(root);

    for (const scan of [before, after]) {
      const languages = scan.projects[0].languages;

      assert.deepEqual(
        languages.map(l => l.language),
        ['TypeScript'],
      );

      assert.equal(languages[0].sourceCount, 1);
    }

    const frameworks = after.projects[0].languages[0].frameworks;

    const vitest = frameworks.find(
      framework => framework.name === 'Vitest',
    );

    assert.deepEqual(vitest?.evidence, [
      {
        path: config,
        kind: 'configuration',
      },
    ]);
  },
);

/**
 * Configuration files must not inflate JavaScript source counts.
 */
test(
  'JavaScript source count excludes the AutoQA config',
  async t => {
    const root = await fixture(t, 'index.js', config);

    const { projects } = await analyzeProject(root);

    const [js] = projects[0].languages;

    assert.equal(js.language, 'JavaScript');
    assert.equal(js.sourceCount, 1);

    assert.ok(
      js.frameworks.some(f => f.name === 'Vitest'),
    );
  },
);

/**
 * Ordinary JavaScript modules must continue to identify legitimate
 * mixed-language repositories.
 */
test(
  'ordinary mjs files still identify mixed JS and TS projects',
  async t => {
    const root = await fixture(
      t,
      'index.ts',
      'helper.mjs',
      config,
    );

    const { projects } = await analyzeProject(root);

    const languages = projects[0].languages;

    assert.deepEqual(
      languages.map(l => l.language).sort(),
      ['JavaScript', 'TypeScript'],
    );

    const js = languages.find(
      language => language.language === 'JavaScript',
    );

    assert.equal(js?.sourceCount, 1);

    assert.ok(
      js?.evidence.some(e => e.path === 'helper.mjs'),
    );
  },
);