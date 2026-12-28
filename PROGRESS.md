# CELL progress

This file is the dated record of what the official line can do. The language model stays in [README.md](README.md) and in `docs!vision.md`. A sentence here is a fact of the repository on that date. It is not a promise that the next phase is already running.

Project page: [umainnovation.com/cell](https://www.umainnovation.com/cell.html).

## Cell 0.3.0 — source freeze

The compiler, standalone Machine and Studio share a source baseline with domain-aware channels, dynamic orderings, cyclic Kernels, programmable FIFO forwarding and optional recovery services. The [release notes](CHANGELOG.md) describe scope and migration. Documentation tests run the [manual](docs/kernel.md) and [programming guide](docs/guida.md) examples. Earlier entries below preserve their original dates.

## 7 December 2026 — named and anonymous strings

Each anonymous string occurrence creates its own sequential tissue with a compiler-assigned numeric identifier. A named declaration binds the string tissue to the source label for later stimulation.

## Cell 0.3.0 — source freeze

The compiler, standalone Machine and Studio share a source baseline with domain-aware channels, dynamic orderings, cyclic Kernels, programmable FIFO forwarding and optional recovery services. The [release notes](CHANGELOG.md) describe scope and migration. Documentation tests run the [manual](docs/kernel.md) and [programming guide](docs/guida.md) examples. Earlier entries below preserve their original dates.

## 7 December 2026 — device source files

Video, Audio, Printer, Keyboard and Mouse have their own `.cell` files under `devices/`. The text-to-pixel cell is `library/RasterizeText.cell`. Parenthesized names load files and bracketed names reuse existing declarations when composing tissues.

## Cell 0.3.0 — source freeze

The compiler, standalone Machine and Studio share a source baseline with domain-aware channels, dynamic orderings, cyclic Kernels, programmable FIFO forwarding and optional recovery services. The [release notes](CHANGELOG.md) describe scope and migration. Documentation tests run the [manual](docs/kernel.md) and [programming guide](docs/guida.md) examples. Earlier entries below preserve their original dates.

## 7 December 2026 — text rendering

The `VIDEO-TEXT` tissue receives the ordered text stimulus. `RasterizeText` builds a monochrome frame from elementary Kernel operations and sends it to `Video`. Device metadata is declared outside the Kernel. `hello-cell`, `contatore` and `dispositivi` use this path. Cell Studio shows the frame on the transfer and at the video device.

## Cell 0.3.0 — source freeze

The compiler, standalone Machine and Studio share a source baseline with domain-aware channels, dynamic orderings, cyclic Kernels, programmable FIFO forwarding and optional recovery services. The [release notes](CHANGELOG.md) describe scope and migration. Documentation tests run the [manual](docs/kernel.md) and [programming guide](docs/guida.md) examples. Earlier entries below preserve their original dates.

## 7 December 2026 — local editor

Cell Studio runs locally with `node src/editor/server.mjs`. It opens editable examples and records a run from the compiler and runtime. The trace shows values on bonds and sends, cell activations and output. The inspector follows the selected event through Dream, Kernel, Fitness and Cuore.

## Cell 0.3.0 — source freeze

The compiler, standalone Machine and Studio share a source baseline with domain-aware channels, dynamic orderings, cyclic Kernels, programmable FIFO forwarding and optional recovery services. The [release notes](CHANGELOG.md) describe scope and migration. Documentation tests run the [manual](docs/kernel.md) and [programming guide](docs/guida.md) examples. Earlier entries below preserve their original dates.

## 7 December 2026 — device tissues

The design now calls for an executable initialization file that sizes the monitor tissue from the screen resolution, with a text library above it. For audio, the design calls for cloning the driver-facing cell to serve concurrent voices and keeping generated note samples in Dream for reuse. These mechanisms are design decisions beyond the device adapters currently available.

The bootstrap exposes video, audio and printer as output tissues, and keyboard and mouse as input tissues. Each tissue is represented by one cell. `hello-cell` and `contatore` use the video tissue, `brilla` sends its frequencies to the audio tissue, and `dispositivi.cell` shows input stimuli passing through cells to video and a printer preview. Keyboard and mouse events are simulated by the CLI. The numeric factorial example still uses the existing opcode runner.

## 5 December 2026 — cellular functions

The work in this repository is the compiler. It must execute programs written in Cell. A file in `examples/` is a program. The compiler creates the cells of that program, writes the bonds, sends the stimulus, and each reached cell executes its own code.

The signs listed on the papers as operators are cellular functions. `=`, `..`, `.`, `n`, and `-1`, and the two readings of the parentheses, stay the record of 3 December 2026. On a label those parentheses order the stimuli. Otherwise they define a cell.

Creating a label describes the bonds while the cells are created. The stimulus then follows those bonds. The line he writes is `[somma](n-1=n) = (1)(2)(+)`. The values 1 and 2 arrive at the cell `(+)`. Writing `=[somma]` stimulates `(+)` to release output.

Using `(1)`, the Cell compiler builds a cell that returns the value 1 when it is stimulated. A symbol cell is written `('a')`. A cell is composed of areas, and an area can be defined. The creation schema names Dream, Fitness, and Kernel. The papers already draw a kernel, a stream, an input, an output, and a dream. He does not say that those drawings are these areas. The bootstrap does not yet compile the ordinatore `(n-1=n)`. `[somma]` is the name of that example.

`examples/brilla.cell` is the seven notes, a pause, the attacks of the phrase, and a second sequence of other cells. `node src/cellc/cli.mjs run examples/brilla.cell --out build` creates a cell object for each one. The object has those areas and the heart, which is an area like Dream and Fitness. The heart identifies the input bonds and the output bonds. The notes do not define it, so the ordinatore `(1..n)` creates a sequential bond from each cell to the next, on the output of the sender and on the input of the receiver. The synapse is the other cell. A repeated note is the same object. A stimulus, null or any other, arrives on an input bond left open on one side of the first cell, and then follows the bonds. On 5 December 2026, after the bonds of each sequence, the compiler settles the bonds still open according to the ordinatore of the labels. `run` executes each reached cell. `SOUND` keeps sounding that frequency. `DELAY` delays the release of the stimulus, and that wait is the duration. `CLOSE` closes the previous sound. If the sound is not closed, the note continues until another frequency modulates it: legato. The stimulus then leaves on the output bond. There is no audio file of the program. With `n` that open input is on every cell. An output bond left open on one side, when created, lets the stimulus leave outward. The ordinatore does that description only while the cells are created. The Kernel of the reached cell executes its own code. `DELAY` stays in that code and is not a pause of the object. The cell objects are threads opened together, and they run in parallel. If the files already exist, the objects are rebuilt from them and `=` sends only that null stimulus.

`examples/hello-cell.cell` is `('Hello')`. The compiler builds one cell for each character, bonded in sequence. A cell whose Kernel is `WRITE` prints the string that arrives.

`examples/contatore.cell` writes the count into dream. Dream is the cell's internal memory. It keeps the table of input and output stimuli and the time between them. When the same input has produced the same output twice and that time is known, the cell fixes the bond and the next stimulus releases the output without the kernel. The count changes at every stimulus, so that bond stays unfixed and the kernel keeps writing the next number. `examples/fattoriale.cell` uses the same dream. `3` is already `6`. `4` runs the opcode, the same pair is measured again, and the following `4` comes from dream. `5` is computed by the opcode.

```text
node src/cellc/cli.mjs run examples/contatore.cell --out build
node src/cellc/cli.mjs run examples/hello-cell.cell --out build
node src/cellc/cli.mjs run examples/brilla.cell --out build
node src/cellc/cli.mjs run build/cellFattoriale --input 3 --input 4 --input 4 --input 4 --input 5
node --test tests/compiler.test.mjs
```

## 4 December 2026 — what runs

The project is a concept with a first local compiler. The draft specification is labeled `CELL-0.2` and is not a transcription of the original papers.

The host is JavaScript on Node, chosen on 27 November 2026.

```text
node src/cellc/cli.mjs compile examples/fattoriale.cell --out build
node src/cellc/cli.mjs run build/cellFattoriale --input 3 --input 4 --input 4 --input 4 --input 5
node --test tests/compiler.test.mjs
```

The examples `examples/fattoriale.cell`, `examples/hello-cell.cell`, and `examples/contatore.cell` are already in the repository. What they do at the end of 5 December is recorded above.

Dream as a network, quorum, liquidity, and the editor are not implemented. `Begin Dream` and `Begin Fitness Code` are optional. The fitness commands are `Clean`, `Clone`, and `Mutation`.

## 3 December 2026 — opcode, symbols, ordinatori

A formed cell executes when a stimulus arrives. Cell, once running, has no startup procedure, and the same cell can have several starts at once, or none. The operator `=` sends the stimulus.

The cell compiles to opcode. The native program is the CVM interpreter. The compiler is later written in Cell. The JavaScript compiler in `src/cellc/` remains the bootstrap until that compiler accepts the current examples. Whether the interpreter itself is later written in Cell stays open.

A symbol used in Cell is a cell. A constant is written `(1)`. `=(1)` sends that cell a null stimulus so it returns a stimulus whose value is 1. The spelling `=1` is a relative index and stays undefined. `('Hello')` is a string, and in Cell that string means the ordered tissue, because every symbol is a cell.

The parentheses after a label are the ordinatore of the stimuli. `..` is the bridge continuity, so `1..4` is `1,2,3,4` and `1..n` is sequentiality. `n` is pure parallelism. A comma list sends in parallel. An ordinatore can contain a sub-ordinatore. He calls these bonds synapses. The bootstrap accepts `(1..n)`, `(n)`, and a place or a span such as `(4..7)`, `(6..n-1)`, and `(n-4)`. It does not yet compile the other ordinatori.

Twenty note attacks of Brilla Brilla la Stellina can be ordered with `1..n`. Duration, rest, octave, a held note, and tempo are still unsaid. The work of 3 December 2026 stops on that attempt. From it the cells will have to evolve to perform the phrase. How they evolve is left for later.

## Next demonstration

Confirmed the same evening: a text stream, then one cell that reads a source and writes `.CELL`, `.CEX`, and `.CBK`. The host only opens the files. The split is opcode. `Line Input #1` today carries a numeric stimulus and the `.CEX` is still source text. The native interpreter program waits until that cell can do the split.

## Earlier record

| Date | What entered the repository |
|---|---|
| 16 October 1998, last digit uncertain | The sheet THE THREAD CELL, among the photographed papers. It refers to Visual Basic and ActiveX. |
| 13 October 2026 | Photographs of the original papers. Committed on 9 November 2026 under `docs/Documentazione originale/`, with a diplomatic transcription beside each photo. |
| 14–18 November 2026 | Vision, technical draft, glossary, and roadmap. Dream stays local memory. The network places work by liquidity toward resilience, not speed. Three agreeing outputs eliminate disagreeing cells. On 17 November the fitness test was stated: less time at equal results, and the same outputs for the same input. |
| 27 November 2026 | First examples loaded. The first demonstration is the local compiler of one counting cell. |
| 3 December 2026 | The decisions in the section above, and the symbol cells in the bootstrap. |
| 4 December 2026 | This file, and the same state on the public page. |
| 5 December 2026 | The signs listed on the papers as operators are cellular functions. The example label `[somma]` shows `(n-1=n)`. The compiler does not yet compile that ordinatore. The compiler runs `hello-cell`, `contatore`, `fattoriale`, and `brilla`. Dream is the cell's internal memory: the input and output table, the time between them, and a cache. `examples/contatore.cell` writes the count into that memory. |

## Still open

Uncertain readings of the papers, and which names belong to the papers rather than to CELL-0.2. What counts as sufficient dream, and which clock measures fitness time. FraAgo's identity, whether two agreeing cells are enough, and the collisions listed in `docs!vision.md` under "Incongruenze ancora aperte". Explicit memory, versioned DNA, controlled evolution in one process, and a two-node migration are later phases. They are not in `src/cellc/`.
