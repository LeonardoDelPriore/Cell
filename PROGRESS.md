# CELL progress

This file is the dated record of what the official line can do. The language model stays in [README.md](README.md) and in `docs!vision.md`. A sentence here is a fact of the repository on that date. It is not a promise that the next phase is already running.

Public page, same state: [umainnovation.com/cell](https://www.umainnovation.com/cell.html).

## 4 December 2026 — what runs

The project is a concept with a first local compiler. The draft specification is labeled `CELL-0.2` and is not a transcription of the original papers.

The host is JavaScript on Node, chosen on 27 November 2026.

```text
node src/cellc/cli.mjs compile examples/fattoriale.cell --out build
node src/cellc/cli.mjs run build/cellFattoriale --input 3 --input 4 --input 4 --input 5
node --test tests/compiler.test.mjs
```

`examples/fattoriale.cell` is the basic example. The first `3` is already in the dream table, so the answer is `6`. `4` is a neural weight: the opcode runs, the answer is `24`, and the next `4` comes from dream in fewer steps. `5` is absent, so the opcode computes `120` and the network grows.

`examples/hello-cell.cell` is the string `('Hello')`. The compiler builds a cell for the string and a cell for each symbol. `examples/contatore.cell` counts. The three examples use the same compiler.

Dream as a network, quorum, liquidity, and the editor are not implemented. `Begin Dream` and `Begin Fitness Code` are optional. The fitness commands are `Clean`, `Clone`, and `Mutation`.

## 3 December 2026 — opcode, symbols, ordinatori

A formed cell executes when a stimulus arrives. Cell, once running, has no startup procedure, and the same cell can have several starts at once, or none. The operator `=` sends the stimulus.

The cell compiles to opcode. The native program is the CVM interpreter. The compiler is later written in Cell. The JavaScript compiler in `src/cellc/` remains the bootstrap until that compiler accepts the current examples. Whether the interpreter itself is later written in Cell stays open.

A symbol used in Cell is a cell. A constant is written `(1)`. `=(1)` sends that cell a null stimulus so it returns a stimulus whose value is 1. The spelling `=1` is a relative index and stays undefined. `('Hello')` is a string, and in Cell that string means the ordered tissue, because every symbol is a cell.

The parentheses after a label are the ordinatore of the stimuli. `..` is the bridge continuity, so `1..4` is `1,2,3,4` and `1..n` is sequentiality. `n` is pure parallelism. A comma list sends in parallel. An ordinatore can contain a sub-ordinatore. He calls these bonds synapses. The bootstrap accepts `(1..n)` and does not yet compile the other ordinatori.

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

## Still open

Uncertain readings of the papers, and which names belong to the papers rather than to CELL-0.2. What counts as sufficient dream, and which clock measures fitness time. FraAgo's identity, whether two agreeing cells are enough, and the collisions listed in `docs!vision.md` under "Incongruenze ancora aperte". Explicit memory, versioned DNA, controlled evolution in one process, and a two-node migration are later phases. They are not in `src/cellc/`.
