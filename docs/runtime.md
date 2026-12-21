# A stimulus through Cell

[English introduction](../README.md) · [Introduzione italiana](../README.it.md) · [Current syntax](../docs!syntax.md)

Imagine a program that answers the same question twice. In Cell you can inspect which cell produced each answer, what it remembered and which connection carried the result.

## The biological analogy

| Analogy | Cell term | What to inspect |
| --- | --- | --- |
| Protein | Stimulus | The value moving through a connection |
| Cytoplasm | Dream | Local memory, learned associations and measured response times |
| Nucleus | Kernel | Instructions that consume inputs and produce outputs |
| Tissue | Tissue or *trama* | Cells and nested tissues connected by an ordering |
| Inherited information | Genome | The program's structure, code and inheritable knowledge |

These are programming analogies. The word `SIGNAL` has a precise meaning in Kernel code. It reads the last value consumed from an input channel. Reading it leaves the queue untouched.

## Follow one number

Open [factorial](../examples/fattoriale.cell) in Studio and run **Debug** with `4, 4`. Start with a new program and the default error tolerance of zero.

1. [Natural](../devices/Natural.cell) emits the first 4 as one stimulus. The connection to `cellFattoriale` is an **Entanglement**.
2. The input arrives in a first-in, first-out queue (FIFO). The cell consumes the value. The initial Dream entry `peso 4 = opcode` directs the first computation to the Kernel.
3. The Kernel multiplies 1 × 2 × 3 × 4. The verified association is now `4 → 24`.
4. The cell publishes 24 to its output FIFO. [RasterizeText](../library/RasterizeText.cell) converts the digits to pixels for [Video](../devices/Video.cell).
5. The second 4 uses the learned answer. The same output path carries 24 again. Compare the number of multiplication steps in the two traces.

The latency for this example starts when the number reaches the cell and ends when the answer enters its output FIFO. It includes input queueing. Rendering runs downstream. During inactivity, the model's confidence and accuracy stay unchanged.

## How stimuli move and change

In [the parallel group example](../examples/sotto-ordinatore.cell), `1..(2,3)..4` sends the output of position 1 to positions 2 and 3 concurrently. Position 4 starts processing the first result immediately. Each later result waits for its turn on the same inlet. The order follows arrival time, so either branch can be first. A silent branch never holds up the other one.

**Ordering and passage.** An ordering initializes the connections inside a tissue when it is built. Between tissues, `=` passes a stimulus through existing ports. The final dot refers to the start of its own line. In `[A] = [B] = .` the output of B returns to A. With `= [A] = [B]` followed by `[B] = .` on a separate line, A starts B once and B feeds itself. Each returning stimulus reaches all exposed inputs of the destination. Parallel feedback can multiply the number of stimuli. See the [bounded execution tests](../tests/feedback.test.mjs).

**Input and output.** Each connector owns a queue. `INPUT` reads and removes a value from `INPUT[1]`. Multiple Kernels can share a cell. The first reader consumes the value. An empty read sets the corresponding `SIGNAL` to `NULL`. `OUTPUT` defaults to the first output and retains its last emitted value.

**Recall and prediction.** An exact verified answer can be reused. For unknown numeric inputs the experimental [radial basis model](../src/cellc/dream.mjs) scores previously learned outputs. Confidence is a heuristic. Accuracy is the observed fraction of checked predictions that were correct. At zero tolerance, predictions can be evaluated internally while the Kernel supplies the answer. Positive tolerance can allow an early answer. If verification finds an error, the correction applies to future stimuli. Downstream effects are never rolled back. Keep the default for calculations requiring exact results.

**Cell and tissue.** Eligible numeric cells learn independently. Sequential numeric tissues built from those cells can learn their own input and output pairs, even when nested. They still execute their members. The [tests](../tests/factorial.test.mjs) include an inner tissue that squares 3 to get 9 and an outer tissue that squares the result to get 81.

## Lifetime and inheritance

### Resolving a name

On first use, the compiler checks existing declarations and then looks for a matching library before allocating a new cell or tissue. The CLI searches beside the referring source, then in [devices](../devices/) and [library](../library/). Studio uses the two project directories. Both `(Audio)` and `[Audio]` can load [Audio.cell](../devices/Audio.cell), including when the first use is a clone. Module exports are case-sensitive.

If no file exists, an isolated reference receives a one-cell tissue at the first free index unless an explicit index applies. A new cell inside an explicit sequence occupies its assigned position. Neither case supplies a specialized Kernel. A malformed module, a circular import or a missing export is a compilation error.

### Indices and aliases

The declaration `centouno = 101` defines a numeric constant. In contrast, `centouno = (101)` defines a local cell whose initial output is 101. A tissue named `[centouno]` uses the index of the constant if defined. The compiler assigns other named tissues free indices starting at zero. A leading digit can be part of a name such as `1total`.

Multiple labels can identify one tissue. If both `centouno` and `fattoriale` have the value 101, edits through `[fattoriale]` affect the same tissue reached through `[centouno]` or `[101]`. All three share one Dream and one set of connections.

Kernel registers hold values for one execution cycle. The cell's local Dream memory survives across stimuli. When `centouno` has the value 101, `DREAM[centouno]` and `DREAM[101]` address the same slot. See the [alias and running sum examples](../docs!syntax.md#etichette-valori-e-indici).

[Cell Machine](../src/cellc/machine.mjs) owns lifecycle transitions and replica selection. A clone starts in `BIRTH` with its own copy of the Dream, empty connector queues and a fresh `SIGNAL` cache. Existing queued work stays with the original cell. The [bridge example](../examples/bridge.cell) demonstrates routing to another worker.

The [source](../examples/fattoriale.cell) can already carry initial Dream associations. A complete portable Genome that captures evolved code, learned models and tissue structure across Machines is a research goal. Closing Studio leaves a running Machine intact. Stopping the Machine ends its live sessions.

## Find the implementation

| Question | Start here |
| --- | --- |
| How does source become instructions? | [Compiler](../src/cellc/compile.mjs) and [opcodes](../src/cellc/opcode.mjs) |
| How are tissues wired? | [Cell construction and propagation](../src/cellc/cell.mjs) |
| How does a stimulus reach a Kernel? | [Execution](../src/cellc/run.mjs) and [Kernel steps](../src/cellc/kernel.mjs) |
| What does Studio see? | [Machine server](../src/cellc/server.mjs) and [Studio](../src/editor/editor.mjs) |
| Which behaviors can I reproduce? | [Machine tests](../tests/machine.test.mjs) and [end-to-end examples](../tests/standalone.test.mjs) |
