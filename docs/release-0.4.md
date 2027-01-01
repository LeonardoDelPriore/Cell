# Cell 0.4.0-beta.1

This prerelease introduces a standalone C17 compiler and Cell Machine. The native CLI compiles trusted `.cell` source to a portable CELL/1 Genome and runs it without Node.js. The Node.js reference Machine and the C Machine both report `0.4.0-beta.1` through `VERSION`.

## Choose a package

| Asset | Intended use |
| --- | --- |
| `cell-0.4.0-beta.1-windows-x64.zip` | Windows on x86-64 |
| `cell-0.4.0-beta.1-linux-x64.tar.gz` | Linux on x86-64 |
| `cell-0.4.0-beta.1-linux-arm64.tar.gz` | 64-bit ARM Linux, including Raspberry Pi OS 64-bit |
| `cell-0.4.0-beta.1-source.zip` | Source, tests, Cell Studio and optional services. Use Node.js 22 or 24. |
| `SHA256SUMS` | SHA-256 digests of the four downloads |

Check the digest before extracting. On Linux run `sha256sum --ignore-missing -c SHA256SUMS` in the download directory and check that the archive you chose reports OK. On Windows compare `Get-FileHash .\cell-0.4.0-beta.1-windows-x64.zip` with its entry in SHA256SUMS. Keep the bundled directories beside the executable.

## First run

From the extracted native package, run the following commands. In PowerShell use `.\cell04.exe` in place of `./cell04`.

```sh
./cell04 --version
./cell04 compile examples/condivisa.cell rete.cellg .
./cell04 run rete.cellg
```

Expect `Cell 0.4.0-beta.1 (C17, CELL/1)` and then `42`. From the source package run `node scripts/start.mjs` to open Studio at http://127.0.0.1:4174/.

## What to try

- Inspect structured signals, typed connectors, dynamic ordering and nested tissue transport across the two runtimes.
- Run multiple Kernels with independent FIFO channels. Compare Dream predictions with Kernel results and try the optional network Fitness examples.
- Test CEL/3 replicas locally. For recovery across process restarts configure the coordinator journal and worker store before starting. The journal covers the commit interval. Live physical inputs need their own replay mechanism.

## Migration and limits

Keep the 0.3.0 source and snapshots. Recompile development Genomes from source, especially programs with ORDER. Review exact VERSION comparisons and test migrations on copies. The native profile covers a subset of Cell. The archive contains 87 examples, while the sources include 96 across both example directories. Native audio and printer outputs are textual previews. Studio, external mTLS gateways and optional monitoring services still use Node.js.

Use trusted programs, checkpoints and peers only. Keep the worker on loopback and use the authenticated gateway for external connections. Read LICENSE (CELL 1.0) before redistribution.
