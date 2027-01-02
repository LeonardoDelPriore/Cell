# Cell release notes

## Cell 0.4.0-rc.1 · In development

The native package now includes all 96 examples. The installed compiler finds its standard library outside the installation directory. The CLI protects source files and distinguishes Genome output from snapshots. Run the package checks before distributing a build. The latest published packages remain [beta.4](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.4.0-beta.4).

## Cell 0.4.0-beta.4 · Prerelease

The [execution checks](scripts/check-examples.mjs) cover both example directories, including bounded loops, clock transitions and two-way Bridge tests. Reactive device handlers and their local replicas wait for the first event in C. Native traces now render VIDEO text and accept an optional fixed UTC timestamp in milliseconds.

The [conformance suite](scripts/check-conformance.mjs) compares the C and Node.js compilers and selected execution states. This release aligns implicit labels, library lookup, startup stimuli and independent output channels. See the [language reference](docs!syntax.md#primo-utilizzo-di-un-nome).

## 0.4.0-beta.3 · Prerelease

[Downloads and upgrade notes](docs/release-0.4.md)

The Node.js compiler now validates operands separately, reducing the cost of the first numeric instruction on a cold start. Commas inside casts and quoted symbols stay within their operand.

The Audio tests now start their two-second timeout when the Machine is ready. This fixes the Windows Node.js 24 timeout reported in beta.2. The tests still detect stalled execution. The C and Node.js comparison now checks a complete finite run as well as two cycles of the looping example.

Audio timing, the native scheduler and the CELL/1 format are unchanged. Review exact VERSION checks when upgrading from beta.2.

## 0.4.0-beta.2 · Prerelease

[Beta.2 release](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.4.0-beta.2)

The C and Node.js Machines now confirm CPU measurements above 32 ms with two isolated replays and use the median of the three samples. A single spike could previously reject a valid factorial optimization or prevent two consecutive network plans from agreeing during M2 replay. Sustained CPU regressions still block a variant. Replays use recorded Bridge responses and never repeat live deliveries.

Regression tests cover isolated spikes, persistent slowdowns and M2 replay on Windows with Node.js 22. The CELL/1 format is unchanged. Review exact VERSION checks when upgrading from beta.1.

## 0.4.0-beta.1 · Prerelease

[Beta.1 release](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.4.0-beta.1) · [Native profile](native/README.md) · [Language reference](docs!syntax.md)

The C and Node.js Machines share the same VERSION. Recompile development Genomes and review comparisons against 0.3.0. The stable 0.3.0 tag remains available.

- Added opt-in live network Fitness and coordinated WAIT fusion across C and Node.js replicas. A veto cancels preparation. A private, opt-in decision journal can resume interrupted commits after coordinator and CEL/3 replica restarts. See [recovery](docs!syntax.md#recupero-del-commit-distribuito). See [distributed Fitness](docs!syntax.md#fitness-coordinata-tra-machine).

- Compiled symbol sequences with shared cell references, keyboard-driven insertion and removal, and parallel n-1=n collectors in C. Added cross-engine tests for repeated positions and custom receivers.
- Added multi-criterion Kernel ORDER in C and portable CELL/1, including nested fields, projections and per-group MIDDLE traversal. Recompile development Genomes that used the earlier scalar ORDER encoding.
- Added non-consuming FIFO snapshots, live Dream traversal, local FIFO and DREAM conversions, and key-only selection on both domains in C and Node.js.
- Added typed `FILTER KEY` iteration over input and output connectors by cell name or local ID in C and Node.js. Address inspection preserves queued stimuli. Explicit input reads consume them.
- Added named output synchronization, independent Audio instances, bounded device traces and a two-cycle C/Node.js comparison of Brilla.
- Added Cell device Kernels, a C17 driver interface, CLI event delivery and destination-local device binding over CEL/3. See [device examples](docs/device-0.4.md).
- Enabled execution of portable CELL/1 Kernels and nested Genomes on the receiving C or Node.js Machine. See the [two-way examples](docs/bridge-0.4.md#eseguire-il-genome-sulla-destinazione).
- Added the [CEL/3 Bridge](docs/bridge-0.4.md) for native and Node.js FIFO exchanges, retry handling and authenticated TLS gateways.
- Added recursive cell and tissue transport in C17. Both runtimes preserve shared members across nested paths and distinguish cellular Dream from collective Dream.
- Added nested and dynamic ordering plans to the C compiler and runtime, including shared paths, relative offsets, live edits and FIFO restoration. Both development runtimes support front insertion from a stimulus with `=+>()`.
- The development Node and C runtimes retain the first operand and record OUT_OF_RANGE for non-finite floating results, invalid Unicode scalars and non-terminating DECIMAL results.
- Added multiprecision arithmetic, casts, logical and bitwise operators, comparisons and complex numbers to the C17 runtime. Two shared programs exercise rounding, domain identity, anomaly propagation and exact fractions.

- Added a local CLI package, a version selector in both guides and a direct Node/C output comparison. The Node development compiler accepts named Kernel definitions and `ANOMALY(KERNEL[i])`.

- Added a standalone [C17 compiler and interpreter](native/README.md) for a subset of Cell and an experimental [binary Genome specification](docs/genome-0.4.md).
- Added conformance tests for ordering, unknown operations, anomaly stacks, domain versions, shared cells, cloning and checkpoint recovery. CTest compares native output with the 0.3 fixtures.

## 0.3.0

Experimental source release for Node.js 20.20.1 or a compatible newer version. Start with the [English](README.md) or [Italian](README.it.md) quick start. The [syntax reference](docs!syntax.md), [Kernel manual](docs/kernel.md) and [programming guide](docs/guida.md) describe this version in Italian.

### Language and execution

- The compiler resolves cells, tissues and libraries. Nested orderings describe sequential and parallel paths. Local feedback and dynamic insertions preserve the distinction between the last tissue member and the end of an inserted sequence.
- Each Kernel cycles independently. Kernels in one cell share its Dream. Channels have independent FIFO queues and domain-aware keys. Scalar, structured and code stimuli travel by value.
- The Kernel supports arithmetic and logic, domain conversion, anomaly tracking, tree operations, filtered traversal, timing, multi-source waits and explicit lifecycle requests.
- Studio provides normal execution, debugging, trace navigation and connections to standalone Machines. Optional Monitor and blockchain services support recovery. See [checkpoints and recovery](docs/recovery.md) and [Monitor coordination](docs/monitor.md).

### Moving from development snapshots

- Check `VERSION` comparisons against `0.3.0`. Give reactive Kernels an explicit `SLEEP;`. Review continuous producers for unconsumed output.
- Each read of `INPUT` consumes one entry. Use `SIGNAL` for the latest read or save a copy in the Dream for other Kernels. Writing `NULL` emits a stimulus. Skip the write to suppress propagation.
- Use `=>+()` to materialize an incoming value as a cell. Use `=>+` for existing elements. Review lifecycle directives such as `NOT CLONE;` because their effect persists across sleep once executed.
- Back up existing state before testing recovery. Verify compatibility on a copy before moving workloads between versions.

### Scope and verification

Run `node --test --test-concurrency=2` from a clean checkout. The [portable examples](tests/fixtures/core-0.3.json) specify expected results. The [documentation tests](tests/documentation.test.mjs) exercise the introductory programs.

The reference implementation uses Node.js. Native execution, installers, general autonomous Kernel evolution and production qualification of distributed deployments remain future work. Multi-host HTTPS testing is pending. Keep services local for evaluation and follow [SECURITY.md](SECURITY.md). The [CELL 1.0 license](LICENSE) remains in effect.
