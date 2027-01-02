# CELL-0.2 — Foundational Technical Specification

Historical context. For Cell 0.4.0-beta.4 see the [current syntax](docs!syntax.md) and [release notes](CHANGELOG.md).

**Status:** Draft for discussion. This document records the author's clarified concept and separates it from implementation choices still to be validated. It is not a transcription of `docs/Documentazione originale/`. The transcriptions are in `docs/Documentazione originale/trascrizioni/`.

## 0. Relation to the original papers

The names below are CELL-0.2 proposals. The papers use other words, listed in `docs!glossary.md` and `docs!vision.md`.

- **DNA.** The papers do not use this word. One sheet calls the executable code genotipo. Section 3 keeps the CELL-0.2 definition: DNA is the code.
- **Replication.** The printed manual calls the copy operation mitosi. The notes say `CLONE`. The mitochondria analogy belongs to the later recollection, not to those pages.
- **NeuralCore.** The papers do not describe a neural component. The nearest mechanisms are dream, an area labelled intelligence that checks a calculation, evaluative memory, and the decision table on the THE THREAD CELL sheet. That sheet is dated 16/10/1998, with the last digit uncertain. The printed manual says a cell is not an entity with its own intelligence. On 15 November 2026 Leonardo placed the neural network inside dream, at each level. Its weights are opcode functions, not constants. It does not place work and it does not assign fitness.
- **Fitness.** Dream can test code in the background. The papers do not define a fitness function or a promotion policy. On 15 November 2026 the declared objective of placement is resilience, not speed. A local dream may still compare its answer with a recomputation.
- **Migration.** The notes describe virtual residence on unequal machines and cloning work across a network. They do not describe checkpoint, fencing, and resume of one running instance. On 15 November 2026 the goal was named liquidity: any Cell computation can live on any connected machine able to run it, and the network weighs itself toward resilience. Section 9 remains a proposal for how a running calculation moves.

## 1. Core definition

The working definition of what the papers describe, and of what remains a proposal, is in `docs!vision.md` under "Working definition". This section states the CELL-0.2 proposal that the later recollection adds on top of those papers.

CELL is a programming language and runtime for computational units whose **DNA is the executable code itself**. DNA is represented in a language designed for machine-oriented execution and recombination; it need not be optimized for direct human authoring. The printed manual, kept on 15 November 2026, says a cell is not an entity with its own intelligence. The author writes the behavior.

A CELL can preserve its DNA, duplicate it into operational copies when work is needed, execute those copies locally or on compatible peer nodes, and generate candidate mutations. At defined intervals or evaluation triggers, candidate variants are tested. Placement of a running computation follows liquidity: the network weighs itself and prefers the more resilient machine, not the faster one. The neural network inside dream does not place that work and does not assign fitness.

The biological metaphors are design inspirations, not claims that software cells behave exactly like biological cells.

## 2. Core components

Each logical CELL includes:

- **DNA:** the executable program representation, including its compositional structure and permitted recombination points.
- **Replication mechanism:** creates an operational copy of DNA when execution capacity is required.
- **Execution instance:** a running copy with its own runtime state and declared access to memory and resources.
- **Memory:** records selected experience, outcomes, context, and prior fitness measurements.
- **NeuralCore:** the neural network inside dream, together with memory and response time. It does not assign fitness and does not place work. An earlier draft of this list said it may help select strategies, propose changes, or estimate outcomes. That role conflicts with the decision of 15 November 2026.
- **Evolution controller:** proposes mutations or recombinations, schedules evaluations, and manages candidate promotion. Whether this authored cycle remains beside the kernel laboratory is open. See section 5.
- **Fitness evaluator:** the environment's priority among tissues. An earlier draft calculated a declared score from correctness, performance, resource use, robustness, and task-specific objectives. The later decision says the authors do not choose the ranking of opcode functions. Whether a declared score remains as a correctness gate is open.
- **Runtime / peer layer:** schedules instances and can migrate a copy and its supported state between compatible nodes.

The collisions that remain between this draft and the decisions of 15 November 2026 are listed in `docs!vision.md` under "Incongruenze ancora aperte".

## 3. DNA representation

DNA is code, not merely metadata describing code. The implementation should define a machine-oriented representation that is executable by the CELL runtime and structured enough to support safe recombination.

Candidate representation families include a typed intermediate representation, a bytecode with explicit instruction boundaries, or a domain-specific instruction graph. The project should not commit to one until a small prototype compares execution, validation, portability, and mutation complexity.

The DNA format should support:
- stable identifiers and version lineage;
- explicit boundaries for recombination and mutation;
- declared inputs, outputs, effects, and resource limits;
- validation before execution;
- deterministic serialization where practical;
- compatibility/version information.

A fuzzy or approximate logic style can be supported where useful, but should not make the instruction format ambiguous. Fuzzy values and operators need explicit semantics, precision rules, and tests.

## 4. Replication and execution

The conceptual model distinguishes a persistent DNA lineage from disposable or temporary execution instances.

1. The runtime receives a work request.
2. It selects a suitable DNA version.
3. It duplicates or instantiates that DNA into an execution instance.
4. The instance runs within resource and capability limits.
5. Selected outcomes and metrics are recorded in memory.
6. The instance is retained, checkpointed, or discarded according to its lifecycle policy.

Replication does not automatically mean that every copy should mutate independently. The runtime must define which copies are immutable execution snapshots and which are eligible to become evolutionary candidates.

On 3 December 2026 Leonardo stated the execution rule that governs this list. Cell, once it is in execution, has no startup procedure. Forming a cell does not run it. A formed cell executes when a stimulus arrives, and the same cell can have several starts at the same time, or none. The operator `=` sends that stimulus. Inside a label, `=` indicates how to send the stimulus. The operators inside those parentheses, `..`, `.`, `n`, and `-1`, and the two readings of the parentheses, are the record of that evening. If the parentheses belong to a label, they order the stimuli. If they do not, they define a cell, as `(1)` and `(+)`. On 5 December 2026 the signs the papers list as operators, outside that list, are cellular functions. `(+)` is the cell of the function `+`. A cell can be defined as the constant `(1)` or as the symbol `('a')`, and it is composed of areas that can be defined. The creation schema names the areas Dream, Fitness, and Kernel. The papers already draw a kernel, a stream, an input, an output, and a dream, and he does not say that those drawings are these areas. Using `(1)`, the Cell compiler builds a cell that, if stimulated, returns the value 1. Creating a label describes the bonds while the cells are created. The stimulus then follows those bonds. His example that day is `[somma](n-1=n) = (1)(2)(+)`. The name `[somma]` is that example, not a word of the language. The values 1 and 2 arrive at `(+)`. Writing `=[somma]` stimulates `(+)` to release output. He does not say what that output value is. The line of 3 December remains `[SOMMA](n-1=n) = (1) = (2) = (+)`. A program that does only `=fattoriale` has that send as the startup of the project. The chain `=(1)=(2)=.` sends from cell `(1)` to cell `(2)` and from cell `(2)` to `.`, the root of the layer of those cells. That root is the first cell of the chain. Here the first cell is `(1)`, so the stimulus returns to cell `(1)` and the signal of 1 and 2 does not end. In `=qui=quo=qua=.` the first cell is `qui`, so `.` is `qui`. `(1)` is only the cell whose constant is one. A label is named by `[STRINGAHELLO](1..n) = ('h') = ('e') = ('l') = ('l') = ('o') =`. The brackets hold the name. `(1..n)` next to the label is the ordering of the signals of the tissue, and each `=('h')` is a character cell. Without `(1..n)` each cell would create its input non-deterministically, and the result could be any anagram and any combination of `'hello'`. An earlier sentence the same evening called this a sum. He corrects that wording. `stringaHello` releases one coordinated stimulus whose bytes represent `'Hello'`. The same evening `('Hello')` is a string and means that tissue, because every symbol is a cell. Later the same evening the parentheses after a label are the ordinatore. The sign `..`, named that evening, is the bridge continuity, so `1..4` means `1,2,3,4` and `1..n` is sequentiality. `n` is pure parallelism, and `=` inside the ordinatore says where the stimuli go. `[SOMMA](n-1=n) = (1) = (2) = (+)` puts all the stimuli of the chain on the last element in parallel, and in human form that label is the sum of two numbers. `1..n-1=n` is that gathering in sequence. A human subtraction is not commutative, so its ordinatore is `1..n-1=n`, because the sequence determines the result. The sum keeps the parallel gathering. The ordinatori are characteristics of the cells and, in a certain sense, initialize their bonds. A bond lives in the heart of a cell, with one other cell or with several. The code can define a bond, and the label ordinatori predefine the standard bonds. The bond can mutate. He does not say that the heart is the kernel. The work request in step 1 is that stimulus. The opcode interpreter on page 6 still executes one cell at a time. The thread interpreter remains the paper's way to run more than one instance. He does not identify the several starts with those instances.

## 5. Evolution cycle

Evolution can be triggered after a configured number of execution cycles, a time interval, sufficient new observations, or a detected performance opportunity.

A proposed cycle is:

1. **Baseline:** identify the current accepted DNA version and its fitness record.
2. **Proposal:** generate one or more candidates through bounded mutation or recombination.
3. **Validation:** reject malformed, unsafe, or incompatible DNA.
4. **Testing:** run correctness, regression, safety, and performance tests in an isolated environment.
5. **Scoring:** calculate fitness using a versioned objective function and representative workloads.
6. **Selection:** promote a candidate only if it meets correctness constraints and the acceptance policy.
7. **Lineage:** record parent version(s), transformations, measurements, and the selection decision.
8. **Rollback:** preserve the ability to restore the prior accepted version.

An earlier draft said NeuralCore and memory can influence which candidates are proposed or which tests are prioritized, without bypassing validation or hard correctness and safety constraints. That influence conflicts with the later decision that the neural network stays out of fitness. Whether any of this authored cycle remains is one of the open collisions.

Later on 15 November 2026 Leonardo set a maturation order and an agreement test. A cell answers first from its opcode, also called genotipo. Dream, which he calls cytoplasm, holds memory, products, and the part that builds the cell. Later answers come from dream and become faster. The path ends in a subdivision. The manual's mitosis is the nearest named split; the two are not yet declared identical.

The CVM compares groups of identical cells. In the case he stated, three cells that return the same output for the same input define the accepted answer. On 17 November 2026 a stimolo was defined as an input. Cells that return a different output are treated as bad mutations and are eliminated. He compared the check to a small blockchain. The stated rule is a quorum on identical input and output. It does not require a ledger. He did not say what happens when fewer than three cells agree. This test is a correctness gate. It does not replace the resilience objective of placement.

The same day he scales dream above the cell. Cells form a tissue. Tissues form a macro-network of macro-groups. Dream runs from group to group, and from macro-group to macro-group, so the tissue stays coherent and fitness is controlled at those scales. The notes already have a public dream inside one group. The manual already has a cellular group (`.CELG`). Tissue and macro-group are the author's names for the wider scales. They are not yet declared identical to those older names.

Later the same day the scales nest. Tissues can contain tissues, and the levels interconnect. Each level has its own dream. Each dream is the neural network built at that level, the memory, and the response time. The union of many tissue functions and many inter-tissue functions is an organ. The set of many organs is an individual. Every further abstraction still has a dream attached. The individual is not declared to be the last level. Fitness stays with the environment, which gives priority to the tissue or set of tissues with greater weight, as in a pyramid. A weight is not a constant. It is an opcode function: initially defined, and able to change because of the nature of the network that holds it. The manual's constant function remains the historical rule for a variable. The authors do not choose which opcode function ranks above another. The kernel is a laboratory: a mutation can be introduced, and it wins if it responds better than the previous copy. "Responds better" belongs to the global function and emerges slowly. The agreement compared to a blockchain also applies between tissues. The validation stays on the cells, so a tissue still works when its cells have moved to different machines. His example is one hundred validated cells on one hundred machines.

The biological names are a view for a human editor. CELL is not limited to the nesting of an earthly organism. Separate cells may live inside higher groups, and the system duplicates the whole. A program starts with one cell. The classic first problem he names is a cell that knows how to count. The more input that cell receives, the faster the CVM reproduces it, because the work is needed. If the environment saturates, the CVM pushes it to seek other places to live. More input on an area, more the network, and its performance, develop in that direction. A stimolo is an input. Saturation is the push to look elsewhere. Resilience remains the stated criterion of where work lives.

The CVM includes an editor for the human only. In it the human designs the Cell language and navigates the network in three dimensions, seeing where it is resilient and where its functions are. The human may color areas. A selected area shows the dream and its data. The programmer may edit cell opcode. A specialized AI may edit cell opcode in the same way. He does not identify that AI with the assistant whose computations live as cells, and he does not say it may rewrite its own cells. The editor stays human.

On 17 November 2026 Leonardo stated how that laboratory ranks a mutation. The kernel tests a sample by level, against the dream accumulated at that level. A system at the start hardly has significant mutations. When dream is sufficient, groups that win 90% or 100% of the results can be sent to test and mutated again. He said those rates with "magari". True fitness is less time at equal results, and the same outputs for the same input. A mutation that changes the output loses. The three agreeing cells of 15 November remain the case he gave for a disagreeing answer. Placement toward resilience stays the separate statement of 15 November. What counts as sufficient dream, and which clock measures the time, are unsaid.

## 6. Fitness

On 15 November 2026 Leonardo set the placement objective: equilibrium by resilience. On 17 November 2026 the fitness of a mutation under test is less time at equal results, together with the same outputs for the same input. Agreement of those outputs stays the gate.

Fitness is not a single universal notion of “better.” Two weights stay distinct. The tissue-priority weight is an opcode function. On 17 November 2026 the measure of the mutation test was stated: same outputs for the same input, and less time among equal results. The kernel applies that measure by level, against the dream accumulated there. The formula of the placement weight, the one that seeks resilience, is still undefined.

An earlier draft of a fitness function may consider:
- correctness and invariant satisfaction (hard constraints);
- latency or throughput;
- CPU, memory, network, and energy cost;
- robustness across representative inputs;
- generalization to held-out tests;
- stability and failure rate.

Correctness and safety should normally be gates, not merely small weighted terms that can be traded away for speed. Performance comparisons should use repeatable workloads and account for noise.

## 7. NeuralCore and memory

NeuralCore is the neural network built inside a dream at a given level, together with memory and response time. On 15 November 2026 it was kept out of fitness and out of placement. Fitness stays with the environment. Liquidity decides where work lives. Its weights start defined and can change. Each weight is an opcode function, not a constant. The precise training process and ownership scope remain open.

Memory can hold prior inputs or features, outcomes, fitness history, useful strategies, and lineage references. It must have explicit retention, privacy, synchronization, and migration policies. Raw data should not be copied to a peer merely because the DNA migrates.

## 8. Recombination and fuzzy-oriented code

The original concept calls for code that can be recombined and need not be human-oriented. The specification therefore treats machine readability, composability, and valid recombination as first-class design goals.

“Fuzzy” should be defined precisely during language design. It may mean fuzzy logic operators, approximate decision rules, or tolerance-based evaluation; these are different mechanisms. The prototype should avoid using the word as a substitute for formal semantics.

Recombination must preserve required interfaces and type/effect constraints. Candidate code is never trusted solely because it was derived from a valid parent.

## 9. Peer-to-peer migration

Liquidity, decided on 15 November 2026, is the goal. Any Cell computation can live on any connected machine able to run it. The network weighs itself and moves work toward resilience. A migration package is the proposed means, not the goal. It may include:
- DNA identifier, version, and executable representation;
- required runtime and instruction-set version;
- checkpointed execution state where supported;
- memory references or explicitly permitted state snapshots;
- declared capabilities and resource budgets;
- integrity and provenance metadata.

The destination validates the package and runs it in a sandbox. Ownership and mutable state require a handoff/fencing mechanism so that a failed transfer does not leave two active authoritative instances. Start with checkpoint-and-resume migration; transparent transfer of arbitrary live machine state is out of scope for the first prototype.

## 10. Security and containment

Mutation and remote execution create a large attack surface. CELL should require:
- sandboxed execution;
- explicit capabilities;
- CPU, memory, storage, and network quotas;
- authenticated peer identity and integrity-checked packages;
- validation of DNA and all candidates;
- bounded mutation operators;
- audit logs, cancellation, quarantine, and rollback;
- protection against resource exhaustion and malicious candidate generation.

No automatic network discovery or successful mutation should imply trust.

## 11. Illustrative syntax

The files in `examples/` use the first compiler's language, the evolved declaration. The block below is an earlier sketch, not one of those examples. Its `neural` role (`candidate-ranking`) and its latency term belong to that draft. They conflict with the decision that the neural network stays inside dream and out of fitness and placement.

```cell
cell optimizer {
    dna {
        representation = "portable-ir"
        mutation_policy = "bounded"
        recombination = "validated"
    }

    memory {
        scope = "lineage"
        retain = ["fitness", "strategy", "outcome"]
    }

    neural {
        role = "candidate-ranking"
        budget = "small"
    }

    evolution {
        trigger = "every_n_cycles"
        evaluate = ["correctness", "latency", "resource_cost"]
        promote = "only_if_valid_and_fitter"
        rollback = true
    }
}
```

## 12. Minimal proof of concept

The first meaningful prototype should demonstrate:
1. a DNA representation that can be loaded and executed;
2. replication into isolated execution instances;
3. an explicit memory and fitness record;
4. a bounded mutation operator that produces a candidate;
5. test-based candidate evaluation and promotion/rejection;
6. lineage tracking and rollback;
7. later, transfer of a checkpointed instance between two peer nodes.

## 14. First compiler, 27 November 2026

Leonardo chose to start here. This slice compiles one cell and runs it locally. It is not the proof list in section 12.

The source uses the manual's declaration: `New Dynamic Cell`, `Begin Executable Code`, `End Executable Code`. A `Communication With` block ends with `End Communication`. The compiler writes the other cells named there into `.CELL`, and writes `Line Input`, `Close`, `ADD STREAM`, `FOR`, `GUI_PRINT`, and `NEXT` into `.CEX`. `.CBK` keeps both texts. The file-split example on the manual's page 5 omits the words `End Communication`; this compiler requires them.

The cells in `examples/` use this language. `examples/hello-cell.cell` is the string `('Hello')`. The compiler builds one cell for each character and the sequential bonds between them. A cell whose Kernel is `WRITE` prints the string that arrives. `examples/contatore.cell` and `examples/fattoriale.cell` are written with the cell schema. The manual declaration remains accepted. `examples/contatore.cell` keeps the count in dream. The kernel instruction writes that count directly into the memory, which starts at `0 = 0`. Dream also keeps the table of input and output stimuli and the time between them. From that time and from the frequency, the cell can fix the bond and release the output without running the kernel. The handwritten note `FOR 0,50` remains the earlier reading of a count that included its limit. The basic example is `examples/fattoriale.cell`. Dream and Fitness in that schema are optional. The fitness block holds opcode for three commands: `Clean`, `Clone`, and `Mutation`. `Clean` runs when the stimuli diminish, and only if the tissue already holds another cell of the same type. `Clone` runs when stimuli on large numbers arrive quickly, and the copy receives the dream, the code, and the fitness block. The line `numeri grandi 8` is the example's own threshold. `Mutation` in this slice leaves the opcode unchanged. A cell with neither block still runs. A reference to a cell that is not present stops the run. The opcode in `.CEX` is text. The initial dream is kept in `.CBK`. The host is JavaScript on Node, in `src/cellc/`. Quorum, liquidity, mutation, and the editor are not in this slice.

On 5 December 2026 the compiler in `src/cellc/` executes programs written in Cell. A file in `examples/` is a program. The compiler creates that program's cells and runs them when a stimulus arrives. It does not contain the subject of the program. The run of `examples/brilla.cell` instantiates each compiled cell as an object, in `src/cellc/cell.mjs`. The object carries the areas named that day in the creation schema, Dream, Fitness, and Kernel, together with the structures already recorded: the stream, the input and output channels, the genotype kept as the `.CEX` text, and the heart. The same day the heart is an area like Dream and Fitness. It identifies the input bonds and the output bonds. The synapse of a bond is the other cell. The notes do not define that area, so the ordinatore `(1..n)` creates the bonds between consecutive cells of the chain. Each bond is stored on the output of the cell that sends and on the input of the cell that receives. A repeated name is the same object, so that cell holds more than one bond. The ordinatore runs only while the cells are created and writes the bonds. After that a stimulus follows those bonds. The first cell holds an input bond open on one side, and that open side intercepts the external stimulus, null or any other value. The last cell of that span holds an output bond open on one side. A span such as `4..7` or `6..n-1` writes the internal bonds between those places and the external input and output at its ends. A single place such as `n-4` writes those two external bonds on that cell. With `n`, every cell holds such an open input bond, so the stimulus arrives on all of them. Each thread waits for the stimulus on its input bond. When the thread runs, the stimulus leaves on the output bond and wakes the next thread. `n` delivers that same stimulus to the places together, and the cells sound together. The Kernel of the reached cell executes its own code. `SOUND` keeps sounding that frequency. `DELAY` delays the release of the stimulus, and that wait is the duration. `CLOSE` closes the previous sound. If the sound is not closed, the note continues until another frequency modulates it: legato. `DELAY` stays in that code. The bootstrap reads its time in milliseconds when the cell's thread runs the code. The cell objects are threads. The compiler opens them together, and they run in parallel. It does not store the pause on the object. On 5 December 2026, after the bonds of each sequence, the compiler settles the bonds still open according to the ordinatore of the labels. If the three files already exist, the objects are rebuilt from those files and the source is not written again. The open question of whether the drawings on the papers are these areas stays open.

## 15. Compilation target and self-hosting, decided 3 December 2026

This section records the decision in `docs!vision.md` under "Compilation and self-hosting". Leonardo confirmed it the same evening.

A cell compiles to `.CELL`, `.CEX`, and `.CBK`. The `.CEX` is the executable opcode. Page 6 of the printed manual stores those opcode files in `/EXECUTABLE`. The `.EXE` files live in `/PROGRAMS` and are the interpreters themselves: the CVM. On Windows the interpreter is an `.exe`. On the other platforms drawn on the Win, Mac, and Linux sheet, the interpreter is the native program of that machine. The cell remains opcode, so the same cell can be run by any of those interpreters. That is the same portability liquidity already requires.

The JavaScript compiler is the bootstrap. The destination is a compiler written in Cell that can compile itself. The bootstrap remains until Cell can read a source, write the three cell files, and compile that compiler. The decision keeps behavior-writing with the programmer, and the editor human. Whether the interpreter is later written in Cell stays open.

The next demonstration, confirmed the same evening, is one cell that reads source lines and writes the three cell files. The host only opens the files. A text stream comes first: `Line Input #1` today carries a numeric stimulus, and section 14 keeps the `.CEX` as text. The native interpreter program follows that cell.

The same evening he stated that a symbol used in Cell is a cell. `1` is a cell that returns a constant, defined from the start. The notation of that constant is `(1)`. With `=(1)` he sends that cell a null stimulus, and the cell returns a stimulus whose value is 1. The spelling `=1` is a relative index, left undefined. Section 14 accepts a bare digit and the constant cell. In `examples/fattoriale.cell` the line is `= risultato, (1)`. That line is an assignment with a comma. It is not `=(1)`. The dream line `3 = 6` stays the input = output table. The manual's literal `10`, its quoted strings, and the legend in which `(` opens reading for processing stay on the papers beside this notation. The full statement is in `docs!vision.md` under "A symbol is a cell".

The same evening a constant of characters is a cell too. His first example is `'hello word'`. Later he says a string cell is a tissue of character cells. `'Hello world'` has learned to answer `=('Hello world')` by sending `=('H')`, `=('e')`, `=('l')`, and so on, in sequence from 1 to n. That sequence is the final stimulus, and the final output is that list. Each character send is the same send as `=(1)`. The compiler that creates the string generates a cell with the characteristics a cell already has. Cell, once running, has no startup procedure: that cell executes when a stimulus arrives, and it can have several starts at once, or none. The same evening he corrects the reading of the written string. `('Hello')` is a string, and in Cell that string means the ordered tissue, because every symbol is a cell. A name such as `TAG1` is a variable chosen at random to hold the concept. It is not a word of the language. `examples/hello-cell.cell` is that string. The bootstrap compiler names the cells it builds: `cellulaHello` for the string, `cellulaCarattereH` for `('H')`, `cellulaCaratterel` for `('l')`, `cellulaNumero1` for `(1)`. Those names are the compiler's, and the name keeps the character as written. A repeated character is one cell. The string cell lists the character cells in `.CELL` and writes the ordering `(1..n)` and the sends in `.CEX`. Each leaf releases its symbol. The long label remains a way to name a tissue. An explicit label without an ordinatore is refused. Later the same evening the parentheses after a label are that ordinatore. `1..n` is sequentiality, `n` is pure parallelism, and `=` inside the ordinatore says where the stimuli go. His example is `[SOMMA](n-1=n) = (1) = (2) = (+)`: all the stimuli of the chain are on the last element in parallel, and in human form the label is the sum of two numbers. `1..n-1=n` sends those stimuli to the same element one after another. A human subtraction uses that sequential ordinatore, because the operation is not commutative and the sequence determines the result. The ordinatori initialize the bonds of the cells. A bond is inside the heart, single or multiple, definable by code and predefined by the label ordinatori. The bond can mutate. `(+)` is a cell because every symbol is a cell. He does not write its body. The bootstrap accepts `(1..n)` and does not yet compile `n` or `n-1=n`. The operator `..` is the bridge continuity: `1..4` means `1,2,3,4`. The ordinatore `1=4=6=n=3=4=2=.` is read, until he confirms it, as the sends 1 to 4, 4 to 6, 6 to the last place, the last place to 3, 3 to 4, 4 to 2, and 2 to `.`. `.` is the first place, so the signal returns to 1. Position 4 has two outgoing bonds. `1,4,6=n=3,4,2` is not that chain. He confirms the sends are parallel: `1`, `4`, and `6` send together to the last place, and the last place sends together to `3`, `4`, and `2`. An ordinatore can contain a sub-ordinatore, written with a further pair of parentheses. He does not give an example. He also calls the bonds synapses. A sequence of twenty note attacks can be written with `1..n` and seven note cells. Duration, rest, octave, a note held under another, and tempo are unsaid, so that sequence is not yet the heard phrase. The piece is Brilla Brilla la Stellina. The work of 3 December 2026 stops on this attempt. From it, the cells will have to evolve in order to perform the phrase. He leaves the way of that evolution for later. The attempt is in `docs!vision.md` under "A tissue of seven notes, tried 3 December 2026". The statements are in `docs!vision.md` under "The ordinatore of a label" and "Bonds inside the heart".

## 13. Open decisions

- DNA representation: typed IR, bytecode, instruction graph, or another form;
- precise meaning and scope of fuzzy logic;
- mutation and recombination operators;
- definition and scheduling of “cycles”;
- fitness metrics and task-specific objective format;
- whether neural state belongs to the lineage, DNA version, or instance;
- memory retention, privacy, and migration policies;
- runtime implementation language and execution engine;
- peer identity, protocol, and compatibility strategy;
- the open collisions in `docs!vision.md` under "Incongruenze ancora aperte". Closed on 17 November 2026: a better mutation against the quorum, and an authored score against emergence. Still open: input against resilience, acceptance before three cells, what "identical" means, dynamic opcode against a persisting weight, whether a changing weight is still a constant cell, macro-group against tissues of tissues, who can read a dream above the cell, and one cell at a time against several starts. The constant symbol was stated on 3 December 2026: a symbol is a cell, `(1)` defines the numeric constant, and `'hello word'` is a cell that releases a constant of characters. A string cell is a tissue of character cells, and `=('Hello world')` returns the sequence of those characters from 1 to n as the final output list. `('Hello')` means that tissue, because every symbol is a cell. The parentheses after a label are the ordinatore: `1..n` is sequentiality, `n` is pure parallelism, and `n-1=n` puts all the stimuli of the chain on the last element in parallel. `1..n-1=n` is that gathering in sequence. A human subtraction uses the sequential ordinatore because the sequence determines the result. The ordinatori initialize bonds inside the heart of a cell, and a bond can mutate. A formed cell executes when a stimulus arrives. The first demonstration, chosen on 27 November 2026, is the local compiler of one counting cell, recorded in section 14. Also unsaid: what counts as sufficient dream, and which clock measures fitness time.
- confirmed on 3 December 2026, recorded in section 15: the compiled cell stays opcode, the native program is the CVM interpreter, and the compiler is later written in Cell. Whether that interpreter is itself later written in Cell stays open. Also open from the same evening: what the relative index `=1` addresses, and whether `(1)` is the handwritten legend in which `(` opens reading for processing. `=(1)` is stated: it sends a null stimulus, and the cell returns a stimulus whose value is 1.

## 16. Tessuti dei dispositivi

Ogni dispositivo è esposto al programma come tessuto specializzato. Il bootstrap attuale usa un adattatore rappresentato da una cellula. Il lato di uscita riceve stimoli e li traduce in un effetto su video, audio o stampante. Il lato di ingresso traduce eventi di tastiera e mouse in stimoli che possono attraversare altre cellule prima di raggiungere un'uscita. Il programma indirizza il tessuto. L'adattatore dell'host gestisce la periferica o la sua simulazione. La sintassi è in `docs!syntax.md`.

### Inizializzazione e monitor

Il compilatore può eseguire un file iniziale che legge le caratteristiche del dispositivo e crea il tessuto. Per un monitor di larghezza e altezza date in pixel, il tessuto contiene larghezza × altezza cellule, una per pixel. Una libreria riceve il testo come stimolo, lo rende in pixel e aggiorna le cellule interessate. L'indirizzamento dei pixel e la rappresentazione degli aggiornamenti restano da definire.

### Audio parallelo e Dream

Quando più voci devono suonare in parallelo, si clona la cellula che espone l'interfaccia verso il driver sonoro. Ogni clone gestisce gli stimoli della propria voce, compresi i cambi di frequenza e la chiusura del suono. La modalità con cui il driver combina le voci resta da definire.

Dopo aver generato il pattern sonoro di una nota, la cellula audio può conservarne nel Dream un breve campione riutilizzabile. Se uno stimolo successivo richiede lo stesso pattern, il Dream può fornire il campione già generato. La clonazione gestisce più voci simultanee e il Dream evita di rigenerare un pattern disponibile. Restano aperti i criteri per riconoscere lo stesso pattern e il modo in cui i cloni accedono ai campioni.
