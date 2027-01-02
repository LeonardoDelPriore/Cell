# CELL — Vision and origin

Historical context. For Cell 0.4.0-beta.4 see the [current syntax](docs!syntax.md) and [release notes](CHANGELOG.md).

## Origin

CELL began as a programming-language idea in the early 2000s, during the author's first year studying computer science. The initial inspiration included Java and the idea of executing work across multiple machines in a peer-to-peer model.

The original intuition was that each function would have three intrinsic elements:

1. a small neural network;
2. its own memory;
3. DNA that is the executable code itself, written in a machine-oriented language that can be recombined and evolve.

The author further envisioned a replication mechanism analogous to mitochondria: DNA can be duplicated into operational copies when needed for execution. At defined intervals or cycles, mutations can be proposed and evaluated through performance tests and a fitness process informed by neural components, memory, and other signals.

Functions should also be able to migrate between machines during execution.

These biological analogies describe the intended architecture; they do not imply literal biological behavior.

## Core principles

- DNA is the code, not only metadata describing code.
- Code should be machine-oriented and structured for recombination, even if not optimized for human readability.
- DNA can be replicated into operational instances when work is needed.
- Neural adaptation and memory can inform candidate generation and evaluation.
- Mutations are tested and compared against a declared fitness objective.
- Accepted versions retain lineage and a path to rollback.
- Execution instances can migrate across compatible peer nodes.

## Preserve the original idea

The sections above record the author's current recollection. They are not a transcription of the papers in `docs/Documentazione originale/`. The diplomatic transcriptions, each opened by its photograph, are in `docs/Documentazione originale/trascrizioni/`. The photographs remain the source: uncertain words stay in brackets and are not corrected. New implementation decisions should be labelled as proposals rather than silently presented as historical features.

## What the papers show

`docs/Documentazione originale/` contains 49 photographs taken on 13 October 2026 of an older paper archive. Two layers are visible. Neither layer uses the words DNA, NeuralCore, fitness function, mitochondria, or checkpoint migration.

### Printed manual

A typed manual, "Regole sullo sviluppo del linguaggio Cell", is signed FraAgo and addressed to Leo. It defines a cellular paradigm in which every variable is a constant function, compared there to Visual Basic `Property Set` / `Property Let`. The runtime is the CVM (Cell Virtual Machine): an opcode interpreter, a meta-opcode interpreter, an anomaly manager, a thread interpreter, and a coordinator. A cell is declared with `New Dynamic Cell` and `Begin Executable Code` / `End Executable Code`. Mitosis creates a cell with the same executable code as its mother. Reuse is single containment, not multiple inheritance. Source is split into `.CELL` (references), `.CEX` (opcode), and `.CBK` (backup). Page 6 puts the executable opcode files in `/EXECUTABLE` and the `.EXE` files in `/PROGRAMS`, and it calls those `.EXE` files the interpreters themselves. The transcription of 14 November 2026 had given both folders the `.EXE` sentence. A reading of the photograph on 3 December 2026 separates them. The cell is compiled to opcode. The `.EXE` named there is the interpreter. The manual says the biological impression must not be read as an entity with its own intelligence: the programmer still defines the behavior.

### Handwritten machine notes

One sheet is titled "THE THREAD CELL" and names a LEOSOFT project about ActiveX controls for new Visual Basic interfaces. The date on that sheet reads 16/10/1998; the last digit is small enough that an earlier reading saw 1999. The year is not settled. The same archive describes CELL'S MACHINE: a `VITA` process, `ADD` / `KILL` / `CLONE` process, a kernel, input, output, and a dream area. Dream is a dynamic memory used to search and test associations in the background. Streams are treated as the data container. A dynamic opcode is removed after it runs; a static opcode remains. Cells may clone work onto other machines when a network exists. One hello-world sheet labels executable code as genotipo and mentions `MODE LAN` and `PROTO INTER`. Another sheet sketches a later language still to be built. The word written on it is PROLOGATTA, above a linker, a virtual motor, and execution. That sketch is a proposal on the sheet, not the language defined by the printed manual, and it is not yet evidence that the control layer is Prolog.

CELL-0.2 maps later names onto some of these mechanisms. The mapping stays a proposal until Leonardo confirms it. Genotipo is the only original word close to what the recollection calls DNA. Dream, evaluative memory, and the decision table on the THE THREAD CELL sheet are the nearest originals to NeuralCore and to a fitness loop. Virtual residence and clone-across-the-network are the nearest originals to migration.

## Working definition (proposal, 14 November 2026)

This reading comes from the transcriptions and from the later recollection. It is not a new historical fact. On 15 November 2026 Leonardo confirmed the intent in the next section. The reading of the papers below stays a reading.

**What CELL is, on the papers.** A language whose unit is the cell, not the class and not the isolated function. A cell holds executable code — the manual's executable code, called genotipo on one sheet — communicates through explicit channels, and is run by a machine: the CVM in the printed manual, CELL'S MACHINE in the notes.

The manual's cell is not an intelligent being. The programmer writes the behavior. A variable is a constant function. Copying is mitosis: the daughter carries the mother's executable code. Reuse is containment, not inheritance. A cell's text is split into references (`.CELL`), opcode (`.CEX`), and backup (`.CBK`).

The notes describe a machine the manual does not name in the same words. A cell has a kernel, input, output, and a stream as its data container. Dream is a dynamic memory that stores and tests input/output associations in the background, and can answer from that memory instead of recomputing. `VITA` is the process that stays alive and manages the others. A dynamic opcode is removed after it runs; a static opcode remains. Cells can clone work onto other machines. One sheet calls the result virtual residence: a program can live on more than one machine without a guarantee of which machines, in a given interval.

**What it wants to be.** On the papers, programs that are not tied to one machine, that answer a known stimulus from dream instead of recomputing it, and that can drop instructions after they have run. The later recollection adds recombination of that code, a test against an objective, a neural component, and migration of a running instance with a checkpoint. The papers do not contain those four mechanisms. The author decision of 15 November 2026 says what the objective and the network are.

**How the intelligence tension is split.** The manual says the cell has no intelligence of its own. The notes say cells evaluate requests, learn stimuli, and catalog them. Both stay. They apply to different layers, as decided below.

## Author decisions, 15 November 2026

Leonardo states these as the author of the intuition, about thirty years after the papers. They are current intent. They are not sentences found on the sheets.

- He is the author of the intuition. Realizing it should also be able to carry an evolution of the assistant that helps build it, by letting that assistant's computations live as cells. This does not identify FraAgo, and it does not make the assistant a cell that writes its own behavior.
- The system is a distributed network. Adaptation is not only a neural network. A second mechanism adapts the network to the environment.
- That mechanism is liquidity. Any computation written in Cell can live on any connected machine able to compute it.
- The network weighs itself and distributes itself. The equilibrium it seeks is resilience, not speed.

The split this gives:

| Layer | What it decides | Source |
| --- | --- | --- |
| What a cell does | The author writes the behavior. A cell is not an autonomous mind. | Printed manual, kept |
| What a cell remembers | Dream stores and tests associations, and can answer without recomputing. On one sheet a dream that loses a speed comparison gives way. That local comparison stays a local rule. Later the same day Leonardo named this area cytoplasm and set the maturation order below. | Handwritten notes, kept, then extended |
| Where a computation lives | Liquidity. The network weighs itself and moves work toward resilience, even when another machine would be faster. | Decision of 15 November 2026 |
| What a neural component is | It lives inside dream at each level, together with memory and response time. It does not assign fitness and it does not place work. | Decision of 15 November 2026, refined later the same day |

Checkpoint, fencing, and a concrete weight function remain implementation proposals. The decision fixes the goal of placement, not the protocol.

### Maturation and agreement, later on 15 November 2026

Leonardo adds this direction. It is still current intent, not a sentence from the sheets.

Dream, after his later study, is the cytoplasm of the cell. It holds the cell's memory, what the cell produces, and the part of the cell that builds itself. That produces a cell whose first answers are mechanical and come from the opcode, which he also calls genotipo. Later answers to the same work come from dream and become faster. The path ends in a subdivision. The manual's name for a split that carries the mother's executable code is mitosi. He used suddivisione. The two words are not yet declared to be the same operation.

The CVM is the environment that compares groups of identical cells and can decide which group performs better. The concrete test he stated is agreement, not speed. If three cells answer the same stimuli with the same output, cells that answer differently are treated as mutations that went wrong and are eliminated. On 17 November 2026 he defined a stimolo as an input, so that comparison is on the same input. He compared the check among cells to a small blockchain. The rule he stated is a quorum on identical input and output. It does not, by itself, require a ledger, a token, or a chain of blocks. He gave three agreeing cells as the case. He did not say what happens when only two agree.

The same day he extends dream beyond one cell. Cells form a tissue, and tissues form a macro-network of macro-groups. Dream then also runs from group to group, including from macro-group to macro-group, so the tissue stays coherent and fitness stays under control at those scales. The handwritten notes already make a public dream visible to the processes of one group. The manual already names a cellular group, with the extension `.CELG`. Tessuto and macrogruppo are his words today. They are not yet declared identical to cellular group and to a group of groups.

This sits beside liquidity. Placement of work across machines still seeks resilience, not speed. Speed belongs to the maturation of one cell: genotype first, then dream. The CVM's comparison of groups uses agreement of outputs. Fitness control at tissue and macro-group scale is the new scope of dream. The weight used for placement is still undefined.

### Levels, later still on 15 November 2026

Tissues can contain tissues. The levels interconnect. Each level has its own dream. A dream, at whatever level, is the whole of three things: the neural network built at that level, the memory, and the response time.

The union of many tissue functions and many inter-tissue functions is an organ. The set of many organs is an individual. Inter-tissue is his name for the connection between tissues. As further levels are abstracted, each one still has a dream attached. He does not declare the individual to be the last level. The papers do not use organ, inter-tissue, or individual.

Fitness stays with the environment. The environment gives priority to the tissue, or to the set of tissues, that has the greater weight, as in a pyramid. That comparison is not the same statement as the resilience weight of placement across machines.

The comparison he gives for these weights is a neural network that starts with defined weights and can change them. A weight is not a constant. It is an opcode function. The printed manual says that a variable in Cell is a constant function, like Visual Basic `Property Set` and `Property Let`. That sentence stays on the papers. The weight decided today is a different object: executable opcode, initially defined, and able to change because of the nature of the network that holds it.

He then says that which function ranks above another is not a decision the authors make. It is a consequence. The kernel of the cell is a laboratory: a mutation can be introduced there. If the mutant responds better than the previous copy, it wins. "Responds better" belongs to the global function, not to a local score the authors write. The win is a slow emergence of that function. The placement weight across machines stays a separate statement: work moves toward resilience, not speed. It is not this ranking.

The agreement he compared to a blockchain also applies at tissue level. Conceptually the validation stays on the cells. Cells can move. If they are validated, the tissue still works when its cells live on different machines. His example is one hundred cells on one hundred machines. The tissue does not have to sit on one host.

### Names for a human reader, later on 15 November 2026

The names tissue, inter-tissue, organ, and individual are a view for a human editor of a CELL network. They are a parallel with a human body, so a reader can follow the levels. CELL can do things more complex than an organism on Earth. Nothing in the vision forbids separate cells living inside higher groups. The names do not force a biological nesting.

That freedom leads CELL to duplicate the whole, not a fragment. The classic first problem he names is a program that starts with one cell, a cell that knows how to count. He mentions other cells in the same problem and does not describe them.

The CVM also has an editor, and the editor is for the human only. There the human designs the Cell language and sees the schemas of the network: where it is resilient, and where its functions are. The view is navigable in three dimensions, so the nodes of the space can be imagined. The human may color areas as they wish. Selecting those areas shows the dream and its data. The programmer may act on the opcode of cells. A specialized AI may act on that opcode in the same way. He does not say that this AI is the assistant whose computations live as cells, nor that it may rewrite its own cells. The editor itself stays a human instrument.

The CVM reacts to input. A stimolo is an input, as stated on 17 November 2026. The more input a cell receives for its work, the faster the CVM tends to reproduce it, because the work is needed. If that reproduction saturates the environment, the CVM pushes the cell to seek other places to live. Growth of the network, and of performance, follows the input. More input on an area, more the network develops in that direction. This is the growth rule. It does not replace the earlier statement that placement across machines seeks resilience rather than speed. Saturation is the push to look elsewhere. Resilience remains the stated criterion of where work lives.

### Fitness of a mutation, 17 November 2026

Leonardo states how the kernel keeps the mutation that responds better in the global function. The kernel tests a sample according to the level, in response to the dream accumulated there. A system that is just starting hardly has significant mutations. When the dream is sufficient, it becomes possible to send groups to test and to mutate them again. He names, with "magari", groups that win 90% or 100% of the results.

At equal results, the higher fitness is less time. He calls the true fitness time, or, at equal input, the same outputs. A mutation that changes the output does not win that test. A mutation that returns the same outputs in less time does. The three agreeing cells stated on 15 November stay the case he gave for eliminating a disagreeing answer. The 90% and 100% are the win rates he gave for sending a group back to test and mutation. He did not say that those rates replace the three cells.

What counts as sufficient dream, and which clock measures the time, are unsaid. Dream at each level already includes a response time. He did not say that the fitness clock is that field.

Placement of work across machines stays the resilience equilibrium of 15 November. This fitness is the ranking of a mutation under test.

### First compiler, 27 November 2026

Leonardo chose to start the first compiler without further explanation of the network. The compiler takes one cell written in the evolved declaration from the printed manual and splits it into `.CELL`, `.CEX`, and `.CBK`, as that manual describes. A local runner then executes the `.CEX`. The first cell counts: its input is the stimulus, and it prints the integers from 0 through that input. `examples/hello-cell.cell` is the string `('Hello')`. The compiler builds a cell for that string and a cell for each symbol. The basic example is `examples/fattoriale.cell`. Each stimulus is an input, and the task is the factorial of that number. The same day he added `Begin Dream` / `End Dream`: function data written before the first stimulus. `Begin Dream` / `End Dream` and `Begin Fitness Code` / `End Fitness Code` are optional. The same day he added the fitness block: opcode for the phases of shutdown, duplication, and mutation. In the example the three commands are `Clean`, `Clone`, and `Mutation`. `Clean` is shutdown. `Clone` is duplication. `Mutation` is the English word for mutazione. Two fast stimuli on large numbers, as written in the cell by `stimoli veloci` and `numeri grandi 8`, make it clone. The copy receives the dream, the code, and the fitness block. If the stimuli then diminish, the cell may run `Clean`, and only after it has checked that the tissue already holds another cell of the same type. Alone, it stays. `Mutation`, in this slice, leaves the opcode unchanged, because significant mutations hardly occur at the start. A cell without either block still runs. One handwritten sentence says a dream that turns out faster destroys itself. That reading stays unresolved, and this example does not do that. The handwritten sheet's `ADD STREAM`, `FOR [CONTATORE], limite`, `GUI_PRINT`, and `NEXT` are the opcode of this slice. `Line Input #1` is the manual's input instruction. Including the limit in the count is a reading of the note `FOR 0,50` on that sheet. On 5 December 2026 dream is the cell's internal memory: a table of input and output stimuli, the time between them, and a cache that can fix that bond and release the output without the kernel. `examples/contatore.cell` writes its count into that memory. The opcode in the file is still text. Quorum, liquidity, and the editor are outside this slice. The host language is JavaScript on Node, the runtime present on the machine used to build it. The manual's note that a support class would be C++ stays on the papers.

### Compilation and self-hosting, decided 3 December 2026

A reader told Leonardo that Cell, to be a language, must compile a file `.exe`, and that the next aim is to write the language in itself. Leonardo asked that this become a rule. The same evening he confirmed the wording below. It matches the papers. It is not a sentence from the sheets.

Cell is a language because a cell is written in the evolved declaration, compiled, and run by the CVM. The product of that compilation is the cell's opcode, the manual's `.CEX`, together with `.CELL` and `.CBK`. Page 6 keeps those opcode files in `/EXECUTABLE`.

The `.EXE` on the same page is a different object. `/PROGRAMS` holds the `.EXE` files and calls them the interpreters themselves. That is the CVM. The handwritten sheet that draws Win, Mac, and Linux says Cell adapts to any platform and speaks of virtual programs. The interpreter is the native program of the machine that runs it: on Windows that file is an `.exe`. The cell stays the opcode those interpreters run. Liquidity still says a Cell computation can live on any connected machine able to run it.

The compiler that exists on 3 December 2026 is the bootstrap. Its host is JavaScript on Node, chosen on 27 November 2026 because that runtime was on the machine. The manual's support class in C++ stays on the papers. Neither host is the language.

On 5 December 2026 he states what that compiler is for. It must execute programs written in Cell. The files in `examples/` are programs. The compiler does not contain the subject of a program. It creates the cells of that program, writes the bonds, sends the stimulus, and each reached cell executes its own code.

The destination is self-hosting of the compiler. The compiler of Cell is written in Cell, and it can compile itself. The bootstrap stays until Cell can read a source, write `.CELL`, `.CEX`, and `.CBK`, and compile that compiler. The printed manual still says the programmer defines the behavior. This destination does not make a cell write its own behavior, and it does not change the decision that the editor is human. Whether the interpreter itself is later a Cell program remains open. One printed sentence about "il linguaggio stesso" concerns learning the language. It is not this rule.

The next demonstration, confirmed the same evening, is one cell that reads the lines of a source and writes `.CELL`, `.CEX`, and `.CBK`. The JavaScript runner only opens the files. The split is opcode. The opcode of 3 December 2026 has no text stream: `Line Input #1` carries a numeric stimulus, and the `.CEX` is still the source text. A text stream comes before that cell. The native interpreter program comes after the cell can do the split.

### A symbol is a cell, 3 December 2026

The same evening Leonardo states how a symbol works. This is current intent. It is not a sentence copied from the sheets.

A symbol used in Cell is a cell. The symbol `1` is a cell that returns a constant value: a constant function, defined from the start. The notation that defines a constant value is `(1)`. Later the same evening he says that `(1)` is only the cell whose constant is one. It is not the root, and it is not the name of a chain.

Later the same evening he says what `=(1)` does. With `=(1)` he sends a null stimulus to that cell. The cell returns a stimulus whose value is 1. The null stimulus is a stimulus, so the cell executes. The answer is a stimulus, not a bare number.

The spelling `=1` is a relative index. He leaves that index for later. `=(1)` is a different spelling. He does not define `=1` this evening.

What the papers already say stays beside this decision.

- The printed manual says every variable is a constant function, like Visual Basic `Property Set` and `Property Let`, and that the base element is the cell. Today's sentence joins those two for a symbol: the symbol is the cell, and a constant symbol is that function defined at the start.
- The same manual writes a literal as `10`, and also as a quoted string (`" 5 "`). A literal has no identifier, and assigning to it (`10 = 20`) is rejected. An identifier must not start with a digit. The symbol `1` is the literal of that page, made a cell today. The declared name `cellFattoriale` stays. The example is written with the cell schema.
- A handwritten legend says `(` opens reading for processing and `)` closes it. Today `(1)` is the notation of a constant value. He does not say that this notation is that legend, and he does not withdraw the legend.
- The addressing sheet lists the prefixes `!`, `&`, `$`, `#`, `^`, and `"`. It does not write `=1`. The relative index stays unwritten, as he said.

In `examples/fattoriale.cell` the constant one is the cell `(1)`. The lines are `= risultato, (1)` and `FOR [i], (1), n`. That spelling is an assignment with a comma. It is not `=(1)`, and it is not the spelling `=1`. The dream line `3 = 6` remains the input = output table of 27 November 2026. The manual lists `=` as assignment. Later the same evening he states what that operator does: it sends a stimulus to the cell. Inside a label, `=` indicates how that stimulus is sent. The operators in those parentheses, `..`, `.`, `n`, and `-1`, and the two readings of the parentheses, are this evening's record. On 5 December 2026 the other signs in the manual's list are cellular functions. A bare digit is still accepted, as on the sheet's `FOR 0,50`. The examples that mean the constant one write `(1)`. The relative index `=1` waits. The fitness phrase `numeri grandi 8` stays the example's own threshold.

### A constant of characters, and no startup, 3 December 2026

Later the same evening Leonardo states two further rules. They are current intent. They are not sentences copied from the sheets.

A cell can release a constant of characters. His example is `'hello word'`. When the compiler creates that constant, it generates a cell with the characteristics a cell already has. The constant is a cell of the same kind as any formed cell, not a bare value left outside a cell. He does not recite a new list of those characteristics. The ones already named stay the ones in the working definition: executable code, channels, and the machine's kernel, stream, input, output, and dream.

Cell, once it is in execution, has no startup procedure. A formed cell executes when a stimulus arrives. The same cell can have several starts at the same time, or none.

What the papers already show stays beside this.

- The hello-word sheet is titled HELLO WORD. Its low-level program contains `INPUT CGI, "HELLO WORLD!!!"`. Its high-level memory contains `MESSAGE "HELLO WORD"`. The title and the memory use WORD. The input string uses WORLD. Tonight's example follows the title, and it uses single quotes. The manual's quoted datum uses double quotes (`" 5 "`). He does not withdraw those spellings.
- Page 6 runs a cell because the user asks for cell Hello. The coordinator then starts the interpreters. That request is the nearest paper to a stimulus that makes a formed cell execute. The sheet's `MODE EVENT` is the nearest paper to an execution that waits for an event. He does not say that the stimulus is that mode.
- `VITA` is the process that stays active and manages the others. His sentence that Cell, once running, has no startup sits beside `VITA`. He does not say that the two are the same process.
- The opcode interpreter on page 6 executes one cell at a time. The thread interpreter is described as a copy of it, so the coordinator can run more than one instance. Several starts at once sit beside that thread interpreter. He does not say that those starts are thread instances, and he does not withdraw the one-cell-at-a-time sentence.

The label he writes that evening is `[STRINGAHELLO](1..n) = ('h') = ('e') = ('l') = ('l') = ('o') =`. The chain is lowercase. The bytes he names are `'Hello'`. `examples/contatore.cell` has no constant cell in its source, so that file stays. A formed cell with no stimulus, and several starts at the same time, are not in the runner of the counter and the factorial. The example file is settled later the same evening, under "A string means its cells".

### A string is a tissue, 3 December 2026

Later the same evening he says what a string is. This is current intent. It is not a sentence from the sheets.

A string written as a cell is a tissue of cells. His example is `'Hello world'`. That tissue has learned to answer `=('Hello world')` by sending `=('H')`, `=('e')`, `=('l')`, and so on for each character. Each of those is the same send as `=(1)`: the character cell receives it and returns a stimulus whose value is that character. The sends go out in sequence, from 1 to n. That sequence is the final stimulus. What a reader sees as the final output is that list.

He calls this group a tissue. On 15 November 2026 a tissue is cells taken together, and each level has its own dream. He says tonight that the tissue has learned the sequence. He does not say that this learning is that dream. The manual's cellular group, extension `.CELG`, is still not declared to be this tissue. The earlier example `'hello word'` stays the constant of characters he named first. `'Hello world'` is the string he uses to show the sequence. The hello-word sheet still has both WORD and WORLD on it. He does not settle that spelling tonight.

### The operator = sends the stimulus, 3 December 2026

Later the same evening he names the operator. The operator `=` sends a stimulus to the cell. `=(1)` is that operator on the constant cell, and the stimulus there is null. `=fattoriale` is that operator on the cell named fattoriale.

A program that does only `=fattoriale` has that send as the startup of the project. The cell still has no startup procedure of its own. The project's startup is the stimulus this program sends. The manual's name for the sign `=` remains assignment. Tonight he states the act of that operator. Used in a label, `=` indicates how to send the stimulus. The operators `..`, `.`, `n`, and `-1` are named in "The ordinatore of a label". On 5 December 2026 the signs listed from the manual as operators are cellular functions. See "Cellular functions, and the stimulus channel".

### A chain into the root, 3 December 2026

Later the same evening he gives the chain `=(1)=(2)=.`. This is current intent. It is not a sentence from the sheets.

Cell `(1)` sends a stimulus to cell `(2)`. Cell `(2)` sends a stimulus to `.`. The sign `.` is the root of the layer of those cells. That root is the first cell of the chain. In `=(1)=(2)=.` the first cell is `(1)`, so `.` is `(1)`, the stimulus returns to cell `(1)`, and the signal of 1 and 2 does not end. In a cell where he writes `=qui=quo=qua=.`, the first cell is `qui`, so `.` is `qui`. The dot is not a fixed cell named `(1)`. It is the cell that opens that chain. `(1)` remains only the cell whose constant is one.

A handwritten sheet draws a PROCESSO ROOT that manages time sharing, memory, and errors, with arrows to and from the other processes. He does not say that `.` is that process. He does not say that this layer is a tissue, an organ, or the manual's cellular group. The relative index `=1` stays a different spelling.

### A name for a label, 3 December 2026

The same evening he writes the line that gives a name to a label:

```text
[STRINGAHELLO](1..n) = ('h') = ('e') = ('l') = ('l') = ('o') =
```

`[STRINGAHELLO]` is the name. `(1..n)`, written next to the label, is the ordering of the signals of the tissue. Later the same evening those parentheses are the ordinatore, and `1..n` is its sequential form. It is the span he used for the final stimulus of a string. Each `=('h')` is a character cell, the same send as `=(1)`. The characters in order are h, e, l, l, o. The line ends with `=`.

Without `(1..n)`, each of those cells would create its own input in a non-deterministic way. The result could be any anagram and any combination of `'hello'`. An earlier sentence the same evening compared `(1..n)` to a sum of characters. He corrects that wording. The correct name is the ordering of the signals of the tissue.

He then says what that label releases. `stringaHello` releases one coordinated stimulus. The bytes of that stimulus are the bytes that represent `'Hello'`. A handwritten sheet says the data stored by cells are sequences of bytes, or strings. He does not say that this coordinated stimulus is that sheet. The name on the line is `STRINGAHELLO`. The name he uses for the release is `stringaHello`. The bytes he names are `'Hello'`.

A handwritten legend says `[` opens a sequence of binary cell code and `]` closes that command stream. He does not say that the brackets around `STRINGAHELLO` are that legend. The earlier string `'Hello world'` stays the tissue of character cells. This line is the naming of the label.

### A string means its cells, 3 December 2026

The same evening he corrects how that string is read. This is current intent. It is not a sentence from the sheets.

`('Hello')` is a string. In Cell that string means everything expressed about it, because every symbol is a cell. The ordered tissue, each character cell, and the ordering `(1..n)` are what the string already is. A name written earlier the same evening beside an expanded label, `TAG1`, is a variable chosen at random to hold the concept. It is not a word of the language, and the string does not introduce it.

`examples/hello-cell.cell` is that string. The bootstrap compiler gives each symbol a cell and a name of its own: `cellulaHello` for `('Hello')`, `cellulaCarattereH` for `('H')`, `cellulaNumero1` for `(1)`. Those names are the compiler's. The repeated `l` is one cell. The string cell's channels name the character cells, and its opcode is the ordering followed by the sends. Each leaf cell releases its own symbol. The long label remains a way to name a tissue. An explicit label without an ordinatore is still refused, because the signals would have no ordering. The bootstrap accepts the sequential ordinatore `(1..n)`, the parallel ordinatore `(n)`, and a place or a span such as `(4..7)`, `(6..n-1)`, and `(n-4)`. The other ordinatori are stated under "The ordinatore of a label".

### The ordinatore of a label, 3 December 2026

Later the same evening he defines a label in general. This is current intent. It is not a sentence from the sheets.

A label is written with square brackets. The parentheses after the label are the ordinatore of the stimuli inside a chain of cells. His example is:

```text
[SOMMA](n-1=n) = (1) = (2) = (+)
```

`[SOMMA]` is the name. The chain is the cells `(1)`, `(2)`, and `(+)`. `(1)` remains the cell whose constant is one. `(2)` is written in the same constant notation. `(+)` is a cell because every symbol is a cell. He does not write the body of `(+)`.

The ordinatore `(n-1=n)` means all the stimuli of the chain on the last element, and he says that this gathering happens in parallel form. He first says that whatever stimulus of all the cells except the last is sent to the last. He then states what that comes to: every stimulus of the chain is on the last element, together. In this chain the last element is `(+)`, so the stimuli of `(1)`, of `(2)`, and of `(+)` are on `(+)` at once.

The writing `1..n-1=n` is the same gathering with sequentiality on the source. The stimuli from the first cell through the cell before the last arrive on the last element one after another, in that order. In the sum chain, the stimulus of `(1)` arrives on `(+)` first, and the stimulus of `(2)` arrives after it. He confirmed this reading the same evening.

He says this label can be conceived as the sum of two stimuli. That conception is specialized, in human form, as the sum of two numbers.

From that ordinatore he names three writings:

- `1..n` is sequentiality. It is the ordinatore already used on `[STRINGAHELLO]`.
- `n` is pure parallelism.
- `=` inside the ordinatore says where to send the stimuli. In `n-1=n` that place is the last element, the stimuli of the whole chain are there, and the gathering is parallel. In `1..n-1=n` the same place receives those stimuli in order.

He does not say how pure parallelism schedules the cells, and he does not say what `(+)` returns beyond the conception of the sum. The earlier correction stays: `(1..n)` is sequentiality, and the name of that writing is not a sum. The sum he names tonight is the label `SOMMA`.

The same evening he asks what the ordinatore `1=4=6=n=3=4=2=.` means. The reading offered from the writings above is a chain of sends. Position 1 sends to 4, 4 sends to 6, 6 sends to `n`, `n` sends to 3, 3 sends to 4, that 4 sends to 2, and 2 sends to `.`. Here `n` is the last place of the chain. `.` is the first place of this chain, so `.` is 1. The signal returns to 1 and does not end. Position 4 is written twice, so it has two outgoing bonds: one toward 6, and one toward 2. The chain length is unstated, so place 6 and place `n` are the same place only when the chain has six cells. This reading waits for his confirmation.

The same evening he names the operator `..`. It is the bridge continuity. `1..4` means `1,2,3,4`: every place from the left bound through the right bound. The comma writes a place that is named. It does not send, and it does not fill the places in between.

He then asks whether `1,4,6=n=3,4,2` is the same ordinatore as `1=4=6=n=3=4=2=.`. It is not. The commas keep `1`, `4`, and `6` as one list of places, and that list sends to `n`. `n` sends to the list `3,4,2`. He confirms that these sends happen in parallel: `1`, `4`, and `6` send to `n` together, and `n` sends to `3`, `4`, and `2` together. There is no send from `1` to `4`, nor from `4` to `6`, nor from `3` to `4`, nor from `4` to `2`, and the writing does not end at `.`.

Inside an ordinatore there can be sub-ordinatori. A sub-ordinatore is written with a further pair of parentheses. He does not give an example of one.

### Bonds inside the heart, 3 December 2026

Later the same evening he draws the consequence for a human operation, and then says what an ordinatore is inside a cell. This is current intent. It is not a sentence from the sheets.

A human subtraction is not commutative. The sequence determines the result of the operation, so its ordinatore has to be `1..n-1=n`. The sum is not in that case: `[SOMMA]` keeps `(n-1=n)`, the parallel gathering. He does not write a subtraction label.

The ordinatori expressed in the language are characteristics of the cells. In a certain sense they initialize the bonds. A bond is also a characteristic of the cell, and that characteristic can mutate.

Inside the heart of a cell there is a concept of a bond with another cell. The heart can favor a single bond or multiple bonds. The code can define those bonds. The label ordinatori of the language also predefine them, as the standard bonds.

The handwritten notes call the nucleus of a cell the kernel. He does not say that the heart is that kernel.

### A tissue of seven notes, tried 3 December 2026

The same evening he asks whether a tissue of music can be written through the bonds. He calls those bonds legamenti, and thus the ordinatori, synapses. Seven cells, one for each musical note. The attempt below is a reading of the ordinatore already stated. It is not a line he wrote. The piece he names is Brilla Brilla la Stellina.

The seven cells are `Do`, `Re`, `Mi`, `Fa`, `Sol`, `La`, and `Si`. The first twenty notes of Brilla Brilla la Stellina are a label. The ordinatore `1..n` is the sequentiality. The same cell is named more than once, as `l` was named twice in `[STRINGAHELLO]`. The line ends with `=` and does not send to `.`, so it does not use the return to the first place. `Si` receives no stimulus in these twenty notes. A formed cell can have no start.

```text
[MELODIA](1..n) = (Do) = (Do) = (Sol) = (Sol) = (La) = (La) = (Sol) = (Fa) = (Fa) = (Mi) = (Mi) = (Re) = (Re) = (Do) = (Sol) = (Sol) = (Fa) = (Fa) = (Mi) = (Mi) =
```

The order of the twenty attacks can be written. What the notation does not yet say, and what would still be needed to hear the phrase as music:

- the duration of a stimulus, so a held note is distinct from the next attack
- a rest, a silence that is not one of the seven notes
- the octave, since seven cells name the notes and do not name a register
- a note that stays while another moves, since a comma list attacks together and `1..n` follows one after another
- a tempo, since the ordinatore gives order and not a clock
- the inside of a sub-ordinatore, so a measure cannot yet be grouped in a further pair of parentheses

The work of this evening stops on that attempt. From this example, the cells will have to evolve in order to perform Brilla Brilla la Stellina. He leaves the way of that evolution for later.

### Cellular functions, and the stimulus channel, 5 December 2026

Leonardo corrects the reading of the signs that the papers list as operators. This is current intent. It is not a sentence from the sheets.

Those signs are not operators in Cell. They are cellular functions. The printed manual still titles the list Operatori and still numbers a precedence: division, integer division, multiplication, addition, subtraction, string concatenation, the comparisons, `AND`, `OR`, `NOT`, `XOR`, and `=` as assignment. One handwritten sheet still writes `==`, `++`, `--`, `+`, `-`, `*`, `**`, `/`, and `//` beside an identifier. Another still writes `<>`, `=`, `*`, `+`, `/`, and `-` as `VAR1, VAR2`. Those pages stay as written. In the language a sign such as `+` is a cellular function, and the cell of that function is written `(+)`.

`=` sends a stimulus, and used in a label it indicates how to send the stimulus. The operators `..`, `.`, `n`, and `-1`, and the two readings of the parentheses, are already the record of 3 December 2026, under "The ordinatore of a label", "A chain into the root", and "A symbol is a cell". Parentheses after a label order the stimuli. Parentheses that are not a label define a cell. This evening does not name those operators again.

A cell can be defined as a constant, written `(1)`, or as a symbol, written `('a')`. A cell is composed of areas, and an area can be defined. The creation schema he writes the same day names the areas Dream, Fitness, and Kernel. The spelling of that schema is in `docs!syntax.md`. The papers already draw a kernel, a stream, an input, an output, and a dream. He does not say that those drawings are these areas.

The same day the cell object also has the bond and the synapse. The synapse indicates how one cell is connected to another. An ordinatore defines that connection, and initialization makes it into bonds between the cells. The heart is a further area, like Dream and Fitness. It identifies the input bonds and the output bonds. If the cell does not define that area, the ordinatori define it: sequences and parallels. Later the same day he corrects the stimulus: the ordinatore works only while the cells are created, and it is a short way to describe the bonds between them. After that a stimulus, the null stimulus or any other, follows those bonds. The same day, the external stimulus is caught by an input bond left open on one side: on the first cell when the bonds are sequential, and on every cell when they are parallel. An output bond left open on one side lets the stimulus leave outward. The same day a span such as `4..7` or `6..n-1` writes the internal bonds between those places and the external input and output at its ends. A single place such as `n-4` writes those two external bonds on that cell. `n` minus a number counts from the end. The cells are threads and run in parallel. The compiler opens those threads together when it creates the objects. A pause written in the code stays in the code and is not a pause of the object. The spelling is in `docs!syntax.md`.

Using `(1)`, the Cell compiler builds a cell. If that cell is stimulated, it returns the value 1. That value can be used for something else.

His example is:

```text
[somma](n-1=n) = (1)(2)(+)
```

The ordinatore `(n-1=n)`, at creation, describes the bonds of this label. The values 1 and 2 arrive at the cell `(+)`. The line of 3 December wrote `[SOMMA](n-1=n) = (1) = (2) = (+)`. Tonight the cells are written `(1)(2)(+)` after one `=`, and the name is `[somma]`.

Writing `=[somma]` stimulates the cell `(+)` to release output. He does not say what value that output is. On 3 December a program that does only `=fattoriale` stimulates the cell named fattoriale, and that spelling has no brackets. The spelling that releases the output of this label is `=[somma]`. The name `[somma]` is that example. It is not a word of the language. The bootstrap does not yet compile the ordinatore `(n-1=n)`.

### Tessuti specializzati per l'hardware, 7 dicembre 2026

Un dispositivo è rappresentato da un tessuto specializzato. Una nota offre la frequenza come stimolo e il tessuto audio la trasforma in suono. Video e stampante ricevono stimoli da presentare. Tastiera e mouse originano stimoli per il programma. Un file iniziale eseguito dal compilatore può creare il tessuto a partire dalle caratteristiche del dispositivo. Nel caso del monitor, una cellula per pixel rappresenta la superficie disponibile. Una libreria riceve lo stimolo testuale e lo traduce in aggiornamenti del tessuto. Per il suono, la clonazione cellulare permette a più voci di usare in parallelo l'interfaccia verso il driver. Il Dream della cellula audio può conservare il pattern sonoro di una nota già generata e riusarlo quando riceve lo stesso stimolo.

### Incongruenze ancora aperte, 15 November 2026

These are collisions between decisions already written above, or between those decisions and the papers. Items 1 and 6 were resolved on 17 November 2026. The others stay open.

1. **Resolved on 17 November 2026.** The kernel tests a sample by level against the accumulated dream. A different output loses, because true fitness requires the same outputs for the same input. Among equal results, less time wins. Same outputs are part of that fitness, so a heavier tissue does not outrank a failed agreement. The 90% and 100% rates, and what "sufficient dream" means, are in "Fitness of a mutation".

2. **Input and resilience.** A stimolo is an input. More input makes the network grow in that area. Liquidity places work on the more resilient machine. Nothing says which rule wins when the area that receives the input is not the more resilient place.

3. **One cell, then three.** A program starts with one cell. The stated quorum is three agreeing cells. Nothing says who accepts the output before the third copy exists. Reproduction follows input because the work is needed, so copies can multiply before that check runs. On 17 November 2026 significant mutations wait until dream is sufficient. That does not say who accepts the first output.

4. **Identical.** The CVM compares groups of identical cells. Nothing says whether the word identical means the same genotype or the same output. The test of 17 November 2026 decides by outputs and by time, so a mutant can differ in opcode and still enter that test.

5. **Resolved on 27 November 2026.** When a cell duplicates, it copies the whole of itself: dream, code, and the rest of what it holds. In the factorial example that includes the fitness block. The manual's mitosis already gave the daughter the mother's executable code. This decision adds the dream and the rest.

6. **Resolved on 17 November 2026.** True fitness is time at equal results, and the same outputs at equal input. The multi-factor score still printed in the specification is the earlier draft. The test, by level and on accumulated dream, selects the winner. The measure is stated. The winning opcode is the one the test keeps.

7. **An opcode that disappears, and an opcode that is a weight.** The notes remove a dynamic opcode after it runs and keep a static opcode. A weight is an opcode function that persists and can change. Nothing says which of those a weight is.

8. **Constant symbol, stated on 3 December 2026. A function that changes stays open.** A symbol used in Cell is a cell. `1` is a cell that returns a constant, defined at the start, and the notation is `(1)`. With `=(1)` he sends that cell a null stimulus, and the cell returns a stimulus whose value is 1. The spelling `=1` is a relative index and is still unwritten. A weight remains an opcode function that can change. Nothing yet says whether that weight is still a constant cell.

9. **Macro-group and tissues of tissues.** Cells form a tissue, and tissues form a macro-network of macro-groups. Tissues can also contain tissues, and many tissues plus inter-tissues form an organ. Macro-group and tissue-of-tissues are not declared to be the same level.

10. **First step, chosen on 27 November 2026.** Leonardo chose to start the first compiler. The slice is one local cell that counts. The nearby-work note still proposes, later, one cell, one dream, two machines, and a move toward resilience. The open network questions stay open.

11. **One cell at a time, and several starts.** Page 6 says the opcode interpreter executes one cell at a time. On 3 December 2026 a formed cell executes when a stimulus arrives, and it can have several starts at once, or none. The thread interpreter is the paper's way to run more than one instance. He does not say that the several starts are those instances.

A public dream, on the sheets, is visible to the processes of one group. Each level now has its own dream. Who can read a dream above the cell is not said.

## Nearby work, surveyed 15 November 2026

No single system found in this survey is the same stack: a cell with executable code, dream as local associative memory, liquidity onto any connected machine, and a self-weighing equilibrium whose criterion is resilience rather than speed.

Pieces that already exist:

- Liquid Software, Hartman, Manber, Peterson, and Proebsting, University of Arizona, technical report 96-11, June 1996. Code flows from machine to machine across a network. It has no cell, no dream, and no resilience equilibrium.
- Telescript, Aglets, and Obliq move running or shippable code. Their goal is mobility, not a weighed resilience equilibrium.
- Osmotic computing moves microelements across cloud, edge, and devices, often for response time and service constraints. Equilibrium in the computing continuum, including active-inference work published in 2024 and 2025, seeks a predictive balance of a service. Those systems are not a cell language.
- Membrane computing, Gamma, actors, Tierra, and Avida cover the other slices already recorded: membranes, message-passing units, and self-copying instruction sequences.

The part that still looks unoccupied is the stack itself, with resilience rather than speed as the reason a computation moves. That is a reason to build a small proof: one cell, one dream, two machines, a weight, and a move that prefers the more resilient place. It is not a reason to claim the whole field is empty.

## Open questions
- Who is FraAgo, and is the printed manual his text, Leonardo's, or a joint draft?
- Does the THE THREAD CELL sheet read 16/10/1998 or 16/10/1999, and does that date the origin of CELL or only that sheet?
- Is genotipo the same object the recollection calls DNA?
- Is dream the ancestor of memory, of NeuralCore, of the fitness loop, or of more than one of those? On 15 November 2026 Leonardo called dream the cytoplasm: memory, products, and the part that builds the cell. The papers themselves do not use the word cytoplasm.
- Is suddivisione the same operation as mitosi?
- Is tessuto the manual's cellular group, and is a macrogruppo a group of those groups? Organ, inter-tissue, and individual are further author names from the same day, not words from the papers.
- Which fitness signals were part of the original idea? The papers do not define a fitness function. The network objective decided on 15 November 2026 is resilience, not speed. Later the same day, fitness priority among tissues is greater weight, in a pyramid, and a weight is an opcode function that starts defined and can change. On 17 November 2026 the measure of the mutation test was stated: the kernel tests a sample by level against the accumulated dream; significant mutations hardly occur at the start; when dream is sufficient, groups that win 90% or 100% of the results can be sent to test and mutated again; true fitness is less time at equal results, and the same outputs for the same input. What counts as sufficient dream, and which clock measures that time, are unsaid. The placement of work toward resilience stays a separate statement. The local dream rule that compares speed stays local.
- Does migration move only an execution instance, or can the DNA lineage itself move or replicate across peers? The papers describe cloning work onto other machines, not a checkpoint handoff. The 15 November 2026 decision says any Cell computation can live on any connected machine able to run it. Checkpoint remains one proposed way to move a running calculation without losing it.
- What exactly counts as a cycle that triggers mutation?
- Which code units can be recombined?
- Does each operational copy have independent memory, shared lineage memory, or both?
- Can two DNA lineages combine, and under what compatibility rules?
- The collisions still open after 17 November 2026 are listed under "Incongruenze ancora aperte". The mutation-against-quorum collision and the authored-score collision were closed that day. The first demonstration, chosen on 27 November 2026, is the local compiler of one counting cell. Still open: input against resilience, acceptance before three cells, what "identical" means, dynamic opcode against a persisting weight, whether a changing weight is still a constant cell, macro-group against tissues of tissues, and one cell at a time against several starts. On 3 December 2026 a symbol was stated to be a cell, with `(1)` as the constant notation and `'hello word'` as a constant of characters. A string cell is a tissue: `'Hello world'` answers with the sequence `=('H')`, `=('e')`, `=('l')`, and so on, from 1 to n. `=(1)` sends that cell a null stimulus, and the cell returns a stimulus whose value is 1. The relative index `=1` stays unwritten. A formed cell executes when a stimulus arrives, with several starts at once, or none. Who can read a dream above the cell is also unsaid. What counts as sufficient dream, and which clock measures fitness time, are unsaid.
- Does the CVM interpreter, the manual's `.EXE`, later get written in Cell, or does it remain the host program that runs opcode? On 3 December 2026 Leonardo confirmed that the compiler is the part written in Cell. The interpreter stays open.
- What does the relative index `=1` address, and is `(1)` the same gesture as the handwritten legend in which `(` opens reading for processing? On 3 December 2026 he defined `(1)` as the notation of a constant value and left `=1` for later. The same evening `=(1)` sends a null stimulus to that cell, and the cell returns a stimulus whose value is 1. He did not join `(1)` to that legend, and he did not define `=1`.
- Are several starts of one cell the thread interpreter's multiple instances, or does the opcode interpreter's one-cell-at-a-time rule still bind a single cell? On 3 December 2026 he said a formed cell can have several starts at once, or none. The page 6 sentence stays beside that.
- Which areas is a cell composed of, and how is an area defined? On 5 December 2026 he said a cell is composed of areas and that an area can be defined. The creation schema he writes the same day names Dream, Fitness, and Kernel. The heart is a further area, like Dream and Fitness, and it identifies the input bonds and the output bonds. The spelling is in `docs!syntax.md`. The papers already draw a kernel, a stream, an input, an output, and a dream. He did not say that those drawings are these areas. The same day, after the bonds of each sequence are written, the bonds still open are settled by the ordinatore of the labels.
