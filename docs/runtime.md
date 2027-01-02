# A stimulus through Cell

[Cell 0.4.0-beta.4](../CHANGELOG.md) · [Programming guide](../docs/guida.md)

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

**Nested sequences.** In `1..(2..3,4..5)..6`, the two sequences run concurrently and share one serialized inlet at position 6. In [`1..(2..3,4..5),6`](../examples/ingressi-paralleli.cell), positions 3 and 5 instead feed separate FIFOs at position 6. The first branch feeds `INPUT[1]` and the second feeds `INPUT[2]`, regardless of arrival order. Both can receive stimuli concurrently. Each individual Kernel still runs one cycle at a time.

**Descending paths and edits.** A range follows its endpoints inclusively, including inside parallel branches. With six positions, `n-1..2` visits 5, 4, 3 and 2. In [the insertion example](../examples/innesto.cell), `[RETE] (1..(2..3,4..5,+),6) =+> (G)` adds a third branch from A through G to F. Repeating the insertion has no effect. Use `[RETE] (1..(2..3,4..5,-),6) =-> (G)` to detach that branch while keeping G available. The compiler resolves these edits before wiring the program. With no ordering supplied, `[RETE] =+> (G)` appends G to the existing collection.

Each `+` slot has a local order. For an empty slot, `=+>` and `=>+` produce the same result. Once the slot contains G and H, inserting I with `=+>` gives I, G, H. Using `=>+` gives G, H, I. Removing a member preserves the relative order of the remaining branches. These positions determine inlet numbering independently of arrival time.

**Local feedback.** A trailing dot in `2..3.` routes position 3 back to position 2. In `1..(2..3.,4..5)..6`, only position 5 forwards its output to 6. The other branch cycles independently until it stops emitting or execution ends.

**Shared insertion.** In [the shared insertion example](../examples/innesto-condiviso.cell), `1..(2..+,3..+)..4` inserts one cell at the common endpoint of the marked paths. Both paths feed a single FIFO. Each result continues to position 4 once. With `1..(2,3),+..4` the same receiver has two independent input FIFOs.

**Sequential insertion.** In [the linear example](../examples/innesto-sequenziale.cell), `1..2..+..3..4` places the new member between the original positions 2 and 3. The compiled ordering uses `1..2..n-1..n` so the final two members retain their roles as the gap grows or shrinks. Subsequent edits can use the original numbering or the relative suffix.

## Autonomous cycles and FIFO pressure

Every Kernel has its own cycle. The [autonomous counter](../examples/contatore-autonomo.cell) starts once and increments its Dream until the fifth output triggers `SLEEP`. The [connected counter](../examples/cicli.cell) sends four outputs through an ordered tissue after one input. Each cycle reuses the outgoing route without enqueuing a synthetic input. The reference Machine yields between cycles while the Kernel remains in `RUNNING`. Constant output, an unchanged Dream and empty input all allow another cycle. A final unconditional `SLEEP` makes a handler respond once per arrival. Conditional sleep only takes effect when executed. See [continuous output](../examples/ciclo-continuo.cell) and [empty input](../examples/ciclo-vuoto.cell). The host can tune `cycleMs` (default 1 ms). The scheduler backs off quiet cycles and waits for capacity under FIFO pressure.

In [sospensione.cell](../examples/sospensione.cell), `SLEEP KERNEL[2]` interrupts the current invocation immediately, including a pending `DELAY` or `WAIT`. Completed Dream writes and emitted stimuli survive. A wake starts at the first instruction with fresh registers and a fresh cursor. Internal bookkeeping such as recording a state transition must preserve these observable effects.

Each connector key includes its domain. The [channel example](../examples/canali.cell) shows how `OUTPUT[1]`, `OUTPUT[BYTE(1)]` and `OUTPUT[INT(1)]` maintain independent queues. Omitting the index selects the free numeric key 1. Sparse keys do not allocate intervening channels. Each input has its own read-only SIGNAL cache shared by all Kernels of the cell. The [typed input example](../examples/ingresso-tipizzato.cell) connects a new input while preserving the previous read on the default input.

An unconnected output keeps its FIFO. Attaching a destination releases the backlog in order. Studio shows the logical key, queue depth and estimated memory per connector. The bootstrap estimates the payload plus 16 bytes per entry. Set `CELL_FIFO_LIMIT_BYTES` on the Machine or pass `fifoLimitBytes` to its constructor to change the default of 65,536 bytes per queue.

At the threshold the Machine emits a pressure event. An autonomous producer waits between cycles when its output or a directly connected local input is under pressure. Draining to half the threshold clears the alarm. This is a scheduling threshold, not a hard allocation limit. The Machine policy can inspect `fifoPressure` and propose `APOPTOSIS`. Pending outputs must drain before the cell retires.

## Structured stimuli, waiting and RNA

A JSON object or array occupies one FIFO entry. Reading `INPUT` consumes it and updates the shared `SIGNAL` cache. `SIGNAL[1][note][0]` reads a field and an array item without another dequeue. The [structured stimulus example](../examples/stimolo-strutturato.cell) stores a complete message in Dream.

`WAIT` evaluates its condition and suspends the calling Kernel while the condition is false. The Machine subscribes to changes in the operands. `WAIT INPUT[2] != NULL` consumes an entry on a successful read. `WAIT SIGNAL[2] != NULL` observes the last read by any Kernel. Inspect `STATE(KERNEL[2])`, `PREVIOUS STATE(KERNEL[2])` and `NEXT STATE(KERNEL[2])` for local execution state. An explicit wait uses `WAITING` and an idle Kernel uses `SLEEP`.

In the [RNA example](../examples/rna.cell), the recipient decides whether to install code. `OUTPUT = RNA(KERNEL[2])` sends the code with a type tag. After reading `INPUT`, the recipient can inspect the cached message and replace an existing Kernel with `KERNEL[2] = SIGNAL[1][code]`. The composition operator `=>+` is invalid inside a Kernel. The Machine validates Cell instructions before interrupting an old cycle. To allow it to finish first, use `WAIT STATE(KERNEL[2]) == SLEEP`. The receiver retains its Dream, completed writes, ports and cache. Use trusted sources. Checking a message's type and version alone cannot establish its origin.

## Queue storage and network bridges

Each structured FIFO entry contains compact UTF-8 JSON, optionally compressed with DEFLATE if the payload is at least 32 bytes and compression saves space. The Machine seals it with AES-256-GCM using an ephemeral key local to this execution. The format adds 29 bytes including the encoding flag, nonce and authentication tag. Small messages can grow. A dequeue authenticates the entry before decoding it. Scalar values use the existing fast path. Debuggers, Dream, SIGNAL and the receiving process can access decoded data.

Upgrade both bridge endpoints together. TCP and mTLS use CEL1 for small messages and accept legacy CEL1 frames up to 8 MiB. JSON messages over 256 KiB use contiguous CEL2 fragments compressed independently. Each carries the transfer ID, total byte length and byte offset. The receiver validates order and size before exposing one complete message. A resumed session retries the entire unacknowledged envelope after discarding partial fragments. Allow memory for the entire decoded envelope (up to 64 MiB). Each structured FIFO entry is limited to 32 MiB. The HTTP API and local worker channels are separate. Ordinary stream responses omit the replica's Dream and port snapshots. Debug sessions can include them.

The destination schedules the replica's own Kernel cycles. After a delivery returns, the bridge routes further outputs by replica address and peer session. Activity notifications keep the program alive until the replica is idle. Stopping a program cancels pending waits and releases its replicas. Closing a Studio tab or losing the socket leaves the replicas running.

### Bridge recovery

The Machine owns the bridge queues. After accepting a complete envelope into its receive FIFO, it acknowledges that channel's sequence number. The sender retains a serialized copy until acknowledgement. Replaying a number repeats the acknowledgement without a second enqueue. Two identical values with different sequence numbers are distinct stimuli. The first implementation sends one outstanding envelope per connection to preserve ordering across outputs and lifecycle events. Under pressure the Machine can pause autonomous producers between cycles. Debug frames can be dropped.

For registered peers the retry delay grows from 100 ms to 5 seconds. Embedders can pass a socket factory as the third argument to `Bridge.connectStream`. Both ends must retain the session and sequence counters. mTLS requires the same peer certificate. See the [recovery tests](../tests/reconnect.test.mjs).

### Controlled shutdown and recovery

Set `CELL_PEER_STATE` to enable periodic snapshots of hosted replicas, queues and session cursors. `CELL_CHECKPOINT_MS` defaults to 5000. Restart with the same Machine ID and credentials. The origin must keep its session. A crash can lose changes after the last snapshot, including acknowledgements. External effects can repeat.

Run `node src/cellc/cli.mjs serve examples/recovery/a.json` for a standalone persistent process. The optional `monitor.mjs` starts a local process group, prepares a common checkpoint and restarts the group from its last committed manifest. The optional `blockchain.mjs` stores signed encrypted snapshots and incremental blocks on independent nodes. Concurrent branches retain independent Dreams. A per-cell Fitness comparison selects the active copy after reconnection. See the [recovery guide](recovery.md) for examples and failure boundaries.

For a local program, use `node src/cellc/cli.mjs save examples/criogenesi.cell --state state.bin --after 150` followed by `node src/cellc/cli.mjs resume state.bin`. The two outputs are 1 and 42. A `.json` suffix selects readable JSON. Other suffixes select a versioned header followed by raw DEFLATE. Both formats contain executable code and decoded queue contents. Limit file access, use encrypted storage and load trusted files only.

The execution returned by `prepareExecution` exposes the following operations.

- `await execution.freeze()` stops the local execution and returns its image. Pass a cell, name or list to restrict the operation. Tissues include nested members.
- `execution.snapshot(selection)` refreshes the image after further arrivals on retained links. `execution.thaw(selection)` resumes in place.
- `await execution.freeze(selection, {detach:true})` cuts external links for transfer. Both endpoints discard the old queues. Save needed data in Dream before detaching. Internal links retain their queues.
- `writeState(file, image)` and `readState(file)` come from `src/cellc/checkpoint.mjs`. `restoreExecution(readState(file), options)` creates a frozen execution. Call `thaw(selection, addressMap)` to resume. The optional map translates saved addresses into local ones. For unresolved addresses, call `reconnect(selection, addressMap)` once the targets exist. Use a whole execution or a detached group for portable images.

`AGE` counts elapsed lifetime including sleep and waits. Freezing pauses it and preserves the remaining delay, registers and FOR cursor. TIME reads the destination clock. Physical devices and effects already delivered outside the Machine cannot be rewound.

Try [the remote counter](../examples/cicli-remoti.cell) and [two concurrent Kernels](../examples/kernel-remoti.cell) with the local worker named M2. The expected video outputs are 1, 2, 3, 4 and 10, 1, 2, 3 respectively.

```sh
node src/cellc/cli.mjs run examples/cicli-remoti.cell --peer M2 --out build/cicli-remoti
node src/cellc/cli.mjs run examples/kernel-remoti.cell --peer M2 --out build/kernel-remoti
```

For incremental delivery, [blocchi.cell](../examples/blocchi.cell) sends two independent selections with `OUTPUT = FOR`. The receiver combines them by key with `MERGE` and emits 10 and 40 once all four fields are present.

For network connections configure distinct endpoint identities and a dedicated private trust root using `CELL_BRIDGE_CERT`, `CELL_BRIDGE_KEY` and `CELL_BRIDGE_CA`. Run `node src/cellc/peer.mjs M2 5190 <bind-address>` on the replica host and pass `M2@<certificate-hostname>:5190` to the originating Machine server. The peer listener requires mutual TLS 1.3. Plain TCP is limited to loopback integrations without bridge credentials. See [configuration](../docs!syntax.md#bridge-tra-cell-machine) and [packet tests](../tests/packets.test.mjs).

## Lifetime and inheritance

The [system library](../library/system.cell) supplies independent cell definitions on demand, after program declarations and project-local files. The accumulator `(+)` consists of three instructions. `READ INPUT valore` consumes the triggering inlet, `ADD DREAM[0], @valore` updates the total, and `OUTPUT = DREAM[0]` publishes it. The three-operand form `ADD destination, left, right` writes a sum without emitting it.

The Kernel also supports `SUB`, `MUL`, `DIV`, `MOD` and unary `NEG`. Free arithmetic keeps exact integers, finite decimals and reduced fractions. In local queues the Machine can store a free integer in a narrow signed or unsigned lane when this reduces its payload. The next operation can widen it. Casting to an integer domain explicitly selects modular arithmetic.

An explicit domain travels with the stimulus through queues, registers, signals, the Dream and inter-machine links. Two different explicit domains produce a free result. A single explicit domain or two matching domains constrain the result. For instance, [domini.cell](../examples/domini.cell) increments `BYTE(255)` and `255` twice. The Dream learns separate responses and the display shows `0`, `256`, `0`, `256`. See the [syntax reference](../docs!syntax.md#aritmetica-del-kernel-tipi-e-domini) for the available casts and division rules.

Division and remainder by zero preserve the dividend and push a frame onto the stimulus's anomaly stack. In [anomalie.cell](../examples/anomalie.cell), the receiving cell reads the latest dividend with `ANOMALY(DREAM[0])[1][left]` and the earlier one with `ANOMALY(DREAM[0])[2][left]`. Each frame records the operation, cause, operands and, when available, the originating cell and Kernel. At a join, shared events appear once and independent occurrences remain separate. The stack travels with the stimulus and stays outside its Dream key. `CLEAR ANOMALY(DREAM[0]);` removes only the selected value's reference.

`SLEEP` ends the current cycle and discards local registers and the current `FOR` view. A stimulus on any inlet or an explicit `WAKE` starts a fresh cycle. A normal `WAIT` preserves the cursor and resumes at the next instruction. An explicit `WAKE` on a waiting Kernel cancels the subscription and restarts the Kernel. The Machine emits one diagnostic per prolonged wait after `CELL_WAIT_ALARM_MS` milliseconds (default 30000, 0 disables it). See the [wake example](../examples/risveglio.cell).

`FOR DREAM[1]` selects one level of a tree. The Kernel retains ordered keys and resolves values against the current Dream on each access. `FILTER` and `ORDER` run once per selection. `DREAM[2] = FOR` saves an independent copy. See the [copy example](../examples/for-copia.cell).

The default Machine policy proposes cell sleep when all Kernels explicitly suspend and the queues and pending operations are clear. A Kernel can veto the proposal with `IF NEXT STATE == SLEEP : NOT SLEEP;`. Storage placement remains internal to the Machine.

### Resolving a name

The compiler reuses declared names first. For an unresolved symbol it checks the local `symbol.cell`, then [system.cell](../library/system.cell), then dedicated files in [devices](../devices/) and [library](../library/), before allocating a relative ID. The CLI looks beside the referring source. In Studio, select project files under **Librerie locali**. Opening another source clears the selection. An invalid local definition stops compilation. Both `(Audio)` and `[Audio]` can load [Audio.cell](../devices/Audio.cell), including when the first use is a clone. Module exports are case-sensitive.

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

### Multi-host recovery

Run a management service on each host with `fleet.mjs`. Register the endpoints in `CELL_STUDIO_MONITORS` on the Studio server. A trusted coordinator can pin a generation across groups and retry a partially completed restore. Group activation is progressive. See the [deployment guide](monitor.md) for identity provisioning, transport, optional presence relay, and failure cases.
