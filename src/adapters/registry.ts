import type { LanguageAdapter, FrameworkRule } from '../types.ts';

// Each adapter is independent of the file scanner and CLI. A framework signal
// indicates configuration/declaration, not that the framework is installed.
const jsFrameworks: FrameworkRule[] = [
  {
    name: 'Node.js test runner',
    manifest: /^package\.json$/i,
    content: /"[^"\n]+"\s*:\s*"[^"\n]*\bnode\b[^"\n]*--test\b/,
  },
  {
    name: 'Vitest',
    files: /^vitest\.config\./i,
    manifest: /^package\.json$/i,
    content: /"vitest"\s*:/,
  },
  {
    name: 'Jest',
    files: /^jest\.config\./i,
    manifest: /^package\.json$/i,
    content: /"jest"\s*:/,
  },
  {
    name: 'Playwright',
    files: /^playwright(?:\.[\w-]+)?\.config\./i,
    manifest: /^package\.json$/i,
    content: /"(?:@playwright\/test|playwright)"\s*:/,
  },
];

// Java and Kotlin share several JVM test frameworks.
const jvmFrameworks: FrameworkRule[] = [
  {
    name: 'JUnit',
    manifest: /^(pom\.xml|build\.gradle(?:\.kts)?)$/i,
    content: /org\.junit|junit-jupiter|junit:junit|kotlin\(["']test-junit/i,
  },
  {
    name: 'Mockito',
    manifest: /^(pom\.xml|build\.gradle(?:\.kts)?)$/i,
    content: /org\.mockito|mockito-core/i,
  },
];

// CMake-based projects may use one or more of these test frameworks.
const cppFrameworks: FrameworkRule[] = [
  {
    name: 'GoogleTest',
    manifest: /^CMakeLists\.txt$/i,
    content: /\b(?:GTest|googletest|gtest_main)\b/i,
  },
  {
    name: 'Catch2',
    manifest: /^CMakeLists\.txt$/i,
    content: /\bCatch2\b/i,
  },
  {
    name: 'CTest',
    manifest: /^CMakeLists\.txt$/i,
    content: /include\s*\(\s*CTest\s*\)|enable_testing\s*\(/i,
  },
];

// Register source extensions, manifest signals and setup guidance per language.
// A never-matching manifest rule avoids treating shared build files as proof
// of a specific language when no matching source files are present.
export const adapters: readonly LanguageAdapter[] = [
  {
    name: 'JavaScript',
    extensions: ['.js', '.jsx', '.mjs', '.cjs'],
    manifests: /^package\.json$/i,
    frameworks: jsFrameworks,
    recommended: ['Vitest', 'Playwright (web applications)'],
    setup:
      'Inspect package manager and application type; configure unit ' +
      'tests and optionally browser tests.',
  },
  {
    name: 'TypeScript',
    extensions: ['.ts', '.tsx', '.mts', '.cts'],
    manifests: /^tsconfig(?:\.[\w-]+)?\.json$/i,
    frameworks: jsFrameworks,
    recommended: ['Vitest', 'Playwright (web applications)'],
    setup:
      'Inspect tsconfig and package manager; configure ' +
      'TypeScript-aware unit tests and optional browser tests.',
  },
  {
    name: 'Python',
    extensions: ['.py', '.pyw'],
    manifests: new RegExp(
      String.raw`^(pyproject\.toml|requirements(?:-[\w-]+)?\.txt|` +
      String.raw`setup\.py|setup\.cfg|Pipfile)$`,
      'i',
    ),
    frameworks: [
      {
        name: 'pytest',

        // Recognize standard configurations and our generated configuration.
        files: /^(?:\.?pytest\.(?:ini|toml)|pytest\.autoqa\.ini)$/i,

        // Inspect dependency manifests and other configuration formats.
        manifest: new RegExp(
          String.raw`^(pyproject\.toml|requirements.*\.txt|` +
          String.raw`setup\.cfg|Pipfile|tox\.ini)$`,
          'i',
        ),

        content: /\[tool\.pytest|\[pytest\]|\bpytest\b/i,
      },
    ],
    recommended: ['pytest', 'unittest (standard library)'],
    setup:
      'Identify the Python environment and dependency manager ' +
      'before configuring a test directory.',
  },
  {
    name: 'Java',
    extensions: ['.java'],
    manifests: /^pom\.xml$/i,
    frameworks: jvmFrameworks,
    recommended: ['JUnit', 'Mockito (when needed)'],
    setup:
      'Identify Maven or Gradle and configure the appropriate test ' +
      'source set and dependencies.',
  },
  {
    name: 'C#',
    extensions: ['.cs'],
    manifests: /\.csproj$/i,
    frameworks: [
      {
        name: 'xUnit',
        manifest: /\.csproj$/i,
        content: /Include\s*=\s*["']xunit(?:[."'])/i,
      },
      {
        name: 'NUnit',
        manifest: /\.csproj$/i,
        content: /Include\s*=\s*["']NUnit["']/i,
      },
      {
        name: 'MSTest',
        manifest: /\.csproj$/i,
        content: /Include\s*=\s*["']MSTest(?:[."'])/i,
      },
    ],
    recommended: ['xUnit', 'NUnit', 'MSTest'],
    setup:
      'Inspect the .NET solution and target framework; select one ' +
      'compatible test project framework.',
  },
  {
    name: 'C',
    extensions: ['.c'],
    manifests: /(?!)/,
    frameworks: [
      {
        name: 'Unity',
        manifest: /^CMakeLists\.txt$/i,
        content: /\bunity\b/i,
      },
      {
        name: 'CMocka',
        manifest: /^CMakeLists\.txt$/i,
        content: /\bcmocka\b/i,
      },
      cppFrameworks[2],
    ],
    recommended: ['Unity', 'CMocka'],
    setup:
      'Identify the compiler and build system; configure a separate ' +
      'C test target.',
  },
  {
    name: 'C++',
    extensions: [
      '.cpp',
      '.cc',
      '.cxx',
      '.c++',
      '.hpp',
      '.hh',
      '.hxx',
    ],
    manifests: /(?!)/,
    frameworks: cppFrameworks,
    recommended: ['GoogleTest', 'Catch2', 'CTest'],
    setup:
      'Identify the compiler and build system; select a compatible ' +
      'C++ test framework and test target.',
  },
  {
    name: 'Rust',
    extensions: ['.rs'],
    manifests: /^Cargo\.toml$/i,
    frameworks: [
      {
        name: 'Cargo nextest',
        files: /^nextest\.toml$/i,
      },
    ],
    recommended: [
      'Cargo test (built-in)',
      'cargo-nextest (optional)',
    ],
    setup:
      'Inspect Cargo targets and workspace layout; start with ' +
      'built-in unit and integration testing.',
  },
  {
    name: 'Go',
    extensions: ['.go'],
    manifests: /^go\.(mod|work)$/i,
    frameworks: [
      {
        name: 'Testify',
        manifest: /^go\.mod$/i,
        content: /github\.com\/stretchr\/testify/,
      },
    ],
    recommended: ['go test (built-in)', 'Testify (optional)'],
    setup: 'Inspect Go modules; use standard package-level *_test.go files.',
  },
  {
    name: 'PHP',
    extensions: ['.php'],
    manifests: /^composer\.json$/i,
    frameworks: [
      {
        name: 'PHPUnit',
        files: /^phpunit\.xml(?:\.dist)?$/i,
        manifest: /^composer\.json$/i,
        content: /"phpunit\/phpunit"\s*:/,
      },
      {
        name: 'Pest',
        manifest: /^composer\.json$/i,
        content: /"pestphp\/pest"\s*:/,
      },
    ],
    recommended: ['PHPUnit', 'Pest'],
    setup:
      'Inspect Composer dependencies and autoloading; configure a ' +
      'compatible PHP test framework.',
  },
  {
    name: 'Kotlin',
    extensions: ['.kt', '.kts'],
    manifests: /(?!)/,
    frameworks: [
      ...jvmFrameworks,
      {
        name: 'Kotest',
        manifest: /^(pom\.xml|build\.gradle(?:\.kts)?)$/i,
        content: /io\.kotest|kotest-runner/i,
      },
    ],
    recommended: ['JUnit', 'Kotest'],
    setup:
      'Identify JVM, Android or multiplatform targets and choose ' +
      'compatible test dependencies.',
  },
  {
    name: 'Swift',
    extensions: ['.swift'],
    manifests: /^Package\.swift$/i,
    frameworks: [
      {
        name: 'XCTest',
        manifest: /\.swift$/i,
        content: /^\s*import\s+XCTest\b/m,
      },
      {
        name: 'Swift Testing',
        manifest: /\.swift$/i,
        content: /^\s*import\s+Testing\b/m,
      },
    ],
    recommended: ['Swift Testing', 'XCTest'],
    setup:
      'Inspect Swift Package Manager or Xcode targets and the ' +
      'installed Swift toolchain.',
  },
  {
    name: 'Ruby',
    extensions: ['.rb'],
    manifests: /^(Gemfile|.*\.gemspec)$/i,
    frameworks: [
      {
        name: 'RSpec',
        files: /^\.rspec$/i,
        manifest: /^(Gemfile|.*\.gemspec)$/i,
        content: /["']rspec(?:-[\w-]+)?["']/i,
      },
      {
        name: 'Minitest',
        manifest: /^(Gemfile|.*\.gemspec)$/i,
        content: /["']minitest["']/i,
      },
    ],
    recommended: ['RSpec', 'Minitest'],
    setup:
      'Inspect Bundler and application structure; configure a ' +
      'compatible test framework.',
  },
  {
    name: 'Dart',
    extensions: ['.dart'],
    manifests: /^pubspec\.yaml$/i,
    frameworks: [
      {
        name: 'Dart test',
        manifest: /^pubspec\.yaml$/i,
        content: /^\s+test\s*:/m,
      },
      {
        name: 'Flutter test',
        manifest: /^pubspec\.yaml$/i,
        content: /^\s+flutter_test\s*:/m,
      },
    ],
    recommended: ['Dart test', 'Flutter test (Flutter projects)'],
    setup: 'Distinguish standalone Dart from Flutter before configuring tests.',
  },
];