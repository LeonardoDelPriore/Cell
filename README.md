# CELL — Cellular Evolutionary Language

**Status, 7 December 2026.** Concept, with a first local compiler. That compiler executes programs written in Cell. The files in `examples/` are programs. The draft specification is `CELL-0.2`. It is not a transcription of the original papers. The operators inside parentheses, `=`, `..`, `.`, `n`, and `-1`, are the record of 3 December 2026. On a label they order the stimuli, and otherwise the parentheses define a cell. On 5 December 2026 the signs listed on the papers as operators are cellular functions. The compiler does not yet compile the ordinatore `(n-1=n)`. `[somma]` is the name of that example.

| | |
|---|---|
| Runs locally | `examples/fattoriale.cell`, `examples/hello-cell.cell`, `examples/contatore.cell`, `examples/brilla.cell`, `examples/dispositivi.cell`, and `tests/compiler.test.mjs` |
| Host | JavaScript on Node, chosen 27 November 2026 |
| 3 December 2026 | A cell compiles to opcode. The native program is the CVM interpreter. The compiler is later written in Cell. A symbol is a cell. `('Hello')` is an ordered tissue. The bootstrap accepts `(1..n)`, `(n)`, and a place or a span such as `(4..7)`, `(6..n-1)`, and `(n-4)`. It does not yet compile the other ordinatori. |
| 5 December 2026 | The signs listed on the papers as operators are cellular functions. `[somma](n-1=n) = (1)(2)(+)` brings 1 and 2 to `(+)`. `=[somma]` stimulates `(+)` to release output. The compiler does not yet compile the ordinatore `(n-1=n)`. `[somma]` is the name of that example. It accepts the ordinatore of the labels. Dream is the cell's internal memory: the input and output table, the time between them, and a cache. `examples/contatore.cell` writes the count into that memory. |
| Not in this compiler | Dream as a network, quorum, liquidity, the editor |
| Next | A text stream, then one cell that reads a source and writes `.CELL`, `.CEX`, and `.CBK` |

The dated record is [PROGRESS.md](PROGRESS.md). The same state is on the public page [umainnovation.com/cell](https://www.umainnovation.com/cell.html). The model below is the language, not a claim that the compiler already does all of it.

CELL is a research project exploring a programming language and runtime in which the unit of computation is a cell:

- executable code;
- a structured, evolvable representation called **DNA**;
- memory, with dream as the original name for associative memory;
- a neural network inside dream, which does not assign fitness and does not place work;
- liquidity: any cell computation can live on any connected machine able to run it, placed for resilience rather than speed.

The concept originated as an earlier design, preserved in photographs under `docs/Documentazione originale/` and in the author's later recollection. One sheet, THE THREAD CELL, refers to Visual Basic and ActiveX; the written date reads 16/10/1998 and the last digit is uncertain. Diplomatic transcriptions sit beside the photographs in `docs/Documentazione originale/trascrizioni/`. This repository aims to keep that record separate from a testable modern specification and prototype.

> The syntax sketches below are proposals. The basic example is `examples/fattoriale.cell`, compiled by `src/cellc/`. It is not the whole language.

## First compiler

```text
node src/cellc/cli.mjs compile examples/fattoriale.cell --out build
node src/cellc/cli.mjs run build/cellFattoriale --input 3 --input 4 --input 4 --input 4 --input 5
node --test tests/compiler.test.mjs
```

The first `3` is already in the dream table, so the answer is `6`. `4` is a neural weight: the opcode runs, the answer is `24`, the same pair is measured again, and the following `4` comes from dream in fewer steps. `5` is absent, so the opcode computes `120` and the network grows.

## Core idea

A cell's **DNA is the executable code itself**. The runtime can replicate DNA into operational instances and let them live on any connected machine able to run them. Placement seeks a resilience equilibrium, not the fastest machine. A cell answers first from its genotype and later from dream. Three cells that return the same output for the same input define the accepted answer; cells that disagree are eliminated. A stimolo is an input. On 3 December 2026 a formed cell executes when a stimulus arrives: Cell, once running, has no startup procedure, and the same cell can have several starts at once, or none. The operator `=` sends the stimulus. The operators inside parentheses, including `..`, `.`, `n`, and `-1`, are that evening's record: on a label they order the stimuli, and otherwise the parentheses define a cell. On 5 December 2026 the signs the papers list as operators are cellular functions. `(+)` is the cell of the function `+`. Dream is the cell's internal memory. It keeps the table of input and output stimuli and the time between them, and it can fix that bond and release the output without the kernel. A cell can be defined as `(1)` or as `('a')`, and it is composed of areas that can be defined. The creation schema names the areas Dream, Fitness, and Kernel. The papers already draw a kernel, a stream, an input, an output, and a dream, and he does not say that those drawings are these areas. Using `(1)`, the compiler builds a cell that returns the value 1 when it is stimulated. Creating a label describes the bonds while the cells are created. The stimulus then follows those bonds. `[somma](n-1=n) = (1)(2)(+)` brings the values 1 and 2 to `(+)`, and `=[somma]` stimulates `(+)` to release output. A program that does only `=fattoriale` has that send as the startup of the project. The chain `=(1)=(2)=.` sends from cell `(1)` to cell `(2)` and then to `.`. The dot is the first cell of that chain: here `(1)`, so the signal of 1 and 2 returns and does not end. In `=qui=quo=qua=.` the dot is `qui`. `(1)` is only the cell whose constant is one. A label is named `[STRINGAHELLO](1..n) = ('h') = ('e') = ('l') = ('l') = ('o') =`. `(1..n)` next to the label is the ordering of the signals of the tissue. Without that ordering each cell would create its input non-deterministically, and the result could be any anagram and any combination of `'hello'`. `stringaHello` releases one coordinated stimulus whose bytes represent `'Hello'`. The same evening `('Hello')` is a string, and in Cell that string means this tissue, because every symbol is a cell. A name such as `TAG1` is a variable chosen at random to hold the concept, not a word of the language. The parentheses after a label are the ordinatore of the stimuli in the chain. `..` is the bridge continuity, so `1..4` is `1,2,3,4` and `1..n` is sequentiality. `n` is pure parallelism, and `=` inside the ordinatore says where the stimuli go. A comma list sends in parallel: in `1,4,6=n=3,4,2` the places `1`, `4`, and `6` send together to `n`, and `n` sends together to `3`, `4`, and `2`. An ordinatore can contain a sub-ordinatore in a further pair of parentheses. He calls these bonds synapses. Twenty note attacks of Brilla Brilla la Stellina can be ordered with `1..n`. Duration, rest, octave, a held note, and tempo are still unsaid. From this example the cells will have to evolve to perform the phrase. How they evolve is left for later. `[SOMMA](n-1=n) = (1) = (2) = (+)` puts all the stimuli of the chain on the last element in parallel, and in human form that label is the sum of two numbers. `1..n-1=n` is that gathering in sequence. A human subtraction uses that sequential ordinatore, because the operation is not commutative and the sequence determines the result. The ordinatori are characteristics of the cells and initialize their bonds. A bond lives in the heart of a cell. It can be single or multiple, defined by the code or predefined by the label ordinatori, and it can mutate. A constant of characters is a cell too. His first example is `'hello word'`. A string cell is a tissue of character cells: `'Hello world'` answers `=('Hello world')` with `=('H')`, `=('e')`, `=('l')`, and so on, sent from 1 to n, and that sequence is the final output list. The compiler generates it with the characteristics a cell already has. The names tissue, organ, and individual are a view for a human reader. CELL is not limited to that nesting: separate cells may live in higher groups, and the system duplicates the whole. A program starts with one cell. The more input it receives, the faster the environment reproduces it; if the environment fills, the cell is pushed to seek other places to live. More input on an area, more the network develops there. A human-only editor in the CVM designs the language and navigates the network in three dimensions, showing resilience, functions, and the dream of a selected area. The programmer and a specialized AI may both edit cell opcode. The environment gives fitness priority to the heavier tissues. A weight there is an opcode function that starts defined and can change, not a constant number. On 17 November 2026 the measure of that judgment was stated. The kernel tests a sample by level against the dream accumulated there. A system that is just starting hardly has significant mutations. When dream is sufficient, groups that win 90% or 100% of the results can be sent to test and mutated again. True fitness is less time at equal results, and the same outputs for the same input. Validation stays on the cells, so a tissue still works when each cell lives on its own machine. Bounded mutations stay a separate proposal.

## Project principles

1. **The cell is the unit** — code, DNA, and memory belong to a cell. The early recollection spoke of functions. The papers and the working definition use the cell.
2. **Peer-to-peer execution** — compatible nodes can exchange work without requiring every execution to pass through one central server.
3. **Liquidity** — a computation can live on any connected machine able to run it. The network weighs itself and moves work toward resilience, not speed.
4. **Controlled evolution** — a mutation under test is kept when it returns the same outputs for the same input and, among those results, takes less time. Placement across machines seeks resilience.
5. **Inspectable behavior** — versions, migrations, and evolution events should be traceable and reproducible where possible.
6. **Safety first** — remote code is untrusted by default; capabilities and resource limits must be enforced by the runtime.

## Examples

The files in `examples/` are programs written in Cell. The compiler executes them. `examples/hello-cell.cell` is the string `('Hello')`: one cell for each character, bonded in sequence, and a cell that writes that string to the screen. `examples/contatore.cell` writes the count into dream. Dream keeps the table of input and output, the time between them, and can fix that bond and release the output without the kernel. `examples/fattoriale.cell` writes the constant one as `(1)`, and the compiler builds the cell of that one. The dream table `3 = 6` stays. They use the same compiler. `examples/brilla.cell` defines the seven notes, a pause, the attacks of Brilla Brilla la Stellina, and a second sequence of other cells. `node src/cellc/cli.mjs run examples/brilla.cell --out build` creates one cell object for each cell the first time. Each object has the areas Dream, Fitness, Kernel, and the heart, the stream, the input and output channels, and the genotype. The heart identifies input bonds and output bonds. The notes do not define it, so the ordinatore `(1..n)` creates a sequential bond from each cell to the next. The synapse points at the other cell. A stimulus, null or any other, arrives on an input bond left open on one side, on the first cell, and then follows the bonds. On 5 December 2026, after the bonds of each sequence, the compiler settles the bonds still open according to the ordinatore of the labels. The ordinatore does not steer it after creation. The reached cell executes its own Kernel code. `SOUND` keeps sounding that frequency. `DELAY` delays the release of the stimulus, and that wait is the duration. `CLOSE` closes the previous sound. If it is not closed, the note continues until another frequency modulates it: legato. `DELAY` stays in that code and is not a pause of the object. The cell objects are threads opened together, and they run in parallel. The next run, if those files already exist, rebuilds the objects from the files and sends only the null stimulus. `Begin Dream` and `Begin Fitness Code` are optional. The fitness commands are `Clean`, `Clone`, and `Mutation`.

### Device tissues

The device definitions live in separate `.cell` files under [`devices/`](devices/). In a tissue declaration, `[Name]` refers to a declaration already in scope, and `(Name)` loads `Name.cell`. The CLI searches next to the referencing source, then in `devices/` and `library/`. Cell Studio resolves the project libraries. The hardware files are `Video.cell`, `Audio.cell`, `Printer.cell`, `Keyboard.cell` and `Mouse.cell`. The text-to-pixel cell lives in [`library/RasterizeText.cell`](library/RasterizeText.cell). Recompile or use a fresh output directory to apply changes to a library source when running from the CLI.

`hello-cell` and `contatore` send text through the `VIDEO-TEXT` tissue, which sends a bitmap to `Video`. Cell Studio displays the pixels carried by that stimulus. In `brilla`, the melody and accompaniment send frequencies to a shared audio tissue. `dispositivi.cell` routes keyboard and mouse events to cells, video, and a printer preview.

```sh
node src/cellc/cli.mjs run examples/dispositivi.cell --out build/dispositivi --keyboard "Ciao" --mouse "10,20"
```

The bootstrap uses console video, Windows audio, a printer preview, and simulated keyboard and mouse events. The device design extends this with an initialization file that builds tissues from the hardware, a text library over a monitor tissue with one cell per pixel, and audio voices that use cellular cloning and reuse note samples from Dream. Use a fresh output directory to rebuild examples compiled before adding device tissues. See [the language syntax](docs!syntax.md).

## Editor locale

Avvia `node src/editor/server.mjs` e apri [Cell Studio](http://127.0.0.1:4174). Puoi scegliere un esempio o aprire un file `.cell`, modificare il sorgente, eseguirlo e scaricarne una copia. Usa **Stimoli di ingresso** per gli esempi numerici, tastiera e mouse.

**Esegui** avvia il programma e segue la propagazione. **Pausa**, **Riprendi** e le frecce controllano la vista della traccia. Con un programma collegato a `[KEYBOARD]`, puoi premere caratteri nel campo **Tastiera attiva** mentre il programma gira. **Termina** chiude la sessione e conserva la traccia visibile. Ogni layer mostra le cellule e i sottotessuti che appartengono al tessuto. Seleziona un tessuto per concentrarti sul suo layer e sui legami verso l’esterno. L'ispettore mostra Dream, codice Kernel, regole Fitness e i legami nella vista Entanglement. I dati dei legami seguono la posizione nella traccia. La riproduzione audio del debugger serve ad ascoltare gli stimoli registrati e usa la cadenza della traccia.

## Repository layout

```text
.
├── README.md
├── PROGRESS.md
├── LICENSE
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
├── docs!vision.md
├── docs!technical-specification.md
├── docs!roadmap.md
├── docs!glossary.md
├── docs!syntax.md
├── examples/
│   ├── hello-cell.cell
│   ├── contatore.cell
│   ├── fattoriale.cell
│   └── brilla.cell
├── src/
│   └── cellc/                   compiler: it executes programs written in Cell
├── tests/
│   └── compiler.test.mjs
├── assets/
│   └── logo.svg
└── docs/
    └── Documentazione originale/    49 photographs of the original papers
        └── trascrizioni/            one transcription per photograph, each opening with the photo
```

The first compiler is in `src/cellc/`. The specification files are in the repository root; their names contain `!`.

## Roadmap

- [x] Record the author's later recollection and a first technical draft.
- [x] Photograph the original papers.
- [x] Transcribe the photographed papers beside the original photos.
- [ ] Confirm uncertain readings and which names belong to the papers rather than to CELL-0.2.
- [x] Build a local compiler for one counting cell.
- [ ] Extend that compiler beyond the counting cell. Confirmed on 3 December 2026: a text stream, then one cell that reads a source and writes `.CELL`, `.CEX`, and `.CBK`. The same evening a symbol is a cell, a constant is written `(1)`, and `=(1)` sends that cell a null stimulus so it returns a stimulus whose value is 1. `('Hello')` is a string and means the ordered tissue, because every symbol is a cell. The parentheses after a label are the ordinatore. `..` is the bridge continuity, so `1..4` is `1,2,3,4` and `1..n` is sequentiality. `n` is pure parallelism, and `n-1=n` puts all the stimuli of the chain on the last element in parallel. A comma list such as `1,4,6=n=3,4,2` sends in parallel. An ordinatore can contain a sub-ordinatore in a further pair of parentheses. He calls these bonds synapses. Twenty note attacks of Brilla Brilla la Stellina can be ordered with `1..n`. Duration, rest, octave, a held note, and tempo are still unsaid. From this example the cells will have to evolve to perform the phrase. How they evolve is left for later. `1..n-1=n` is that gathering in sequence. A human subtraction uses it because the sequence determines the result. The ordinatori initialize bonds inside the heart of a cell, and a bond can mutate. On 5 December 2026 the signs listed on the papers as operators are cellular functions. The operators inside parentheses, `=`, `..`, `.`, `n`, and `-1`, stay the record of 3 December 2026. On a label those parentheses order the stimuli. Otherwise they define a cell. Creating a label describes the bonds while the cells are created. The stimulus then follows those bonds. `[somma](n-1=n) = (1)(2)(+)` brings 1 and 2 to `(+)`. `=[somma]` stimulates `(+)` to release output. A cell is composed of areas that can be defined. The creation schema names the areas Dream, Fitness, and Kernel. The papers already draw a kernel, a stream, an input, an output, and a dream, and he does not say that those drawings are these areas. The compiler does not yet compile the ordinatore `(n-1=n)`. `[somma]` is the name of that example. The same day dream is the cell's internal memory: the input and output table, the time between them, and a cache. `examples/contatore.cell` writes the count into that memory. `examples/hello-cell.cell` prints the string with `WRITE`.
- [x] Confirm the rule of 3 December 2026: the cell compiles to opcode, the native program is the CVM interpreter, and the compiler is later written in Cell.
- [ ] Add explicit memory and versioned DNA representations.
- [ ] Prototype controlled evolution in a single process.
- [ ] Implement a two-node migration proof of concept.
- [ ] Add authentication, sandboxing, resource limits, and migration tests.

## Contributing

Early contributions should focus on discussion and specification before implementation. Please open an issue for proposed language features or architecture changes and explain the problem they solve.

## Stewardship

Leonardo Del Priore is the founder. Uma Innovation develops the project and provides its economic support. The only official line of CELL is the one they publish.

## License

CELL is free to use, run, and study under the [CELL Use License 1.0](LICENSE). The license reserves copyright to Leonardo Del Priore and Uma Innovation. It does not allow a public fork, a redistributed modified version, or any copy presented as official. It is not an open-source license.
