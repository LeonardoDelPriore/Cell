# Contributing to CELL

Cell has a working compiler, a standalone Cell Machine and a browser debugger. Reports and proposals are welcome in English or Italian. Start with the [English](README.md) or [Italian](README.it.md) guide. Follow the [code of conduct](CODE_OF_CONDUCT.md) and send sensitive reports through the [security process](SECURITY.md).

For Cell 0.4.0-beta.1, update [syntax](docs!syntax.md), the [Kernel manual](docs/kernel.md) and the [programming guide](docs/guida.md) together when behavior changes. Add expected outputs for complete guide programs in [the documentation tests](tests/documentation.test.mjs).

## Reproduce a problem

Use the smallest program that shows the behavior. Include the revision, operating system, Node.js version, inputs, execution mode and expected output. If the problem concerns a timing difference, report the number of stimuli, queue depth and whether the answer came from the Kernel or Dream. Remove private data from traces.

## Native 0.4 changes

Follow the [CMake build and CTest instructions](native/README.md). Keep [CELL/1](docs/genome-0.4.md), the wire identifiers and binary test vectors aligned. Extend the portable tests for each migrated feature.

Use `node scripts/compare-native.mjs PATH_TO_CELL04` to compare both runtimes. Add shared 0.3 examples to `native/examples.txt` and new examples to `native/examples/` with their outputs in `native/expected.json`.

## Verify a change

From the repository root, use Node.js 20.20.1 or a compatible newer release.

```sh
node --test tests/factorial.test.mjs
node --test tests/documentation.test.mjs
node --check src/editor/editor.mjs
node --test
```

The last command runs the complete suite. Integration tests start temporary local servers. For Studio changes, also run the [manual walkthrough](README.md) in both **Esegui** and **Debug**. Record any checks you could not run.

## Keep the public description accurate

- Update [the syntax reference](docs!syntax.md) in the same change as a language rule. It is the authoritative reference. Preserve the original papers and dated historical accounts.
- Write a general rule and test it with different names or inputs. Keep examples executable through the regular compiler and runtime.
- Add an expectation in [the standalone suite](tests/standalone.test.mjs) when adding a program to [examples](examples/).
- Keep both introductions aligned. Update the [runtime guide](docs/runtime.md) when behavior changes. Separate current features, experiments and proposals.
- Keep public examples free of machine-specific paths, access tokens and generated build output.

## Build an architecture with Cell

Our first milestone is a functional language and runtime that developers can use for their own architectures. The project maintains one official implementation and asks contributors to avoid forks. Start with your own `.cell` program. You can participate through an issue without creating a fork or submitting code.

Describe the problem, draw the connections between tissues and show a small input and output trace. Explain which decisions belong to your application and which would require a change to Cell. For a proposed language change, include a minimal program that demonstrates the missing behavior.

## Before implementing a feature
1. Open an issue describing the problem and intended behavior.
2. Explain whether the proposal reflects the original vision or is a new implementation choice.
3. Discuss compatibility, security, migration, memory, and evolution implications where relevant.
4. Prefer small, testable proposals.

## Development expectations
- Include tests for behavior changes.
- Document breaking changes.
- Avoid presenting conceptual syntax as implemented syntax.
- Do not execute migrated code outside a sandbox or trust a peer merely because it is discoverable.

## Pull requests
Keep changes focused and explain how they advance a roadmap milestone.

A pull request is a contribution to the official line maintained by Leonardo Del Priore and Uma Innovation. It is not permission to publish a fork or another official line.

## License of contributions
By submitting a contribution to the official repository, you grant Leonardo Del Priore and Uma Innovation the rights stated in section 5 of the [CELL Use License 1.0](LICENSE): a perpetual, irrevocable, worldwide, royalty-free, non-exclusive license to use, reproduce, modify, and distribute that contribution as part of the official project. You state that you hold the rights required for this grant. The project license does not give contributors a right to fork CELL.
