import type {
  ExecutableProbe,
  LanguageProfile,
  ToolDefinition,
} from './types.ts';

/** Describe a version check without executing any commands. */
function probe(
  command: string,
  versionArgs: readonly string[] | null = ['--version'],
): ExecutableProbe {
  return { command, versionArgs };
}

/** Combine executable aliases into a single logical tool definition. */
function tool(
  name: string,
  ...probes: ExecutableProbe[]
): ToolDefinition {
  return { name, probes };
}

// Shared tools are defined once, even when several languages use them.
// The future probe engine must verify whether each candidate is safe to run.
export const tools = {
  node: tool('Node.js', probe('node')),
  npm: tool('npm', probe('npm')),
  pnpm: tool('pnpm', probe('pnpm')),
  yarn: tool('Yarn', probe('yarn')),
  bun: tool('Bun', probe('bun')),
  tsc: tool('TypeScript', probe('tsc')),
  python: tool(
    'Python',
    probe('python3'),
    probe('python'),
    probe('py'),
  ),
  pip: tool('pip', probe('pip3'), probe('pip')),
  uv: tool('uv', probe('uv')),
  pytest: tool('pytest', probe('pytest', null)),
  java: tool('Java runtime', probe('java', ['-version'])),
  javac: tool('Java compiler', probe('javac', ['-version'])),
  maven: tool('Maven', probe('mvn')),
  gradle: tool('Gradle', probe('gradle')),
  dotnet: tool('.NET CLI', probe('dotnet', ['--list-sdks'])),
  gcc: tool('GCC', probe('gcc')),
  gpp: tool('G++', probe('g++')),
  clang: tool('Clang', probe('clang')),
  clangpp: tool('Clang++', probe('clang++')),
  msvc: tool('MSVC', probe('cl', null)),
  cmake: tool('CMake', probe('cmake')),
  make: tool('Make', probe('make'), probe('gmake')),
  rustc: tool('Rust compiler', probe('rustc')),
  cargo: tool('Cargo', probe('cargo')),
  rustup: tool('rustup', probe('rustup')),
  nextest: tool('cargo-nextest', probe('cargo-nextest')),
  go: tool('Go', probe('go', ['version'])),
  php: tool('PHP', probe('php')),
  composer: tool('Composer', probe('composer', null)),
  kotlin: tool('Kotlin compiler', probe('kotlinc', ['-version'])),
  swift: tool('Swift', probe('swift')),
  swiftpm: tool(
    'Swift Package Manager',
    probe('swift', ['package', '--version']),
  ),
  ruby: tool('Ruby', probe('ruby')),
  gem: tool('RubyGems', probe('gem')),
  bundler: tool('Bundler', probe('bundle')),
  dart: tool('Dart', probe('dart')),
  flutter: tool('Flutter', probe('flutter', null)),
} satisfies Record<string, ToolDefinition>;

/** Valid tool identifiers are inferred from the shared registry. */
export type ToolId = keyof typeof tools;

// Required groups express alternatives, not simultaneous requirements.
// Optional tools may be required by a particular project's configuration.
export const languageProfiles: readonly LanguageProfile<ToolId>[] = [
  {
    language: 'JavaScript',
    required: [
      { name: 'Node.js runtime', alternatives: ['node'] },
      {
        name: 'Package manager',
        alternatives: ['npm', 'pnpm', 'yarn', 'bun'],
      },
    ],
    optional: [],
  },
  {
    language: 'TypeScript',
    required: [
      { name: 'Node.js runtime', alternatives: ['node'] },
      {
        name: 'Package manager',
        alternatives: ['npm', 'pnpm', 'yarn', 'bun'],
      },
    ],
    optional: ['tsc'],
  },
  {
    language: 'Python',
    required: [{ name: 'Python runtime', alternatives: ['python'] }],
    optional: ['pip', 'uv', 'pytest'],
  },
  {
    language: 'Java',
    required: [
      { name: 'Java runtime', alternatives: ['java'] },
      { name: 'Java compiler', alternatives: ['javac'] },
    ],
    optional: ['maven', 'gradle'],
  },
  {
    language: 'C#',
    required: [{ name: '.NET CLI', alternatives: ['dotnet'] }],
    optional: [],
  },
  {
    language: 'C',
    required: [
      { name: 'C compiler', alternatives: ['gcc', 'clang', 'msvc'] },
    ],
    optional: ['cmake', 'make'],
  },
  {
    language: 'C++',
    required: [
      { name: 'C++ compiler', alternatives: ['gpp', 'clangpp', 'msvc'] },
    ],
    optional: ['cmake', 'make'],
  },
  {
    language: 'Rust',
    required: [
      { name: 'Rust compiler', alternatives: ['rustc'] },
      { name: 'Cargo', alternatives: ['cargo'] },
    ],
    optional: ['rustup', 'nextest'],
  },
  {
    language: 'Go',
    required: [{ name: 'Go toolchain', alternatives: ['go'] }],
    optional: [],
  },
  {
    language: 'PHP',
    required: [{ name: 'PHP runtime', alternatives: ['php'] }],
    optional: ['composer'],
  },
  {
    language: 'Kotlin',
    required: [
      { name: 'Java runtime', alternatives: ['java'] },
      { name: 'Java compiler', alternatives: ['javac'] },
      {
        name: 'Kotlin build or compiler tool',
        alternatives: ['kotlin', 'gradle', 'maven'],
      },
    ],
    optional: [],
  },
  {
    language: 'Swift',
    required: [{ name: 'Swift toolchain', alternatives: ['swift'] }],
    optional: ['swiftpm'],
  },
  {
    language: 'Ruby',
    required: [{ name: 'Ruby runtime', alternatives: ['ruby'] }],
    optional: ['gem', 'bundler'],
  },
  {
    language: 'Dart',
    required: [
      { name: 'Dart or Flutter SDK', alternatives: ['dart', 'flutter'] },
    ],
    optional: [],
  },
];

/** Find a language profile using a case-insensitive language name. */
export function getLanguageProfile(
  language: string,
): LanguageProfile<ToolId> | undefined {
  const normalized = language.trim().toLowerCase();

  return languageProfiles.find(
    profile => profile.language.toLowerCase() === normalized,
  );
}