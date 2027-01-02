# Cell 0.4.0-beta.4 · In development

Build this revision from source. See the [conformance guide](../native/README.md#conformità-tra-le-machine) for the comparison procedure. The packages below refer to the [published beta.3](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.4.0-beta.3).

# Cell 0.4.0-beta.3

## Changes since beta.2

The Node.js compiler now validates operands separately, reducing the cost of the first numeric instruction on a cold start. Commas inside casts and quoted symbols stay within their operand.

The Audio tests now start their two-second timeout when the Machine is ready. This fixes the Windows Node.js 24 timeout reported in beta.2. The tests still detect stalled execution. The C and Node.js comparison now checks a complete finite run as well as two cycles of the looping example.

Audio timing, the native scheduler and the CELL/1 format are unchanged. Review exact VERSION checks when upgrading from beta.2.

## Earlier changes in beta.2

The C and Node.js Machines now confirm CPU measurements above 32 ms with two isolated replays and use the median of the three samples. A single spike could previously reject a valid factorial optimization or prevent two consecutive network plans from agreeing during M2 replay. Sustained CPU regressions still block a variant. Replays use recorded Bridge responses and never repeat live deliveries.

Regression tests cover isolated spikes, persistent slowdowns and M2 replay on Windows with Node.js 22. The CELL/1 format is unchanged. Review exact VERSION checks when upgrading from beta.1.

## Native runtime

Cell includes a standalone C17 compiler and Cell Machine. The native CLI compiles trusted `.cell` source to a portable CELL/1 Genome and runs it without Node.js. The Node.js reference Machine and the C Machine both report `0.4.0-beta.3` through `VERSION`.

## Choose a package

| Asset | Intended use |
| --- | --- |
| `cell-0.4.0-beta.3-windows-x64.zip` | Windows on x86-64 |
| `cell-0.4.0-beta.3-linux-x64.tar.gz` | Linux on x86-64 |
| `cell-0.4.0-beta.3-linux-arm64.tar.gz` | 64-bit ARM Linux, including Raspberry Pi OS 64-bit |
| `cell-0.4.0-beta.3-source.zip` | Source, tests, Cell Studio and optional services. Use Node.js 22 or 24. |
| `SHA256SUMS` | SHA-256 digests of the four downloads |

Check the digest before extracting. On Linux run `sha256sum --ignore-missing -c SHA256SUMS` in the download directory and check that the archive you chose reports OK. On Windows compare `Get-FileHash .\cell-0.4.0-beta.3-windows-x64.zip` with its entry in SHA256SUMS. Keep the bundled directories beside the executable.

## First run

From the extracted native package, run the following commands. In PowerShell use `.\cell04.exe` in place of `./cell04`.

```sh
./cell04 --version
./cell04 compile examples/condivisa.cell rete.cellg .
./cell04 run rete.cellg
```

Expect `Cell 0.4.0-beta.3 (C17, CELL/1)` and then `42`. From the source package run `node scripts/start.mjs` to open Studio at http://127.0.0.1:4174/.

## What to try

- Inspect structured signals, typed connectors, dynamic ordering and nested tissue transport across the two runtimes.
- Run multiple Kernels with independent FIFO channels. Compare Dream predictions with Kernel results and try the optional network Fitness examples.
- Test CEL/3 replicas locally. For recovery across process restarts configure the coordinator journal and worker store before starting. The journal covers the commit interval. Live physical inputs need their own replay mechanism.

## Migration and limits

Keep the 0.3.0 source and snapshots. Recompile development Genomes from source, especially programs with ORDER. Review exact VERSION comparisons and test migrations on copies. The native profile covers a subset of Cell. The archive contains 87 examples, while the sources include 96 across both example directories. Native audio and printer outputs are textual previews. Studio, external mTLS gateways and optional monitoring services still use Node.js.

Use trusted programs, checkpoints and peers only. Keep the worker on loopback and use the authenticated gateway for external connections. Read LICENSE (CELL 1.0) before redistribution.
