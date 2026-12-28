# Cell release notes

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
