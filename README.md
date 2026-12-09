# AutoQA Toolkit

Version 0.1.0 — read-only repository analyzer and testing setup planner.

AutoQA is intended to help developers configure testing infrastructure across
multiple programming languages, using established test frameworks instead of
replacing them. This first version establishes the language adapter registry,
repository scanning, evidence-based framework detection, and setup
recommendations. It does not install test frameworks, generate configuration
files, or execute target tests yet.

## Requirements

- Node.js 22.16 or newer
- npm
- No target-language runtime is needed for analysis
- TypeScript development dependencies are only needed for the compiler check

## Getting started

From this directory:

```sh
node --version
npm run autoqa -- --help
npm test
npm run autoqa -- languages
npm run autoqa -- analyze examples/mixed-project
npm run autoqa -- plan examples/mixed-project
```

The CLI and automated tests use Node's built-in TypeScript stripping and test
runner, so these commands work without installing npm dependencies. To install
the development tools and run a compiler check:

```sh
npm install
npm run typecheck
```

To analyze another repository, pass its path (quote paths containing spaces):

```sh
npm run autoqa -- analyze "../my-project"
npm run autoqa -- plan "../my-project"
npm run --silent autoqa -- analyze "../my-project" --json
npm run --silent autoqa -- plan "../my-project" --json
```

All commands are read-only with respect to the target repository. `npm install`
installs development tools in AutoQA itself, not in the analyzed repository.

## Language registry

| Language | Planned framework options |
| --- | --- |
| JavaScript | Vitest, Jest, Playwright, Node test runner |
| TypeScript | Vitest, Jest, Playwright, Node test runner |
| Python | pytest, unittest |
| Java | JUnit, Mockito |
| C# | xUnit, NUnit, MSTest |
| C | Unity, CMocka, CTest |
| C++ | GoogleTest, Catch2, CTest |
| Rust | Cargo test, cargo-nextest |
| Go | go test, Testify |
| PHP | PHPUnit, Pest |
| Kotlin | JUnit, Kotest, Mockito |
| Swift | Swift Testing, XCTest |
| Ruby | RSpec, Minitest |
| Dart | Dart test, Flutter test |

The registry includes selected heuristics for configuration and dependency
signals; listed options are not a promise that every framework variant is
already detectable or executable.

## Architecture

```
src/
  cli.ts                 CLI and output formatting
  analyzer.ts            scanner, project boundaries, setup planner
  types.ts               shared contracts
  adapters/registry.ts   language-specific detection and recommendation rules
tests/
  analyzer.test.ts       generated temporary fixtures and CLI regression tests
examples/
  mixed-project/         sample TypeScript, Python and Rust files
```

Add a language adapter by defining its source extensions, manifest patterns,
framework evidence rules and recommendations, then adding fixtures and
regression tests. No target runtime is invoked by the analyzer.

## Safety and limitations

- Analysis uses filenames and selected file contents, not execution or
  dependency installation.
- Framework matches are heuristic signals, not proof of installed dependencies,
  working configuration or runnable tests. Text matches can produce false
  positives or miss variants, indirect dependencies and inherited workspace
  configurations.
- Project boundaries are inferred from common build manifests; complex monorepos
  may require explicit scope selection in a future version.
- Some conventional dependency, build and cache directories are skipped, along
  with symbolic links. A project using those names for source may be missed. The
  scanner is not a sandbox for hostile or concurrently modified filesystems.
- C/C++ headers ending in `.h` alone are ambiguous and do not identify either
  language.
- Only selected files up to 512 KiB are inspected for content; the scan stops at
  100,000 files. Warnings identify partial inspection.
- Evidence paths are relative to the root; each finding retains at most 12
  evidence entries. JSON reports contain the absolute root path, so review them
  before sharing.
- Built-in framework detection is incomplete (for example, Rust and Go can test
  without external dependencies). The planner recommends options rather than
  asserting tests are absent.
- The v0.1.0 baseline passed all 31 tests on Linux (Node 22.16.0) and Windows
  (Node 24.13.0). macOS verification is still pending.

## Roadmap

1. **Initial foundation (0.1.0):** CLI, contracts, language registry, analysis,
   setup plans, regression tests.
2. **Environment diagnostics (0.2.0):** read-only toolchain checks across
   supported languages.
3. **Safe setup (0.3.0):** proposed file changes, dry-run diffs, explicit apply,
   conflict prevention; first TypeScript/JavaScript and Python generators.
4. **Language expansion:** setup generators and verified fixture projects for
   Java, C#, C, C++, Rust, Go, PHP, Kotlin, Swift, Ruby and Dart.
5. **Unified execution:** dependency/toolchain checks, explicit execution,
   timeouts, exit status and timestamped test evidence.
6. **Reporting and CI:** normalized test results, coverage analysis, GitHub
   Actions generation, HTML reporting.
7. **Additional technologies:** SQL, Bash, PowerShell, API, accessibility,
   container, infrastructure, mobile and performance testing.

The project is deliberately built in verified increments. The source is
version-controlled; no npm package has been published.