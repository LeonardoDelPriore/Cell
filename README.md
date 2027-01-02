<img src="assets/logo.svg" width="82" alt="Cell">

# Cell · Cellular Evolutionary Language

## Choose a version

| Version | Use it for | Get started |
| --- | --- | --- |
| 0.4.0-beta.3 · beta | Native CLI for Windows x64, Linux x64 and Linux ARM64. Source includes Studio and the reference Machine | [Packages and migration](docs/release-0.4.md) · [C17 guide (IT)](native/README.md) |
| [0.3.0 · published](https://github.com/LeonardoDelPriore/Cell/releases/tag/v0.3.0) | Studio, debugging, interactive devices and the Node.js examples | [Download source](https://github.com/LeonardoDelPriore/Cell/archive/refs/tags/v0.3.0.zip) and run `node scripts/start.mjs` |

Choose an archive from [GitHub Releases](https://github.com/LeonardoDelPriore/Cell/releases) and verify its digest against `SHA256SUMS`. The native CLI runs without Node.js. For Studio and the mTLS gateway use the beta sources with Node.js 22 or 24.

**0.4.0-beta.4 · In development** · [Release notes](CHANGELOG.md) · [Kernel manual (IT)](docs/kernel.md) · [Programming and AI guide (IT)](docs/guida.md)

**English** · [Italiano](README.it.md) · [Language reference](docs!syntax.md) · [Examples](examples/) · [Contributing](CONTRIBUTING.md)

Cell is an experimental programming language for building networks of small, stateful programs called **cells**. Connect cells into **tissues**, send a stimulus and watch it travel through the network in **Cell Studio**.

The question behind Cell is practical. When a cell has already solved a problem, can it reuse what it learned while preserving the behavior of the program?

## Read your first program

```text
[HELLO] = ('Hello')
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [VIDEO-TEXT]
```

1. `[HELLO]` has five positions and four symbol cells. Both positions for `l` refer to the same cell.
2. `[VIDEO-TEXT]` uses the [RasterizeText cell](library/RasterizeText.cell) to turn symbols into pixels. The ordering `1..n` connects positions in sequence.
3. The leading `=` sends a null stimulus to `[HELLO]`. The resulting text travels to `[VIDEO-TEXT]`.

The [interactive version](examples/hello-cell.cell) adds two keyboard filters. Typing appends a symbol. Backspace detaches the last position.

## Try the native Machine

Extract the whole package and open a terminal in its directory. In PowerShell replace `./cell04` with `.\cell04.exe`. The program prints `42`.

```sh
./cell04 --version
./cell04 compile examples/condivisa.cell rete.cellg .
./cell04 run rete.cellg
```

## Run Studio from source

Clone the repository or download its source from GitHub. The [Kernel instruction set](docs!syntax.md#kernel-03) is available in this experimental source release. Run `node scripts/start.mjs` from the repository root and open [Cell Studio](http://127.0.0.1:4174/). Run `kernel-base.cell` and check for 42, 0, 256, 3 and 1 in order. Ctrl+C stops both services.

Use Node.js 22 or 24. Run the commands from the repository root. The compiler, runtime, editor and test suite use Node's built-in modules.

### Try the command line

```sh
node src/cellc/cli.mjs run examples/fattoriale.cell --out build/factorial --input 3 --input 4 --input 4 --input 5
```

Look for **6, 24, 24, 120** in the output. The [factorial program](examples/fattoriale.cell) starts with `3 = 6` in its **Dream**. The first 4 makes the **Kernel** compute 24. The second 4 recalls the verified result. The first 5 requires a new calculation.

### Watch the network in Studio

Start the Cell Machine in one terminal.

```sh
node src/cellc/server.mjs 5182 M2 M3
```

Start Studio in another terminal.

```sh
node src/editor/server.mjs 4174
```

Open [Cell Studio](http://127.0.0.1:4174/). The interface is currently in Italian. The Machine listens on `127.0.0.1:5182`. The optional names `M2` and `M3` start two local workers.

| Try | What to do | What to observe |
| --- | --- | --- |
| [Hello](examples/hello-cell.cell) | Choose **Esegui** and type in **Tastiera attiva**. | The text grows and shrinks as connections change. |
| [Structured stimulus](examples/stimolo-strutturato.cell) | Debug and inspect `Lettore` in **Dream**. | A single FIFO message carries a nested object. The display shows its frequency, 440. |
| [RNA](examples/rna.cell) | Debug and select **Kernel** on `Destinataria`. | Kernel 1 waits for Kernel 2 to sleep, replaces it and the new code outputs 42. |
| [Factorial](examples/fattoriale.cell) | Enter `3, 4, 4, 5` under **Stimoli di ingresso**, choose **Debug** and select `cellFattoriale`. | Compare the Kernel steps and response times for the two 4s in **Dream**. |
| [Bridge](examples/bridge.cell) | Run with M2 available. Type `+` once, then several characters. | The display identifies the Machine handling each stimulus. |
| [Continuity](examples/continuita.cell) | Close Studio, reopen it and choose **Aggiorna** then **Osserva**. | The Machine keeps running the program while Studio is closed. |

**Pausa** pauses trace playback. **Scarica** saves a local copy of the source. **Termina** stops a program. Keep the Machine process running to reconnect. Use trusted programs and peers in a local development environment.

## How Cell works

```mermaid
flowchart LR
  I["Input FIFO"] --> D{"Verified answer in Dream?"}
  D -->|Yes| O["Output FIFO"]
  D -->|No| K["Run Kernel"]
  K --> L["Learn verified result"]
  L --> O
```

This is the numeric path at the default error tolerance of zero. Each **Entanglement** connects independent queues. **Fitness** can trigger a clone under load. A clone starts with an independent copy of the Dream and empty queues.

The [runtime guide](docs/runtime.md) explains the biological analogy, prediction, timing and the limits of the current implementation.

## Project status

| Available in the prototype | Research directions |
| --- | --- |
| Compiler, CLI, Studio debugger, device modules and interactive examples | A compiler written in Cell |
| Exact recall, experimental numeric prediction and learning in nested numeric sequences | Autonomous execution of entire tissues from their Dream |
| Cloning, lifecycle transitions, communication between Machines and [checkpoint recovery](docs/recovery.md) | Autonomous evolution of Kernel code and reconstruction of evolved source from runtime state |

## Explore the repository

- [Current syntax in Italian](docs!syntax.md) is the reference for language behavior. [Examples](examples/) and [tests](tests/) show what runs today.
- [Compiler and Cell Machine](src/cellc/), [Studio](src/editor/), [devices](devices/) and [library](library/) contain the implementation.
- [Progress](PROGRESS.md), [vision](docs!vision.md), [technical draft](docs!technical-specification.md), [historical glossary](docs!glossary.md) and [roadmap](docs!roadmap.md) explain the project's development.
- The [original papers](docs/Documentazione%20originale/) and [transcriptions](docs/Documentazione%20originale/trascrizioni/) preserve the early designs. See also the [project website](https://www.umainnovation.com/cell.html).

## Build on Cell

Our first milestone is a working language and runtime that other developers can use to build their own architectures. During this phase, founder Leonardo Del Priore and Uma Innovation maintain a single official implementation. We ask developers to build on that implementation and bring proposed changes to the language or runtime back to this project.

Try a small architecture in your own `.cell` files. Define the inputs, connect the tissues, then show what happens when two stimuli arrive close together. Share your design, expected output and any gaps you find through the [contribution guide](CONTRIBUTING.md).

## Participate

For research or teaching, use the [citation metadata](CITATION.cff) and record the commit you tested so readers can reproduce your results.

Run `node --test` from the repository root. Read the [contribution guide](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md) and [security guidance](SECURITY.md) before sharing a report or proposal.

Leonardo Del Priore founded Cell. Uma Innovation develops and funds the project. The [CELL Use License 1.0](LICENSE) permits use, execution and study. It restricts redistribution and forks. The Italian text governs. [GitHub’s terms for public repositories](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#5-license-grant-to-other-users) separately allow forks within the service. Only the project line published by Leonardo Del Priore or Uma Innovation is official.

## Recovery

Run `node src/cellc/cli.mjs serve examples/recovery/a.json` for a persistent Machine. See [recovery examples](docs/recovery.md) for the optional local process monitor and distributed blockchain nodes.

## Distributed monitors

Use the [Cell Monitor guide](docs/monitor.md) and [two-host examples](examples/fleet/) to configure one-way trust, resource limits, coordinated recovery and automatic failover from Cell Studio. The [optional public directory](public-monitor/README.md) relays signed presence messages.
