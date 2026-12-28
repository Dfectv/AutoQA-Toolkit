# AutoQA Toolkit

Version 0.3.0 — Multi-language repository analysis, environment
diagnostics, and automated testing infrastructure setup.

## Overview

AutoQA Toolkit is an open-source developer tool designed to simplify the
process of establishing automated testing infrastructure across multiple
programming languages and development environments.

Rather than replacing existing testing frameworks, AutoQA identifies
appropriate tools, evaluates development environments, and helps developers
configure and eventually execute automated tests using established frameworks.

The long-term goal is to automate as much of the software testing process as
possible while preserving accuracy, reliability, and developer control.

## Current features

- Repository analysis across 14 programming languages.
- Programming language and testing framework detection.
- Mixed-language and monorepo project detection.
- Evidence-based framework detection.
- Read-only testing setup recommendations.
- Development environment diagnostics.
- Detection of 37 development tools.
- Required and optional tool classification.
- Alternative compiler and package manager evaluation.
- Executable discovery through PATH.
- Optional development tool version checking.
- Language-specific environment diagnostics.
- Operating system and process architecture reporting.
- Missing tool recommendations.
- Human-readable terminal output.
- Machine-readable JSON output.
- Automated regression tests.

- Testing infrastructure generation for JavaScript, TypeScript, and Python.
- Vitest and pytest configuration generation.
- Infrastructure smoke test generation.
- Read-only infrastructure previews.
- Explicit authorization before file creation.
- Existing file conflict detection and overwrite protection.
- Repeatable infrastructure setup.

AutoQA does not automatically install dependencies, generate
application-specific tests, or execute target project tests.

## Requirements

- Node.js 22.16 or newer.
- npm.
- Git is recommended for contributing to the project.

Target-language runtimes and compilers are not required to analyze repositories
or execute AutoQA's automated regression tests.

Additional development tools are only needed when working with projects that
require those specific tools.

## Getting started

Clone the repository:

```sh
git clone https://github.com/Dfectv/AutoQA-Toolkit.git
cd AutoQA-Toolkit
```

Install the development dependencies:

```sh
npm ci
```

Display the available commands:

```sh
npm run autoqa -- --help
```

Display the installed AutoQA version:

```sh
npm run autoqa -- --version
```

## Commands

| Command | Description |
| --- | --- |
| analyze | Inspect a repository and detect language and framework signals |
| setup | Preview or create testing infrastructure |
| plan | Generate read-only testing setup recommendations |
| languages | List supported programming languages and framework options |
| doctor | Inspect the current development environment |
| --help | Display command usage and available options |
| --version | Display the AutoQA Toolkit version |

### Repository analysis

Analyze the current repository:

```sh
npm run autoqa -- analyze
```

Analyze another repository:

```sh
npm run autoqa -- analyze "../my-project"
```

Analyze the included mixed-language example:

```sh
npm run autoqa -- analyze examples/mixed-project
```

The analyzer identifies project boundaries, source files, build manifests,
testing framework signals, and supporting evidence.

### Testing setup planning

Generate testing setup recommendations:

```sh
npm run autoqa -- plan "../my-project"
```

Generate a plan for the included example:

```sh
npm run autoqa -- plan examples/mixed-project
```

The planner recommends testing frameworks when no existing framework signals
are detected. When existing signals are found, AutoQA recommends preserving
and reviewing the existing configuration.

No files are generated or modified by the planner.

### Automated testing infrastructure setup

AutoQA can generate testing infrastructure for supported projects while
preserving existing files and testing configurations.

Run setup commands from the AutoQA Toolkit repository and provide the
path to the target project.

Preview proposed infrastructure without modifying the target project:

```sh
npm run autoqa -- setup "../my-project"
```

Preview infrastructure for a specific programming language:

```sh
npm run autoqa -- setup "../my-project" --language Python
```

Create missing testing infrastructure after reviewing the preview:

```sh
npm run autoqa -- setup "../my-project" --apply
```

Apply infrastructure for a specific programming language:

```sh
npm run autoqa -- setup "../my-project" --language TypeScript --apply
```

Generate machine-readable setup reports:

```sh
npm run --silent autoqa -- setup "../my-project" --json
npm run --silent autoqa -- setup "../my-project" --apply --json
```

When a project path is omitted, AutoQA inspects the current directory.

#### Supported infrastructure generators

| Language | Framework | Configuration |
| --- | --- | --- |
| JavaScript | Vitest | vitest.config.autoqa.mjs |
| TypeScript | Vitest | vitest.config.autoqa.mjs |
| Python | pytest | pytest.autoqa.ini |

The remaining supported programming languages are available for
repository analysis, setup planning, and environment diagnostics.

#### Generated project structure

JavaScript:

```text
project/
  vitest.config.autoqa.mjs
  tests/
    autoqa/
      smoke.test.mjs
```

TypeScript:

```text
project/
  vitest.config.autoqa.mjs
  tests/
    autoqa/
      smoke.test.ts
```

Python:

```text
project/
  pytest.autoqa.ini
  tests/
    autoqa/
      test_smoke.py
```

JavaScript and TypeScript projects require a package.json manifest in
the selected project scope.

JavaScript and TypeScript share the Vitest configuration generator.
When both languages are detected, TypeScript is preferred unless
JavaScript is explicitly selected.

Python infrastructure can be proposed without a dependency manifest.

#### Infrastructure proposal statuses

| Status | Meaning |
| --- | --- |
| proposed | Testing infrastructure is available for generation |
| skipped | Existing infrastructure or another condition prevents setup |
| unsupported | No infrastructure generator is currently available |

#### Filesystem inspection statuses

| Status | Meaning |
| --- | --- |
| create | The proposed destination does not exist |
| unchanged | An existing file contains identical contents |
| conflict | An existing filesystem entry prevents safe creation |
| unsafe | The destination could not be safely verified |

#### Infrastructure execution statuses

| Status | Meaning |
| --- | --- |
| applied | New infrastructure files were created |
| unchanged | No additional files required creation |
| blocked | Inspection prevented file creation |
| failed | Execution encountered an error |

#### Running generated tests

AutoQA recommends development dependencies and execution commands.
Developers remain responsible for installing compatible dependencies
using their project's package manager.

For JavaScript and TypeScript projects, install Vitest as a development
dependency and run the local Vitest executable from the target project.

Example using npm:

```sh
npm install --save-dev vitest
npx vitest run --config vitest.config.autoqa.mjs
```

For Python projects, use the project's selected Python interpreter
and an appropriate virtual environment.

```sh
python -m pip install pytest
python -m pytest -c pytest.autoqa.ini tests/autoqa
```

Only execute tests and install dependencies in trusted projects.

Generated smoke tests verify that the selected testing framework can
discover and execute a basic assertion. They do not verify application
functionality, business logic, or application test coverage.

#### Repeated setup

AutoQA recognizes existing testing framework signals, including its own
generated configurations.

Repeated setup preserves existing files and avoids redundant generation.

Existing framework detection can also cause setup to be skipped when
individual infrastructure files are missing. Automatic repair of existing
testing infrastructure is outside the current implementation.


### Supported programming languages

Display the complete language registry:

```sh
npm run autoqa -- languages
```

### Environment diagnostics

The doctor command inspects the development environment to identify available
runtimes, compilers, package managers, build tools, and selected testing tools.

Check all supported language profiles:

```sh
npm run autoqa -- doctor
```

Check a specific language:

```sh
npm run autoqa -- doctor --language python
npm run autoqa -- doctor --language rust
npm run autoqa -- doctor --language "C++"
npm run autoqa -- doctor --language "C#"
```

Language names are case-insensitive.

By default, doctor discovers executables without running development tool
commands.

To explicitly enable version checking:

```sh
npm run autoqa -- doctor --language python --versions
```

Version checks should only be enabled in trusted development environments.
Installed tools may perform initialization or other side effects when executed.

### JSON output

The analyze, plan, setup, languages, and doctor commands support
machine-readable JSON output.

Use npm's silent option to suppress npm's additional terminal output:

```sh
npm run --silent autoqa -- analyze "../my-project" --json
npm run --silent autoqa -- plan "../my-project" --json
npm run --silent autoqa -- setup "../my-project" --json
npm run --silent autoqa -- languages --json
npm run --silent autoqa -- doctor --json
```

Language-specific diagnostics also support JSON:

```sh
npm run --silent autoqa -- doctor --language python --json
```

JSON reports can be consumed by external scripts, reporting tools, or future
CI/CD integrations.

Review reports before sharing them because they may contain absolute paths,
usernames, and development environment details.

## Supported languages and testing frameworks

| Language | Framework options |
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

These are planned framework options and selected detection heuristics.

Listing a framework does not imply that every configuration variant is
currently detectable or that AutoQA can configure or execute it.

## Environment diagnostics coverage

The diagnostics registry contains 37 unique development tools shared across
14 programming language profiles.

| Language | Development tools |
| --- | --- |
| JavaScript | Node.js, npm, pnpm, Yarn, Bun |
| TypeScript | Node.js, npm, pnpm, Yarn, Bun, TypeScript |
| Python | Python, pip, uv, pytest |
| Java | Java, javac, Maven, Gradle |
| C# | .NET CLI |
| C | GCC, Clang, MSVC, CMake, Make |
| C++ | G++, Clang++, MSVC, CMake, Make |
| Rust | rustc, Cargo, rustup, cargo-nextest |
| Go | Go |
| PHP | PHP, Composer |
| Kotlin | Kotlin, Java, javac, Gradle, Maven |
| Swift | Swift, Swift Package Manager |
| Ruby | Ruby, RubyGems, Bundler |
| Dart | Dart, Flutter |

Not every listed tool is required.

For example, a C++ profile can satisfy its compiler requirement through G++,
Clang++, or MSVC. It does not require all three compilers.

Optional tools are reported without blocking baseline detection.

Individual projects may impose additional requirements that are not covered
by the general-purpose language profiles.

## Diagnostics results

### Language statuses

| Status | Meaning |
| --- | --- |
| baseline-detected | Every required group has a discovered alternative |
| baseline-incomplete | One or more required groups have no detected tools |

A detected baseline is not a guarantee that a project can build or execute
automated tests successfully.

### Development tool statuses

| Status | Meaning |
| --- | --- |
| found | An executable was discovered without a reported version |
| version-reported | A version command returned output successfully |
| version-unavailable | An executable was found but its version check failed |
| missing | No matching executable was found in searchable PATH entries |

A missing result does not necessarily mean that a tool is not installed.

Tools may be installed outside PATH, inside isolated development environments,
or in a different operating system environment.

Version output is retained as bounded text rather than interpreted as a
verified compatibility result.

Discovering the .NET CLI, for example, does not establish that a .NET SDK
is installed. An optional version check can report the available SDKs.

### Exit codes

- Exit code 0 indicates that the command completed successfully.
- Exit code 1 indicates a command or execution error.

Missing development tools are diagnostic findings rather than execution
errors and do not cause doctor to return a nonzero exit code.

The setup command returns exit code 1 when filesystem inspection
blocks a preview or application, or when execution fails.

Skipped and unsupported infrastructure proposals do not independently
cause a nonzero exit code.

A stricter diagnostics validation mode may be introduced for future
CI/CD integrations.

## Architecture

```text
src/
  adapters/
    registry.ts          Language and framework detection rules
  diagnostics/
    types.ts             Shared diagnostic contracts
    registry.ts          Tool definitions and language profiles
    probe.ts             Executable discovery and version checking
    doctor.ts            Diagnostics orchestration and evaluation
    format.ts            Human-readable diagnostics formatting
  setup/
    generators/
      index.ts           Built-in infrastructure generator registry
      vitest.ts          JavaScript and TypeScript infrastructure
      pytest.ts          Python infrastructure
    types.ts             Infrastructure generation contracts
    registry.ts          Generator registration and lookup
    validator.ts         Generated path validation
    planner.ts           Infrastructure proposal orchestration
    inspection.ts        Read-only filesystem conflict inspection
    executor.ts          Create-only filesystem operations
    command.ts           Setup command orchestration and formatting
  analyzer.ts            Repository scanner and setup planner
  cli.ts                 Command-line argument processing
  types.ts               Repository analysis contracts

tests/
  analyzer.test.ts       Repository analysis and CLI regression tests
  doctor.test.ts         Diagnostics registry validation
  probe.test.ts          Executable discovery and version checks
  orchestration.test.ts  Diagnostics orchestration and caching
  doctor-cli.test.ts     Diagnostics CLI integration tests
  format.test.ts         Diagnostics report formatting tests
  setup-validator.test.ts   Generated path validation
  setup-registry.test.ts    Infrastructure generator registry
  setup-vitest.test.ts      Vitest infrastructure generation
  setup-pytest.test.ts      pytest infrastructure generation
  setup-planner.test.ts     Infrastructure proposal planning
  setup-inspection.test.ts  Filesystem inspection
  setup-executor.test.ts    Infrastructure file creation
  setup-cli.test.ts         Setup CLI integration
  setup-language.test.ts    Language detection regression tests

examples/
  mixed-project/         TypeScript, Python, and Rust detection fixtures
```

The language adapter registry and diagnostics registry are independent of the
core command-line interface.

Shared development tools are checked only once per diagnostics run, even
when multiple language profiles reference the same tool.

New language support can be introduced incrementally by extending the
registries and adding corresponding automated regression tests.

## Automated testing

Run the complete automated test suite:

```sh
npm test
```

Run TypeScript verification:

```sh
npm run typecheck
```

### Test coverage by suite

| Test suite | Tests |
| --- | ---: |
| Repository analyzer | 31 |
| Diagnostics registry | 8 |
| Executable probe engine | 14 |
| Diagnostics orchestration | 13 |
| Diagnostics CLI integration | 10 |
| Report formatting | 7 |
| Generated path validation | 8 |
| Infrastructure generator registry | 10 |
| Vitest infrastructure generation | 13 |
| pytest infrastructure generation | 13 |
| Infrastructure planning | 16 |
| Filesystem inspection | 19 |
| Infrastructure file creation | 12 |
| Setup CLI integration | 17 |
| Language detection regression tests | 3 |
| **Total** | **194** |

The project uses Node.js's built-in test runner.

Temporary repository fixtures, simulated development environments, and
controlled subprocesses allow the tests to run without installing all
supported programming language toolchains.

### v0.3.0 verification

The v0.3.0 implementation passed all 194 automated tests on Windows,
with no failures or skipped tests.

TypeScript compilation verification also passed.

| Environment | Version |
| --- | --- |
| Operating system | Windows |
| Architecture | x64 |
| Node.js | 24.13.0 |
| npm | 11.6.2 |
| Python | 3.14.2 |
| Vitest | 5.1.2 |
| pytest | 9.2.0 |

#### Manual infrastructure verification

Five disposable projects were used to verify infrastructure setup.

| Verification | Result |
| --- | --- |
| JavaScript infrastructure generation | Passed |
| TypeScript infrastructure generation | Passed |
| Python infrastructure generation | Passed |
| Read-only preview behavior | Passed |
| Existing framework preservation | Passed |
| Existing file conflict detection | Passed |
| Original file integrity verification | Passed |
| Repeated setup behavior | Passed |
| Prevention of automatic dependency installation | Passed |
| Language detection after infrastructure generation | Passed |

SHA-256 comparisons confirmed that all nine original files were
preserved during infrastructure generation.

AutoQA created six infrastructure files across three projects.
Repeating setup preserved the contents of all 15 resulting files.

#### Generated smoke test execution

Generated infrastructure was independently verified by manually
installing compatible testing frameworks inside disposable projects.

| Language | Framework | Result |
| --- | --- | --- |
| JavaScript | Vitest 5.1.2 | 1/1 passed |
| TypeScript | Vitest 5.1.2 | 1/1 passed |
| Python | pytest 9.2.0 | 1/1 passed |

All three generated infrastructure smoke tests executed successfully.

These three smoke tests are separate from AutoQA's 194 automated
regression tests.

Linux and macOS verification of v0.3.0 remains pending.
ARM64 compatibility remains unverified.

### Previous release verification

The v0.1.0 baseline passed all 31 tests on Windows and Linux.

The v0.2.0 implementation has passed all 83 automated tests on
Windows, Linux, and macOS, with no failures or skipped tests.

### v0.2.0 cross-platform verification

| Environment | Node.js | npm | Architecture | Tests |
| --- | --- | --- | --- | --- |
| Windows | 24.13.0 | 11.6.2 | x64 | 83/83 passed |
| Ubuntu 24.04 (WSL2) | 22.23.2 | 10.9.8 | x64 | 83/83 passed |
| macOS 26.6.2 (VMware) | 24.24.0 | 11.21.3 | x64 | 83/83 passed |

All three environments passed TypeScript compilation checks and
manual CLI verification, including repository analysis, setup planning,
environment diagnostics, language filtering, and JSON output.

Live version-checking results were compared against direct executable
commands for the following development tools:

- Windows: Python, pip, and .NET SDK listings.
- Linux: Python, GCC, G++, and GNU Make.
- macOS: Python, Apple Clang, Clang++, gcc, g++, and GNU Make.

The version information reported by AutoQA matched the corresponding
direct executable output.

The complete automated suite represents 83 unique tests and 249
successful test executions across the three verified environments.

macOS verification was performed using an Intel x64 virtual machine
with Apple Command Line Tools installed.

ARM64 compatibility remains unverified.

Automated cross-platform CI verification is planned for a future
release.

## Safety and limitations

### Testing infrastructure setup

- Infrastructure setup operates in preview mode by default.
- File creation requires the explicit --apply option.
- Existing files are not overwritten.
- Existing testing framework signals may prevent new proposals.
- Dependency manifests and lockfiles are not automatically modified.
- Dependencies are not automatically installed.
- Target project tests are not automatically executed.
- Incomplete repository analysis prevents infrastructure application.
- Generated paths are validated before filesystem operations.
- Symbolic links, directory junctions, and ambiguous destinations
  are checked during filesystem inspection.
- Existing file comparisons are limited to 1 MiB.
- A detected conflict blocks the entire plan before file creation.
- Unexpected failures during execution may leave partially created
  infrastructure. Review the execution report before retrying.
- Filesystem inspection cannot guarantee protection against hostile
  concurrent filesystem modifications.
- Setup should be performed only in trusted, stable repositories.
- Generated Vitest configurations do not inherit application-specific
  Vite settings.
- Generated Vitest configuration files provide framework evidence
  without introducing additional JavaScript source signals.
- Generated smoke tests still contribute to source file counts.
- Generated tests verify infrastructure readiness only.


### Repository analysis

- Analysis uses filenames and selected file contents without executing target
  application code or installing dependencies.
- Framework matches are heuristic signals, not proof of installed or runnable
  testing frameworks.
- Project boundaries are inferred from common build manifests.
- Complex monorepos may require explicit project scope selection in a future
  version.
- Conventional dependency, build, cache, and version-control directories
  are excluded from scanning.
- Symbolic links are not followed during repository traversal.
- The scanner is not a sandbox for hostile or concurrently modified
  filesystems.
- Ambiguous C and C++ header files do not establish a language by themselves.
- Selected files are inspected up to a maximum size of 512 KiB.
- Repository scanning is limited to 100,000 files.
- Each finding retains a maximum of 12 evidence entries.
- Warnings indicate incomplete repository inspection.

### Environment diagnostics

- Executable discovery is read-only by default.
- Version-command execution must be explicitly requested.
- AutoQA does not automatically install development tools.
- AutoQA does not automatically modify system settings.
- Relative and empty PATH entries are excluded from executable discovery.
- Tools outside PATH may not be detected.
- npm may add project-local executables to PATH during command execution.
- Windows command shims can be discovered but are not directly executed
  for version checking.
- Recognized Windows Store application alias paths are not executed.
- Selected tools are discovery-only, even when version checks are enabled.
- Version commands are executed without requesting a shell.
- Each version command has a three-second child-process timeout.
- Captured output is limited to 32 KiB per output stream.
- Reported version output is limited to 4,096 characters.
- Version execution is not sandboxed and may have tool-specific side effects.
- Process timeouts do not guarantee termination of every descendant process.
- A detected executable does not guarantee that it is usable or compatible.
- The reported architecture is the architecture of the running Node.js
  process, which may differ from the underlying hardware.
- WSL may inherit Windows PATH entries. AutoQA can therefore discover
  Windows-hosted tools from within WSL. Discovery does not guarantee
  that these tools are executable or compatible with Linux.
- On macOS, gcc and g++ may invoke Apple Clang rather than GNU
  compilers. Registry labels identify expected executable names,
  while version output reflects the actual executable response.
- Operating system executable stubs may be detected even when the
  underlying development toolchain is unavailable.
- Cross-platform verification of v0.2.0 was completed on x64
  environments. ARM64 compatibility remains unverified.

## Development workflow

The project uses the following branching strategy:

| Branch | Purpose |
| --- | --- |
| main | Stable releases |
| dev | Ongoing development and integration |
| feature/* | New functionality |
| refactor/* | Code readability and maintainability improvements |
| fix/* | Defect corrections |
| docs/* | Documentation changes |

Development pull requests target dev.

Release pull requests target main from dev.

The default repository branch is dev to reduce the likelihood of accidentally
merging unfinished development changes into main.

## Coding standards

- Maintain an 80-character source code and test line-length target.
- Use descriptive comments for non-obvious logic.
- Use JSDoc documentation for public functions and interfaces.
- Prefer descriptive variable and function names.
- Maintain modular and extensible architecture.
- Preserve existing functionality during refactoring.
- Add regression tests for new functionality and defect corrections.
- Verify automated tests and TypeScript compilation before merging changes.

Generated files and configuration strings that cannot reasonably be split
across multiple lines are exceptions to the line-length target.

## Development roadmap

### v0.1.0 — Repository analysis and setup planning

- Core TypeScript architecture.
- Command-line interface.
- Fourteen language detection adapters.
- Repository and framework analysis.
- Mixed-language project detection.
- Read-only testing setup recommendations.
- Initial automated regression tests.

### v0.2.0 — Environment diagnostics

- Development tool registry.
- Language-specific environment profiles.
- Cross-platform PATH discovery.
- Required and optional tool classification.
- Alternative tool group evaluation.
- Optional version checking.
- Execution timeouts and output limits.
- Environment reporting and recommendations.
- Human-readable and JSON diagnostics.
- Automated diagnostics regression tests.

### v0.3.0 — Automated testing infrastructure setup

- Infrastructure generators for JavaScript, TypeScript, and Python.
- Vitest and pytest configuration generation.
- Infrastructure smoke test generation.
- Dry-run previews and explicit file creation authorization.
- Generated path validation and filesystem conflict detection.
- Existing testing framework preservation.
- Create-only file operations and repeated setup protection.
- Human-readable and machine-readable setup reports.
- Automated infrastructure regression testing.
- Live generated infrastructure verification.

### Future development

- Testing infrastructure generators for all supported languages.
- Automated test template generation.
- Unified automated test execution.
- Timestamped test evidence collection.
- Test coverage analysis.
- Standardized test result reporting.
- CI/CD workflow generation.
- Database testing.
- REST API and GraphQL testing.
- Accessibility testing.
- Mobile application testing.
- Performance testing.
- Infrastructure and container testing.
- Optional AI-assisted test generation.
- Static code analysis and requirements-based test recommendations.

The project is developed incrementally, with automated verification before
introducing additional functionality.

## Contributing

Contributions should preserve the project's modular architecture, safety
principles, and automated regression coverage.

New features should include descriptive documentation, appropriate automated
tests, and verification of existing functionality.

Development pull requests should target the dev branch.

## License

AutoQA Toolkit is distributed under the MIT License.

See the LICENSE file for details.