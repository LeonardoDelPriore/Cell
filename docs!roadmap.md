# CELL Roadmap

## Phase 0 — Preserve the idea
- Capture the author's recollection of the early design.
- Keep the photographed papers in `docs/Documentazione originale/` separate from CELL-0.2 proposals. The recollection, the printed manual, and the handwritten notes do not use the same names.
- Transcribe those papers into the repository. A diplomatic transcription of all 49 photographs is in `docs/Documentazione originale/trascrizioni/`, each file opening with its photograph. Integrating that text into the new notes, and settling uncertain readings, is still open.
- Mark original concepts separately from new engineering decisions.
- Draft a working definition that keeps the papers and the later recollection apart. Drafted on 14 November 2026 in `docs!vision.md`. On 15 November 2026 Leonardo decided the split: a cell's behavior stays written, dream stays local memory, and the network places work by liquidity toward resilience rather than speed. Later the same day he called dream the cytoplasm, set maturation from genotype answers to faster dream answers and then a subdivision, and set a quorum: three agreeing outputs eliminate disagreeing cells. He then scaled dream across groups. Later still, tissues nest, each level has its own dream, and each dream is the built neural network, the memory, and the response time. Many tissues and inter-tissues form an organ. Many organs form an individual. Every further abstraction still has a dream. Fitness stays with the environment and prefers heavier tissues, in a pyramid. A weight is an opcode function, initially defined and able to change, not a constant. Which function ranks above another is not an authorial choice of a named opcode: the kernel can mutate, and a mutant wins only if it responds better inside the global function. On 17 November 2026 he stated that test. The kernel tests a sample by level against the accumulated dream. Significant mutations hardly occur at the start. When dream is sufficient, groups that win 90% or 100% of the results can be sent to test and mutated again. True fitness is less time at equal results, and the same outputs for the same input. Validation stays on the cells, so a tissue can span one machine per cell. The biological names are a human reading aid. A program starts with one cell; the classic first problem he names is a cell that knows how to count. Input makes the CVM reproduce it faster, and saturation pushes it to seek other places. On 17 November 2026 a stimolo was defined as an input. The CVM also has a human-only editor: three-dimensional navigation of resilience and functions, optional coloring, and a view of the dream of a selected area. The programmer and a specialized AI may both edit cell opcode. The editor stays human. FraAgo's identity, whether two agreeing cells are enough, and whether tessuto is the old cellular group remain open. So do the collisions still open in `docs!vision.md` under "Incongruenze ancora aperte": input against resilience, acceptance before three cells, what "identical" means, dynamic opcode against a persisting weight, whether a changing weight is still a constant cell. On 3 December 2026 a symbol was stated to be a cell and `(1)` the constant notation; the relative index `=1` stays unwritten, macro-group against tissues of tissues. The first demonstration, chosen on 27 November 2026, is the local compiler of one counting cell. What counts as sufficient dream, and which clock measures fitness time, are unsaid.
- Publish the vision and foundational specification.

## Phase 1 — Local language prototype
- Select an implementation language. On 27 November 2026 the first compiler host is JavaScript on Node.
- Define a minimal grammar and parser. Started for one cell: the manual's declaration, the file split into `.CELL`, `.CEX`, and `.CBK`, and the counter opcode `ADD STREAM`, `FOR`, `GUI_PRINT`, `NEXT`, plus `Line Input #1`.
- Execute a basic cell locally. `examples/fattoriale.cell` is the basic example. `Begin Dream` / `End Dream` can preload function data as an input = output table or as a neural weight. A stimulus absent from that dream is answered by the opcode, and the same stimulus is later answered from dream. `examples/contatore.cell` counts from 0 through its input.
- Add automated tests and a small example suite. `tests/compiler.test.mjs` covers that cell.
- Leave quorum, liquidity, and the editor outside this slice. Dream and fitness blocks are optional. The fitness commands are `Clean`, `Clone`, and `Mutation`.
- Next demonstration, confirmed 3 December 2026: one cell reads the lines of a source and writes `.CELL`, `.CEX`, and `.CBK`. The host only opens the files. The split is opcode. A text stream comes first, because `Line Input #1` today carries a numeric stimulus and the `.CEX` is still source text. The native interpreter program waits until that cell can do the split. The same evening a symbol used in Cell is a cell: `1` returns a constant and is written `(1)`. `=(1)` sends that cell a null stimulus, and the cell returns a stimulus whose value is 1. The spelling `=1` is a relative index and stays undefined. A constant of characters is the same kind of cell: his first example is `'hello word'`. A string cell is a tissue: `'Hello world'` answers `=('Hello world')` with the sequence `=('H')`, `=('e')`, `=('l')`, and so on, from 1 to n, and that sequence is the final output list. The compiler generates it with the characteristics a cell already has. Cell, once running, has no startup procedure. The operator `=` sends the stimulus, and a program that does only `=fattoriale` has that send as the startup of the project. The chain `=(1)=(2)=.` reaches `.`, and `.` is the first cell of that chain. Here that cell is `(1)`, so the signal of 1 and 2 returns without end. In `=qui=quo=qua=.` the dot is `qui`. `(1)` is only the constant cell of one. A label is named `[STRINGAHELLO](1..n) = ('h') = ('e') = ('l') = ('l') = ('o') =`. `(1..n)` next to the label is the ordering of the signals of the tissue. Without it the cells would form any anagram and any combination of `'hello'`. `stringaHello` releases one coordinated stimulus whose bytes represent `'Hello'`. A formed cell executes when a stimulus arrives, and it can have several starts at once, or none. `examples/fattoriale.cell` writes the constant one as `(1)`. The same evening `('Hello')` is a string, and in Cell that string means the ordered tissue, because every symbol is a cell. `TAG1` is a variable chosen at random to hold the concept, not a word of the language. `examples/hello-cell.cell` is that string. The bootstrap compiler builds a cell for it and a cell for each symbol: `(1)` and `('H')` included. The parentheses after a label are the ordinatore. `..` is the bridge continuity, so `1..4` is `1,2,3,4` and `1..n` is sequentiality. A comma list sends in parallel, as in `1,4,6=n=3,4,2`. An ordinatore can contain a sub-ordinatore in a further pair of parentheses. He calls these bonds synapses. Twenty note attacks of Brilla Brilla la Stellina can be ordered with `1..n`. Duration, rest, octave, a held note, and tempo are still unsaid. The work of 3 December 2026 stops on that attempt. From it the cells will have to evolve to perform the phrase. How they evolve is left for later. `n` is pure parallelism, and `=` inside the ordinatore says where the stimuli go. `[SOMMA](n-1=n) = (1) = (2) = (+)` puts all the stimuli of the chain on the last element in parallel, and in human form that label is the sum of two numbers. `1..n-1=n` is that gathering in sequence. A human subtraction uses it because the operation is not commutative and the sequence determines the result. The ordinatori are characteristics of the cells and initialize their bonds. A bond lives in the heart of a cell, single or multiple, defined by the code or predefined by the label ordinatori, and it can mutate. The bootstrap accepts `(1..n)` and does not yet compile the other ordinatori. `examples/contatore.cell` has no constant in its source.

## Phase 2 — Memory and DNA
- Define a versioned DNA schema.
- Add explicit memory scopes and checkpoint serialization.
- Add deterministic test fixtures and rollback.

## Phase 3 — Controlled evolution
- Implement a small set of allowed transformations.
- Evaluate candidates against correctness tests and an objective function.
- Record lineage, metrics, and promotion decisions.

## Phase 4 — Two-node migration
- Define a minimal peer protocol.
- Authenticate peers and validate transferred packages.
- Implement checkpoint, transfer, handoff, and resume.
- Test node loss, timeout, duplicate delivery, and incompatible runtimes.

## Phase 5 — Research and community
- Benchmark against a non-evolving baseline.
- Document limitations and threat models.
- Invite contributors to review the language and runtime specifications.

## Phase 6 — Compiler written in Cell (decided 3 December 2026)

Leonardo confirmed the rule in `docs!vision.md` under "Compilation and self-hosting". The cell compiles to opcode. The native program is the CVM interpreter. The compiler is later written in Cell.

- Keep the compiled cell as opcode in `.CELL`, `.CEX`, and `.CBK`, run by the CVM. Page 6 puts that opcode in `/EXECUTABLE`.
- Deliver the CVM as the native interpreter. `/PROGRAMS` calls the `.EXE` files the interpreters themselves. On Windows that file is an `.exe`. The Win, Mac, and Linux sheet asks the same interpreter to exist as the native program of each platform.
- When Cell can read a source and write those cell files, write the compiler in Cell and compile it with itself.
- The JavaScript compiler in `src/cellc/` remains the bootstrap until that compiler accepts the current examples.
- Leave open whether the interpreter itself is later written in Cell.

Each phase should end with a runnable demonstration and tests before the next layer is added.
