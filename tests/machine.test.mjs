import test from "node:test";
import { Bridge } from "../src/cellc/bridge.mjs";
import { createServer } from "node:net";
import { once } from "node:events";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runProgram, prepareExecution } from "../src/cellc/run.mjs";
import { createCell, openThreads } from "../src/cellc/cell.mjs";
import { numericConstant } from "../src/cellc/numbers.mjs";
import { compileSource } from "../src/cellc/compile.mjs";

async function run(source, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell02-"));
  const events = [];
  try {
    const result = await runProgram(source, dir, undefined, {
      trace({kind, cell, stimulus}) { events.push([kind, cell?.name, stimulus]); }, ...options,
    });
    return { ...result, events, emitted: name => events.filter(e => e[0] === "fifo" && e[1] === name).map(e => e[2]) };
  } finally { fs.rmSync(dir, {recursive:true, force:true}); }
}

for (const slow of [2, 3]) {
  test(`sotto-ordinatore: il ramo ${slow} arriva secondo, D elabora uno stimolo alla volta`, {timeout:3000}, async () => {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const order = slow === 2 ? "1..(2,3)..4" : "1..(n-1, 2)..n";
    const {cells, events} = await run(`
[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: DELAY 2; OUTPUT = 2; SLEEP;})
[C]({Kernel: DELAY 3; OUTPUT = 3; SLEEP;})
[D]({Kernel: DELAY 4; OUTPUT = INPUT; SLEEP;})
[RETE](${order}) = (A),(B),(C),(D)
= [RETE]`, {
      instruction(step) {
        if (Number(step.time) === slow) return wait;
        if (Number(step.time) === 4) {
          release();
          return new Promise(resolve => setImmediate(resolve));
        }
      },
    });
    const fast = 5 - slow;
    assert.deepEqual(events.filter(([kind, name]) => name === "D" && ["cell","fifo"].includes(kind)), [
      ["cell","D",String(fast)], ["fifo","D",String(fast)], ["cell","D",String(slow)], ["fifo","D",String(slow)],
    ]);
    assert.equal(cells.find(c => c.name === "D").entanglements.input.length, 1);
  });
}

test("NULL sostituisce lo stimolo precedente, un Kernel senza OUTPUT ferma il ramo", async () => {
  const {emitted} = await run(`
[A]({Kernel: OUTPUT = 7; SLEEP;})
[B]({Kernel: INPUT; OUTPUT = NULL; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[D]({Kernel: DREAM[0] = INPUT; SLEEP;})
[E]({Kernel: OUTPUT = 9; SLEEP;})
[R](1..n) = (A),(B),(C),(D),(E)
= [R]`);
  assert.deepEqual(emitted("C"), [null]);
  assert.deepEqual(emitted("E"), []);
});

test("sotto-ordinatore: un ramo silenzioso lascia passare il risultato dell'altro", async () => {
  const {emitted} = await run(`
[Origine]({Kernel: OUTPUT = 7; SLEEP;})
[Passo]({Kernel: OUTPUT = INPUT; SLEEP;})
[Prima]({Kernel: OUTPUT = INPUT; SLEEP;})
[Filtro]({Kernel: INPUT; SLEEP;})
[Seconda]({Kernel: OUTPUT = INPUT; SLEEP;})
[Fine]({Kernel: OUTPUT = INPUT; SLEEP;})
[R](1..3..(4,5)..n) = (Origine),(Passo),(Prima),(Filtro),(Seconda),(Fine)
= [R]`);
  assert.deepEqual(emitted("Passo"), ["7"]);
  assert.deepEqual(emitted("Fine"), ["7"]);
});

for (const parallel of [true, false]) {
  const end = parallel ? ", 6" : "..6";
  test("sotto-ordinatore con sequenze e finale " + end, async () => {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const {events, cells, emitted} = await run(`
[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: DELAY 2; OUTPUT = 2; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[D]({Kernel: OUTPUT = 4; SLEEP;})
[E]({Kernel: OUTPUT = INPUT; SLEEP;})
[F]({Kernel: DELAY 6; IF AVAILABLE(INPUT) > 0 : OUTPUT = INPUT; SLEEP;}${parallel ? "{Kernel: IF AVAILABLE(INPUT[2]) > 0 : OUTPUT = INPUT[2]; SLEEP;}" : ""})
[RETE](1..(2..3,4..5)${end}) = (A),(B),(C),(D),(E),(F)
= [RETE]`, {
      instruction(step) {
        if (Number(step.time) === 2) return wait;
        if (Number(step.time) === 6) {
          release();
          return new Promise(resolve => setImmediate(resolve));
        }
      },
    });
    const inputs = cells.find(c => c.name === "F").entanglements.input;
    assert.equal(inputs.length, parallel ? 2 : 1);
    if (parallel) assert.deepEqual(inputs.map(port => port.from.name), ["C","E"]);
    assert.deepEqual(events.filter(([k,n]) => k === "cell" && n === "F").map(e => e[2]), ["4","2"]);
    assert.deepEqual(emitted("F"), ["4","2"]);
  });
}

test("sotto-ordinatore ricorsivo dentro un ramo", async () => {
  const {emitted} = await run(`
[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: OUTPUT = 2; SLEEP;})
[C]({Kernel: OUTPUT = 3; SLEEP;})
[D]({Kernel: OUTPUT = 4; SLEEP;})
[E]({Kernel: OUTPUT = INPUT; SLEEP;})
[F]({Kernel: OUTPUT = 6; SLEEP;})
[G]({Kernel: OUTPUT = INPUT; SLEEP;})
[R](1..(2..(3,4)..5,6)..n) = (A),(B),(C),(D),(E),(F),(G)
= [R]`);
  assert.deepEqual(emitted("E").sort(), ["3","4"]);
  assert.deepEqual(emitted("G").sort(), ["3","4","6"]);
});

const editable = `
[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: OUTPUT = 2; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[D]({Kernel: OUTPUT = 4; SLEEP;})
[E]({Kernel: OUTPUT = INPUT; SLEEP;})
[F]({Kernel: IF AVAILABLE(INPUT) > 0 : OUTPUT = INPUT; SLEEP;}{Kernel: IF AVAILABLE(INPUT[2]) > 0 : OUTPUT = INPUT[2]; SLEEP;}{Kernel: IF AVAILABLE(INPUT[3]) > 0 : OUTPUT = INPUT[3]; SLEEP;})
[G]({Kernel: OUTPUT = 7; SLEEP;})
[RETE](1..(2..3,4..5),6) = (A),(B),(C),(D),(E),(F)`;

test("innesto e rimozione idempotenti in un gruppo di rami", async () => {
  const add = "[RETE] (1..(2..3,4..5, +), 6) =+> (G)";
  const remove = "[RETE] (1..(2..3,4..5, -), 6) =-> (G)";
  for (const relative of [false,true]) {
    for (const cut of [false,true]) {
      let source = [editable,add,add,...(cut ? [remove,remove] : []),"= [RETE]"].join("\n");
      if (relative) source = source.replace(/, *6\)/g, ",n)");
      const {machine,emitted} = await run(source);
      assert.deepEqual(machine.names.get("F").entanglements.input.map(b => b.from.name),
        cut ? ["C","E"] : ["C","E","G"]);
      assert.deepEqual(emitted("F").sort(), cut ? ["2","4"] : ["2","4","7"]);
      assert.ok(machine.names.has("G"));
    }
  }
});

test("testa e coda sono relative al segnaposto anche dopo rimozioni", async () => {
  for (const [operator, expected] of [["+>", ["I","G","H"]], [">+", ["G","H","I"]]]) {
    const source = `${editable.replace(",6)", ",n)")}
[H]({Kernel: OUTPUT = 8; SLEEP;})
[I]({Kernel: OUTPUT = 9; SLEEP;})
[RETE](1..(2..3,4..5,+),n) =+> (G)
[RETE](1..(2..3,4..5,+),n) =>+ (H)
[RETE](1..(2..3,4..5,+),n) =+> (I)
[RETE](1..(2..3,4..5,-),n) =>- (G)
[RETE](1..(2..3,4..5,-),n) =-> (I)
[RETE](1..(2..3,4..5,+),n) =+> (G)
[RETE](1..(2..3,4..5,+),n) =${operator} (I)
[RETE](1..(2..3,4..5,+),n) =${operator} (I)
= [RETE]`;
    const {machine} = await run(source);
    assert.deepEqual(machine.names.get("F").entanglements.input.map(b => b.from.name), ["C","E",...expected]);
    assert.deepEqual(machine.names.get("RETE").places, ["A","B","C","D","E","F",...expected]);
  }
});

test("senza ordinatore esplicito il nuovo membro segue il termine della rete", async () => {
  const {events} = await run(editable + "\n[RETE] =+> (G)\n= [RETE]");
  assert.deepEqual(events.filter(([k,n]) => k === "cell" && n === "G").map(e => e[2]).sort(), ["2","4"]);
});

test("l'innesto non può cambiare altri rami della rete", async () => {
  await assert.rejects(run(editable + "\n[RETE](1..(3..2,4..5,+),6) =+> (G)"), /Innesto incompatibile/);
});

test("estensione e rimozione in coda con estremo fisso o relativo", async () => {
  for (const order of ["1..2", "1..n"]) {
    const source = `[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: OUTPUT = INPUT; SLEEP;})
[G]({Kernel: OUTPUT = INPUT; SLEEP;})
[R](${order}) = (A),(B)
[R] =+> (G)`;
    const added = await run(source + "\n= [R]");
    assert.deepEqual(added.events.filter(e => e[0] === "cell").map(e => e[1]), ["A","B","G"]);
    const removed = await run(source + "\n[R] =-> (G)\n= [R]");
    assert.deepEqual(removed.events.filter(e => e[0] === "cell").map(e => e[1]), ["A","B"]);
  }
});

test("rami discendenti con indici relativi", async () => {
  const {events} = await run(editable.replace("2..3,4..5", "3..2,n-1..4") + "\n= [RETE]");
  const names = events.filter(e => e[0] === "cell").map(e => e[1]);
  assert.deepEqual(names.filter(n => n === "B" || n === "C"), ["C","B"]);
  assert.deepEqual(names.filter(n => n === "D" || n === "E"), ["E","D"]);
});

const shared = `
[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: DELAY 2; OUTPUT = 2; SLEEP;})
[C]({Kernel: DELAY 3; OUTPUT = 3; SLEEP;})
[D]({Kernel: OUTPUT = INPUT; SLEEP;})
[G]({Kernel: DELAY 5; OUTPUT = INPUT; SLEEP;})
[RETE](1..(2,3)..4) = (A),(B),(C),(D)`;

for (const slow of [2,3]) {
  test("due innesti sequenziali condividono G, secondo arrivo " + slow, async () => {
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const add = "[RETE](1..(2..+,3..+)..4) =+> (G)";
    const {events,machine,emitted} = await run([shared,add,add,"= [RETE]"].join("\n"), {
      instruction(step) {
        if (Number(step.time) === slow) return wait;
        if (Number(step.time) === 5) {
          release();
          return new Promise(resolve => setImmediate(resolve));
        }
      },
    });
    const values = [String(5 - slow), String(slow)];
    assert.deepEqual(machine.names.get("RETE").places, ["A","B","C","D","G"]);
    assert.equal(machine.names.get("G").entanglements.input.length, 1);
    assert.equal(machine.names.get("G").entanglements.output.length, 1);
    assert.deepEqual(events.filter(([k,n]) => n === "G" && ["cell","fifo"].includes(k)),
      values.flatMap(v => [["cell","G",v],["fifo","G",v]]));
    assert.deepEqual(emitted("D"), values);
  });
}

test("rimozione dell'innesto condiviso ripristina i due percorsi", async () => {
  const {machine,emitted} = await run(shared + `
[RETE](1..(2..+,3..+)..4) =>+ (G)
[RETE](1..(2..-,3..-)..4) =-> (G)
= [RETE]`);
  assert.deepEqual(machine.names.get("RETE").places, ["A","B","C","D"]);
  assert.deepEqual(emitted("G"), []);
  assert.deepEqual(emitted("D").sort(), ["2","3"]);
});

test("solo i rami con il segnaposto attraversano il ricevitore condiviso", async () => {
  const source = shared.replace("[RETE](1..(2,3)..4) = (A),(B),(C),(D)",
    "[E]({Kernel: OUTPUT = 9; SLEEP;})\n[RETE](1..(2,3,4)..n) = (A),(B),(E),(C),(D)");
  const {emitted} = await run(source + "\n[RETE](1..(2..+,3,4..+)..n) =+> (G)\n= [RETE]");
  assert.deepEqual(emitted("G").sort(), ["2","3"]);
  assert.deepEqual(emitted("D").sort(), ["2","3","9"]);
});

test("la virgola collega i due rami a ingressi distinti di G", async () => {
  const {machine,emitted} = await run(shared.replace("DELAY 5; OUTPUT = INPUT;", "IF AVAILABLE(INPUT) > 0 : OUTPUT = INPUT; SLEEP;}{Kernel: IF AVAILABLE(INPUT[2]) > 0 : OUTPUT = INPUT[2];") + `
[RETE](1..(2,3),+..4) =+> (G)
= [RETE]`);
  assert.deepEqual(machine.names.get("G").entanglements.input.map(b => b.from.name), ["B","C"]);
  assert.deepEqual(emitted("D").sort(), ["2","3"]);
});

const linearNetwork = order => `
[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: OUTPUT = INPUT; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[D]({Kernel: OUTPUT = INPUT; SLEEP;})
[G]({Kernel: OUTPUT = INPUT; SLEEP;})
[H]({Kernel: OUTPUT = INPUT; SLEEP;})
[I]({Kernel: OUTPUT = INPUT; SLEEP;})
[RETE](${order}) = (A),(B),(C),(D)`;

test("innesto sequenziale: la coda resta ancorata a n-1 e n", async () => {
  for (const order of ["1..4","1..n","1..2..3..4"]) {
    const source = linearNetwork(order) + "\n[RETE](1..2..+..3..4) =+> (G)";
    const first = await run(source + "\n= [RETE]");
    assert.equal(first.machine.names.get("RETE").ordinatore, "1..2..n-1..n");
    assert.deepEqual(first.machine.names.get("RETE").places, ["A","B","G","C","D"]);
    const next = await run(source + `
[RETE](1..2..+..n-1..n) =>+ (H)
[RETE](1..2..+..3..4) =+> (I)
[RETE](1..2..+..3..4) =+> (G)
[RETE](1..2..-..3..4) =-> (G)
= [RETE]`);
    const expected = ["A","B","I","H","C","D"];
    assert.deepEqual(next.machine.names.get("RETE").places, expected);
    assert.equal(next.machine.names.get("RETE").ordinatore, "1..2..n-1..n");
    assert.deepEqual(next.events.filter(e => e[0] === "cell").map(e => e[1]), expected);
    assert.deepEqual(next.emitted("D"), ["1"]);
  }
});

test("due posizioni sequenziali indipendenti e ripristino dell'ordine iniziale", async () => {
  const source = linearNetwork("1..n") + `
[RETE](1..2..+..3..4) =+> (G)
[RETE](1..+..2..3..4) =>+ (H)`;
  const added = await run(source + "\n= [RETE]");
  assert.deepEqual(added.events.filter(e => e[0] === "cell").map(e => e[1]), ["A","H","B","G","C","D"]);
  const removed = await run(source + `
[RETE](1..2..-..3..4) =>- (G)
[RETE](1..-..2..3..4) =-> (H)
= [RETE]`);
  assert.equal(removed.machine.names.get("RETE").ordinatore, "1..n");
  assert.deepEqual(removed.machine.names.get("RETE").places, ["A","B","C","D"]);
});

test("un accodamento esterno resta raggiungibile dopo un altro innesto", async () => {
  const result = await run(linearNetwork("1..4") + `
[RETE](1..2..+..3..4) =+> (G)
[RETE] =+> (H)
[RETE](1..2..+..3..4) =>+ (I)
= [RETE]`);
  assert.deepEqual(result.events.filter(e => e[0] === "cell").map(e => e[1]), ["A","B","G","I","C","D","H"]);
});

test("in discesa la testa dell'innesto viene attraversata per prima", async () => {
  const result = await run(linearNetwork("n..1").replace("[D]({Kernel: OUTPUT = INPUT;", "[D]({Kernel: OUTPUT = 4;") + `
[RETE](4..3..+..2..1) =+> (G)
[RETE](4..3..+..2..1) =+> (H)
= [RETE]`);
  assert.deepEqual(result.events.filter(e => e[0] === "cell").map(e => e[1]), ["D","C","H","G","B","A"]);
});

const chain = (body, first = "OUTPUT = 10;") => `
[A]({Kernel: ${first} SLEEP;})
[B]({Kernel: ${body.includes("SLEEP;") ? body : body+" SLEEP;"}})
[T](1..n) = [A][B]`;

test("KERNELID separa i rami, CELLID e PARENTID sono locali e di sola lettura",async ()=>{
  const {machine,emitted} = await run(chain(
    "DREAM[KERNELID] = INPUT; OUTPUT = KERNELID; SLEEP; }{Kernel: DREAM[KERNELID] = CELLID; OUTPUT = KERNELID; SLEEP;"));
  const b = machine.names.get("B");
  assert.deepEqual(emitted("B").sort(),["1","2"]);
  assert.equal(machine.read(b,"DREAM[1]"),"10");
  assert.equal(machine.read(b,"DREAM[2]"),b.cellIndex);
  assert.equal(machine.read(b,"PARENTID"),b.cellIndex);
  assert.notEqual(machine.read(b,"CELLID"),machine.names.get("A").cellIndex);
  for (const id of ["CELLID","KERNELID","PARENTID"])
    assert.throws(()=>compileSource(chain(id+" = 7;")),/non ammessa/);
});

test("PARENTID risale alla radice anche nella terza generazione, mantenendo il dominio",async ()=>{
  const key = numericConstant("BYTE(7)");
  const root = createCell({name:"A",cellIndex:key,kernelKeys:[numericConstant("INT(1)")],
    opcode:["DREAM[KERNELID] = CELLID","DREAM[0] = PARENTID","CLONE"]});
  const cells = openThreads([root]);
  const execution = prepareExecution({cells},undefined);
  for (let n=0;n<3;n++) {
    const cell = cells[n];
    await execution.deliver(cell,cell.name,"8",[],cell.name,undefined,true);
    assert.deepEqual(execution.machine.read(cell,"DREAM[0]"),key);
    assert.deepEqual(execution.machine.read(cell,"DREAM[INT(1)]"),cell.cellIndex);
    assert.equal(execution.machine.read(cell,"DREAM[1]"),null);
  }
  assert.equal(new Set(cells.map(c=>c.cellIndex)).size,4);
});

test("le copie del Dream, gli stimoli e la cache conservano sottoalberi indipendenti",async ()=>{
  const {machine,emitted} = await run(chain(
    "DREAM[10] = INPUT[1][2]; OUTPUT = SIGNAL[1][1]; OUTPUT = DREAM[10][3]; "+
    "DREAM[10][3] = 900; OUTPUT = SIGNAL[1][2][3]; OUTPUT = INPUT; SLEEP;",
    "DREAM[1][1] = 10; DREAM[1][2][3] = BYTE(100); DREAM[2] = DREAM[1]; "+
    "DREAM[1][2] = 50; OUTPUT = DREAM[2]; DREAM[2][2][3] = 700; "+
    "DREAM[1] = 10; DREAM[1][BYTE(2)] = 20; DREAM[1][2] = 30; SLEEP;"));
  assert.deepEqual(emitted("B"),["10",...Array(2).fill({type:"cell-number",domain:"BYTE",value:"100"}),null]);
  const a = machine.names.get("A");
  assert.deepEqual(machine.read(a,"DREAM[1]"),{"BYTE(2)":"20","2":"30"});
  assert.equal(machine.read(a,"DREAM[2][2][3]"),"700");
  assert.equal(machine.read(a,"DREAM[1][2][3]"),null);
});

test("costanti, cellule inizializzate e trame hanno ruoli diversi", async () => {
  const {cells, emitted} = await run(`
centouno = 101
uno = 1
valore = (101)
[centouno](uno..n) = (valore)
[Lettore]({Kernel: DREAM[centouno] = INPUT; OUTPUT = DREAM[101]; SLEEP;})
[Rete](1..n) = [101], [Lettore]
= [Rete]`);
  assert.equal(cells.find(c => c.name === "centouno").tissueIndex, "101");
  assert.equal(cells.find(c => c.name === "Rete").tissueIndex, "0");
  assert.deepEqual(emitted("valore"), ["101"]);
  assert.deepEqual(emitted("Lettore"), ["101"]);
  const declared = compileSource("centouno = 101\n[Test]({Kernel: OUTPUT = centouno;})");
  assert.equal(declared.length, 1);
  assert.deepEqual(declared[0].opcode, ["OUTPUT = 101"]);
  const initial = await run("centouno = (101)\n= (centouno)");
  assert.deepEqual(initial.emitted("centouno"), ["101"]);
});

test("due alias e il numero modificano e stimolano un'unica trama", async () => {
  const source = `
centouno = 101
fattoriale = 101
inizio = (7)
fine = (8)
[centouno](1..n) = (inizio)
[fattoriale](1..n) = >+ (fine)`;
  const first = await run(source + "\n= [101]");
  assert.deepEqual(first.emitted("fine"), ["8"]);
  const result = await run(source + "\n[101] = >- (fine)\n= [fattoriale]");
  const tissues = result.cells.filter(c => c.tissueIndex === "101");
  assert.equal(tissues.length, 1);
  assert.deepEqual(tissues[0].places, ["inizio"]);
  assert.deepEqual(result.emitted("inizio"), ["7"]);
  assert.deepEqual(result.emitted("fine"), []);
  const edited = compileSource(source + "\n[centouno] = >- (fine)\n= [101]");
  assert.deepEqual(edited.entry, [["centouno"]]);
  assert.deepEqual(edited.find(c => c.tissueIndex === "101").opcode, ["(1..n)", "=(inizio)"]);
});

test("gli alias raggiungono anche una trama numerica e non alterano il testo", () => {
  const records = compileSource(`primo = 0
altro = 0
valore = (4)
[0](1..n) = (valore)
(valore) =>+ [altro]
[Esterno](1..n) = [primo]
[Testo] = ('[altro]')
= [altro]`);
  assert.deepEqual(records.entry, [["0"]]);
  assert.deepEqual(records.find(c => c.name === "Esterno").opcode, ["(1..n)", "=(0)"]);
  assert.deepEqual(records.find(c => c.name === "0").opcode, ["(1..n)", "=(valore)", "=(T0-2)"]);
  assert.equal(records.find(c => c.name === "Testo").opcode.length, 8);
});

test("indici di trama esatti, anche a zero e oltre il limite di precisione di Number", async () => {
  const compiled = compileSource(`
zero = 0
uno = 1
grande = 9007199254740993
[Auto] = ('Hi')
[zero] = ('Ok')
[uno] = ('Si')
[grande] = ('No')
('Aa')
= [0], [1], [9007199254740993]`);
  const trame = compiled.filter(c => c.tissueIndex != null);
  assert.deepEqual(trame.map(c => c.tissueIndex), ["2","0","1","9007199254740993","3"]);
  assert.deepEqual(compiled.entry, [["zero","uno","grande"]]);
  const reverse = compileSource("centouno = 101\n[101] = ('Ok')\n= [centouno]");
  assert.deepEqual(reverse.entry, [["101"]]);
  const auto = compileSource("[Auto] = ('Ok')\n[Prova]({Kernel: DREAM[Auto] = 9; OUTPUT = DREAM[0];})");
  assert.equal(auto[0].tissueIndex, "0");
  assert.equal(auto[1].opcode[0], "DREAM[0] = 9");
  assert.throws(() => compileSource("a = 0\nb = 0\n[a] = ('Ha')\n[b] = ('Ho')"), /indice di trama/);
  const {emitted} = await run("alto = 9007199254740993\n" + chain("DREAM[alto] = INPUT; OUTPUT = DREAM[9007199254740993]; SLEEP;"));
  assert.deepEqual(emitted("B"), ["10"]);
});

test("etichette miste e numeri risolvono lo stesso indice senza confondere le costanti", async () => {
  const { emitted, cells } = await run(`
[1Calcolo]({Kernel:
  ADD STREAM centouno;
  = centouno, (101);
  ADD STREAM 1totale;
  = 1totale, centouno;
  DREAM[1totale] = DREAM[centouno] + INPUT;
  OUTPUT = DREAM[101]; SLEEP;
})
[2Trama](1..n) = (Natural), [1Calcolo]
[1Calcolo] = [VIDEO-TEXT]`, {events:[5,5,5].map(value => ({type:"NATURAL",value}))});
  assert.deepEqual(emitted("1Calcolo"), ["5", "10", "15"]);
  const rows = cells.find(c => c.name === "1Calcolo").areas.Dream;
  assert.deepEqual(rows.map(r => [r.input, r.output]), [["101","15"]]);
});

test("gli indici dei connettori risolvono il valore corrente del registro", async () => {
  const { emitted, cells } = await run(chain(`
    ADD STREAM 1canale;
    = 1canale, (1);
    OUTPUT[1canale] = ADDRESS(INPUT[1canale]);
    DREAM[0] = INPUT[1canale];
    IF SIGNAL[1canale] == DREAM[0] : OUTPUT = DREAM[0];
    = 1canale, (2);
    OUTPUT[1canale] = 9; SLEEP;`));
  assert.deepEqual(emitted("B"), [cells[0].runtime.address, "10", "9"]);
  assert.equal(cells[1].runtime.output[1].last, "9");
  assert.throws(() => compileSource(chain("OUTPUT = DREAM['nome'];")), /non ammessa/);
  await assert.rejects(run(chain("OUTPUT = DREAM[1ignoto];")), /non inizializzato/);
});

test("chiavi sparse, domini e registri indirizzano FIFO distinte senza allocare gli intervalli", async () => {
  const {machine,cells} = await run(chain(`
    READ INPUT canale;
    OUTPUT[canale] = 11;
    OUTPUT[BYTE(1)] = 12;
    OUTPUT[INT(1)] = 13;
    OUTPUT[9007199254740993] = 14;
    OUTPUT[9007199254740992] = 15;
    OUTPUT[0] = 16;
    OUTPUT = 17;
    OUTPUT[SIGNAL] = 18;
    SLEEP;`, "OUTPUT = BYTE(1);"));
  const b = cells[1];
  assert.equal(b.runtime.output.length,6);
  const bytes = machine.port(b,"OUTPUT[BYTE(1)]").channel;
  assert.equal(machine.read(b,"AVAILABLE(OUTPUT[BYTE(1)])"),"3");
  assert.deepEqual([machine.dequeue(bytes),machine.dequeue(bytes),machine.dequeue(bytes)],["11","12","18"]);
  assert.equal(machine.read(b,"OUTPUT[BYTE(1)]"),"18");
  assert.equal(machine.read(b,"OUTPUT[INT(1)]"),"13");
  assert.equal(machine.read(b,"OUTPUT[9007199254740993]"),"14");
  assert.equal(machine.read(b,"OUTPUT[9007199254740992]"),"15");
  assert.equal(machine.read(b,"OUTPUT[0]"),"16");
  assert.equal(machine.read(b,"OUTPUT[1]"),"17");
  assert.equal(machine.read(cells[0],"OUTPUT(B)[BYTE(1)]"),"18");
});

test("SIGNAL segue soltanto la propria FIFO, anche con WAIT, NULL e strutture", async () => {
  const {machine,cells} = await run(chain("INPUT; SLEEP;"));
  const [a,b] = cells;
  const bytes = machine.port(b,"INPUT[BYTE(1)]").channel;
  const ints = machine.port(b,"INPUT[INT(1)]").channel;
  const ready = machine.wait(b,{left:"AVAILABLE(INPUT[BYTE(1)])",operator:"==",right:"1"},
    AbortSignal.timeout(2000),text=>machine.read(b,text));
  machine.enqueue(ints,"12");
  machine.enqueue(bytes,{dato:42});
  await ready;
  assert.equal(machine.read(a,"INPUT(B)[BYTE(1)][dato]"),42);
  assert.equal(machine.read(b,"SIGNAL[BYTE(1)][dato]"),42);
  assert.equal(machine.read(b,"INPUT[INT(1)]"),"12");
  machine.enqueue(bytes,null);
  assert.equal(machine.read(b,"AVAILABLE(INPUT[BYTE(1)])"),"1");
  assert.equal(machine.read(b,"INPUT[BYTE(1)]"),null);
  assert.equal(machine.read(b,"SIGNAL[BYTE(1)]"),null);
  assert.equal(machine.read(b,"SIGNAL[INT(1)]"),"12");
  assert.equal(machine.read(b,"SIGNAL"),"10");
  assert.equal(machine.read(b,"INPUT[INT(1)]"),null);
  assert.equal(machine.read(b,"SIGNAL[INT(1)]"),null);
  assert.throws(()=>compileSource(chain("SIGNAL[BYTE(1)] = 3;")));
});

test("la replica eredita le chiavi dei connettori e riceve nuove FIFO",async t=>{
  const bridge = new Bridge();
  t.after(()=>bridge.close());
  bridge.spawn("M2");
  const b = createCell(compileSource("[B]({Kernel: INPUT[BYTE(1)]; OUTPUT[INT(1)] = SIGNAL[BYTE(1)]; OUTPUT = OUTPUT[INT(1)];})")[0]);
  const {machine} = prepareExecution({cells:[b]});
  const index = machine.port(b,"INPUT[BYTE(1)]").index;
  machine.enqueue(b.runtime.input[index],"vecchio");
  b.entanglements.input.push({to:b},{to:b});
  b.runtime.machine = "M2";
  const signal = AbortSignal.timeout(5000);
  await bridge.install("M2",b,signal);
  const result = await bridge.deliver(b,index,"42",signal);
  assert.deepEqual(result.outputs,["42"]);
  assert.equal(result.input[index].key,"BYTE(1)");
  assert.equal(result.output.find(port=>port.key==="INT(1)").last,"42");
  assert.equal(machine.dequeue(b.runtime.input[index]),"vecchio");
});

test("due Kernel competono sulla FIFO e una lettura a vuoto azzera SIGNAL", async () => {
  const { emitted, cells } = await run(chain("OUTPUT = INPUT; SLEEP;}{Kernel: OUTPUT = INPUT; SLEEP;"));
  assert.deepEqual(emitted("B"), ["10",null]);
  assert.equal(cells[1].runtime.input[0].last, null);
  assert.equal(cells[1].runtime.output[0].last, null);
});

test("ADDRESS osserva il legame, SIGNAL è condiviso, INPUT[2] è indipendente", async () => {
  const { cells, emitted } = await run(chain("OUTPUT = ADDRESS(INPUT[1]); OUTPUT[2] = INPUT[2]; OUTPUT = INPUT; OUTPUT = SIGNAL;"));
  assert.deepEqual(emitted("B"), [cells[0].runtime.address, null, "10", "10"]);
  assert.equal(cells[1].runtime.input[0].last, "10");
  assert.equal(cells[1].runtime.input[1].last, null);
  assert.throws(() => compileSource(chain("SIGNAL = 2;")));
});

test("stimoli distinti, cache e indirizzo proprio", async () => {
  const { cells, emitted } = await run(chain("OUTPUT = INPUT;", "OUTPUT = ADDRESS; OUTPUT = 4; OUTPUT = 4;"));
  assert.deepEqual(emitted("B"), [cells[0].runtime.address, "4", "4"]);
});

test("un indirizzo può essere copiato e scollegato senza consumare l'ingresso", async () => {
  const { cells, emitted } = await run(chain("ADDRESS(OUTPUT[1]) = ADDRESS(INPUT[1]); OUTPUT[2] = ADDRESS(OUTPUT[1]); ADDRESS(OUTPUT[1]) = NULL; OUTPUT[2] = INPUT;"));
  assert.deepEqual(emitted("B"), [cells[0].runtime.address, "10"]);
  assert.equal(cells[1].entanglements.output[0].to, null);
});

test("BIRTH, versione, stato sconosciuto e CLONE esplicito", async () => {
  const { cells, emitted } = await run(chain("IF STATE == BIRTH : OUTPUT = VERSION; IF STATE == FUTURE : OUTPUT = 3; CLONE; IF NEXT STATE == CLONING : NOT CLONE;"), {machine:{version:"123456"}});
  assert.deepEqual(emitted("B"), ["123456"]);
  assert.equal(cells.length, 4);
  assert.equal(cells[1].runtime.state, "RUNNING");
  assert.throws(() => compileSource(chain("STATE = BIRTH;")));
  assert.deepEqual(cells[1].runtime.disabled,["CLONING"]);
});

test("il clone eredita un Dream indipendente, nasce con FIFO e SIGNAL vuoti", async () => {
  const { cells } = await run(chain("READ INPUT x; CLONE;"));
  const b = cells[1], copy = cells.at(-1);
  assert.equal(copy.runtime.state, "BIRTH");
  assert.equal(copy.runtime.previous, null);
  assert.equal(copy.runtime.origin, b.runtime.origin);
  assert.notEqual(copy.runtime.address, b.runtime.address);
  assert.equal(copy.runtime.input[0].last, null);
  assert.deepEqual(copy.runtime.input[0].fifo, []);
  assert.notEqual(copy.areas.Dream, b.areas.Dream);
  assert.deepEqual(copy.areas.Dream, b.areas.Dream);
  assert.equal(b.runtime.previous, "CLONING");
});

test("inserimenti, rimozioni e libreria (+)", async () => {
  const source = `[A]({Kernel: OUTPUT = 4; SLEEP;})
[B]({Kernel: OUTPUT = 6; SLEEP;})
[Somma] (1..n) = [A] >+ (+)
[Somma] =>+ (+)
[Somma] =+> (B)
[Somma] =-> (B)
[Somma] =>- (B)`;
  const result = await run(source);
  assert.deepEqual(result.machine.names.get("Somma").places, ["A","+"]);
  assert.deepEqual(result.emitted("+"), ["4"]);
});

test("una replica esegue il Kernel su una seconda Machine tramite bridge", { timeout: 5000 }, async () => {
  const bridge = new Bridge();
  bridge.spawn("M2", "123456");
  try {
    const source = `[B]({Kernel: IF INPUT == 'a' : CLONE 'M2'; DREAM[KERNELID][1] = CELLID; DREAM[KERNELID][2] = PARENTID; OUTPUT = VERSION; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[T](1..n) = (KEYBOARD)[B][C]`;
    const result = await run(source, {machine:{bridge}, events:[{type:"KEYBOARD", value:"abcdef"}]});
    const outputs = result.emitted("C");
    assert.equal(outputs.length, 6);
    assert.equal(outputs[0], "0.4.0-beta.3");
    assert.ok(outputs.includes("123456"));
    const remote = result.cells.find(c=>c.runtime.machine==="M2");
    assert.deepEqual(result.machine.read(remote,"DREAM[1]"),{"1":remote.cellIndex,"2":result.machine.names.get("B").cellIndex});
  } finally { await bridge.close(); }
});

test("un Kernel autonomo modifica il Dream senza DELAY e scarica le uscite collegate", async () => {
  const outputs = [];
  const result = await run(`[C]({Kernel: INPUT; ADD DREAM[1], 1; OUTPUT = DREAM[1]; IF DREAM[1] >= 5 : SLEEP;})
[C] = [VIDEO-TEXT]`, {signal:AbortSignal.timeout(3000),output:(_cell,_line,value)=>outputs.push(value.text)});
  assert.deepEqual(outputs,["1","2","3","4","5"]);
  const c = result.machine.names.get("C");
  assert.equal(c.runtime.output[0].fifo.length,0);
  assert.equal(c.runtime.output[0].bytes,0);
  assert.equal(c.runtime.state,"SLEEP");
});

test("una cellula collegata lavora anche senza uno stimolo a monte", async () => {
  const {machine,emitted} = await run(`
[Silenzio]({Kernel: INPUT; SLEEP;})
[Lavoro]({Kernel: ADD DREAM[1], 1; OUTPUT = DREAM[1]; IF DREAM[1] == 3 : SLEEP;})
[Lettore]({Kernel: OUTPUT = INPUT; SLEEP;})
[Rete](1..n) = (Silenzio),(Lavoro),(Lettore)
= [Rete]`, {signal:AbortSignal.timeout(3000)});
  assert.deepEqual(emitted("Lettore"),["1","2","3"]);
  const b = machine.names.get("Lavoro");
  assert.equal(b.runtime.deliveries,0);
  assert.equal(machine.read(b,"AVAILABLE(INPUT)"),"0");
});

test("due Kernel collegati avanzano indipendentemente e il riposo non consuma la coda", async () => {
  const {machine,emitted} = await run(chain(`
    ADD DREAM[1], 1; IF DREAM[1] == 4 : SLEEP;
  }{Kernel:
    DELAY 5; ADD DREAM[2], 1; OUTPUT = DREAM[2]; IF DREAM[2] == 2 : SLEEP;
  `), {signal:AbortSignal.timeout(3000)});
  const b = machine.names.get("B");
  assert.deepEqual(emitted("B"),["1","2"]);
  assert.equal(machine.read(b,"DREAM[1]"),"4");
  assert.equal(machine.read(b,"AVAILABLE(INPUT)"),"1");
  assert.equal(machine.read(b,"INPUT"),"10");
});

test("il primo risultato raggiunge la cellula successiva mentre un altro Kernel è in DELAY", async () => {
  let release;
  const gate = new Promise(resolve=>{ release=resolve; });
  const received = [];
  await run(`
[A]({Kernel: DELAY 500; OUTPUT = 2; SLEEP;}{Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: OUTPUT = INPUT; SLEEP;})
[Rete](1..n) = (A),(B)
= [Rete]`, {
    signal:AbortSignal.timeout(3000),
    instruction(step, line, stimulus, signal) {
      if (step.function === "DELAY") {
        signal.addEventListener("abort",release,{once:true});
        return gate;
      }
    },
    trace(event) {
      if (event.kind !== "fifo" || event.cell.name !== "B") return;
      received.push(event.stimulus);
      if (event.stimulus === "1") release();
    },
  });
  assert.deepEqual(received,["1","2"]);
});

test("riscrivere un valore immutato mantiene attivo il Kernel",async()=>{
  const stop=new AbortController(), done=new Error("fine");
  const values=[];
  await assert.rejects(run("[C]({Kernel: DREAM[1] = 4; OUTPUT = DREAM[1];})",{
    signal:AbortSignal.any([stop.signal,AbortSignal.timeout(3000)]),
    trace(e){ if (e.kind==="fifo" && values.push(e.stimulus)===5) stop.abort(done); }
  }),error=>error===done);
  assert.deepEqual(values,["4","4","4","4","4"]);
});

test("un'uscita aperta accumula dati e solo la soglia rallenta il produttore",async ()=>{
  const alarms = [], received = [];
  let runtime;
  const {machine} = await run("[C]({Kernel: ADD DREAM[1], 1; OUTPUT = DREAM[1]; IF DREAM[1] == 5 : SLEEP;})",{
    machine:{fifoLimitBytes:51},signal:AbortSignal.timeout(3000),
    onLoad:loaded=>{runtime=loaded.machine;},
    trace(event) {
      if (event.kind === "fifo-recovery") alarms.push(event.kind);
      if (event.kind !== "fifo-pressure") return;
      alarms.push(event.kind);
      setTimeout(()=>{
        const port = event.cell.runtime.output[0];
        received.push(port.fifo.length);
        while (port.fifo.length) received.push(runtime.dequeue(port));
      },10);
    }
  });
  assert.deepEqual(alarms,["fifo-pressure","fifo-recovery"]);
  assert.deepEqual(received,[3,"1","2","3"]);
  const out = machine.names.get("C").runtime.output[0];
  assert.deepEqual([machine.dequeue(out),machine.dequeue(out)],["4","5"]);
});

test("il collegamento tardivo invia la FIFO in ordine prima dei nuovi stimoli",async ()=>{
  const {emitted} = await run(chain(
    "OUTPUT[2] = 50; OUTPUT[2] = 60; OUTPUT[2] = 70; ADDRESS(OUTPUT[2]) = ADDRESS(INPUT[1]); OUTPUT[2] = 80;",
    "IF STATE == BIRTH : OUTPUT = 10; INPUT; IF SIGNAL != NULL : OUTPUT[2] = SIGNAL;"),{signal:AbortSignal.timeout(3000)});
  assert.deepEqual(emitted("A"),["10","50","60","70","80"]);
});

test("la politica può proporre apoptosi per pressione senza perdere le uscite",async ()=>{
  const {machine,emitted} = await run("[C]({Kernel: ADD DREAM[1], 1; OUTPUT = DREAM[1];})",{
    machine:{fifoLimitBytes:51,policy:({fifoPressure})=>fifoPressure && {transition:"APOPTOSIS"}},
    signal:AbortSignal.timeout(3000)
  });
  const cell = machine.names.get("C");
  assert.deepEqual(emitted("C"),["1","2","3"]);
  assert.equal(cell.runtime.state,"APOPTOSIS");
  assert.equal(cell.runtime.retired,false);
  const out = cell.runtime.output[0];
  assert.deepEqual([machine.dequeue(out),machine.dequeue(out),machine.dequeue(out)],["1","2","3"]);
  assert.equal(cell.runtime.retired,true);
});

test("un Kernel ciclico si risveglia dopo DELAY anche senza stimoli", {timeout: 2000}, async () => {
  const stop = new AbortController();
  const done = new Error("fine");
  let ticks = 0;
  await assert.rejects(run("[Clock]({Kernel: DELAY 1; OUTPUT = 1;})\n= [Clock]", {
    signal:stop.signal, trace(e) { if (e.kind === "fifo" && ++ticks === 3) stop.abort(done); },
  }), error => error === done);
  assert.equal(ticks, 3);
});

test("FITNESS e APOPTOSIS sono osservabili e il veto è locale", async () => {
  const { cells, emitted, machine } = await run(chain("FITNESS; IF STATE == FITNESS : OUTPUT = 8; IF PREVIOUS STATE == FITNESS : APOPTOSIS;"));
  assert.deepEqual(emitted("B"), ["8"]);
  assert.equal(cells[1].runtime.retired, false);
  assert.equal(machine.dequeue(cells[1].runtime.output[0]), "8");
  assert.equal(cells[1].runtime.retired, true);
  assert.equal(cells[1].thread.running, false);
  assert.equal(cells[1].runtime.state, "APOPTOSIS");
});

test("un collegamento creato dal Kernel consegna sul nuovo canale", async () => {
  const { emitted } = await run(chain("ADDRESS(OUTPUT[2]) = ADDRESS(INPUT[1]); OUTPUT[2] = 7;", "IF STATE == BIRTH : OUTPUT = 10; INPUT; IF SIGNAL != NULL : OUTPUT[2] = SIGNAL;"));
  assert.deepEqual(emitted("A"), ["10", "7"]);
});

test("la trama esterna raccoglie entrambe le uscite e attiva tutti gli ingressi della successiva", async () => {
  const result = await run(`[A]({Kernel: OUTPUT = 1; SLEEP;})
[B]({Kernel: OUTPUT = 2; SLEEP;})
[C]({Kernel: OUTPUT = 3; SLEEP;})
[D]({Kernel: OUTPUT = 4; SLEEP;})
[Prima](n) = [A][B]
[Dopo](n) = [C][D]
[T](1..n) = [Prima][Dopo]`);
  assert.deepEqual(result.emitted("C"), ["3","3"]);
  assert.deepEqual(result.emitted("D"), ["4","4"]);
});

test("system.cell fornisce (+) come sequenza di tre istruzioni indipendenti", async () => {
  const result = await run("[somma](n-1=n) = (1)(2)(+)");
  assert.equal(result.emitted("+").at(-1), "3");
  assert.deepEqual(result.machine.names.get("+").genotype,
    ["READ INPUT valore","ADD DREAM[0], @valore","OUTPUT = DREAM[0]","SLEEP"]);
  assert.ok(!compileSource("[A]({Kernel: OUTPUT = 1; SLEEP;})").some(c => c.name === "+"));
});

test("una definizione nota precede il file locale che può ridefinire system.cell", async t => {
  const source = "[R](1..n) = (1),(+)";
  const local = "[+]({Kernel: OUTPUT = 9; SLEEP;})";
  assert.deepEqual((await run(local + "\n" + source)).emitted("+"),["9"]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cell-library-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const options = {sourcePath:path.join(dir,"main.cell")};
  assert.deepEqual((await run(source,options)).emitted("+"),["1"]);
  fs.writeFileSync(path.join(dir,"+.cell"),local);
  assert.deepEqual((await run(source,options)).emitted("+"),["9"]);
  fs.writeFileSync(path.join(dir,"+.cell"),"[Altro]({Kernel: OUTPUT = 1;})");
  assert.throws(() => compileSource(source,options), /non definisce/);
  assert.deepEqual((await run(local + "\n" + source,options)).emitted("+"),["9"]);
  assert.deepEqual((await run(source)).emitted("+"),["1"]);
});

test("etichette senza libreria ricevono indici relativi stabili nel programma compilato", async () => {
  const result = await run("[R](1..n) = (Alpha),(Beta),(Alpha)");
  const {placeCells} = result.machine.names.get("R");
  assert.deepEqual(placeCells.map(c => c.cellIndex),["0","1","0"]);
  assert.equal(placeCells[0],placeCells[2]);
  assert.equal(placeCells[0].kernels[0].length,0);
});

test("ADD è un passo senza emissione implicita, su registri o Dream", async () => {
  const result = await run(chain("ADD STREAM x; ADD @x, 0.1, 0.2; ADD DREAM[totale], @x; ADD DREAM[totale], -0.3; ADD DREAM[1], INPUT, 9007199254740993; SLEEP;"));
  assert.deepEqual(result.emitted("B"),[]);
  assert.deepEqual(result.machine.names.get("B").areas.Dream.map(r=>r.output),["0","9007199254741003"]);
  const compiled = compileSource("[A]({Kernel: DREAM[0] = DREAM[0] + INPUT;})");
  assert.deepEqual(compiled[0].opcode,["ADD DREAM[0], DREAM[0], INPUT"]);
  await assert.rejects(run(chain("ADD DREAM[0], INPUT;", "OUTPUT = 'abc';")),/valori numerici/);
});

test("un sorgente modificato aggiorna il codice anche se i nomi restano identici", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell02-"));
  try {
    await runProgram(chain("OUTPUT = INPUT;"), dir);
    const result = await runProgram(chain("OUTPUT = INPUT;", "OUTPUT = 44;"), dir);
    assert.deepEqual(result.created, ["A"]);
    assert.equal(result.cells[1].runtime.output[0].last, "44");
  } finally { fs.rmSync(dir, {recursive:true, force:true}); }
});

test("OUTPUT predefinito usa solo la prima uscita", async () => {
  const result = await run(`[S]({Kernel: OUTPUT = 1; OUTPUT[2] = 2; SLEEP;})
[A]({Kernel: OUTPUT = INPUT; SLEEP;})
[B]({Kernel: OUTPUT = INPUT; SLEEP;})
[S] = [A]
[S] = [B]`);
  assert.deepEqual(result.emitted("A"), ["1"]);
  assert.deepEqual(result.emitted("B"), ["2"]);
});

test("due processi Cell Machine distinti scambiano stimoli via TCP locale", { timeout: 8000 }, async () => {
  const bridge = new Bridge();
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const connection = once(server, "connection");
  const child = spawn(process.execPath, [path.join(import.meta.dirname, "fixtures/peer.mjs"), String(server.address().port)], {windowsHide:true});
  const exit = once(child, "exit");
  try {
    const [socket] = await Promise.race([connection, exit.then(() => {throw Error("Peer terminato prima della connessione");})]);
    server.close();
    bridge.connectStream("process-2", socket);
    const outputs = [], frames = [];
    const session = bridge.session((cell,frame)=>frames.push(frame));
    try {
      await run(`
[A]({Kernel: OUTPUT = NULL; SLEEP;})
[B]({Kernel:
  IF MACHINE == 'local' : CLONE 'process-2';
  IF MACHINE == 'local' : SLEEP;
  ADD DREAM[1], 1;
  OUTPUT = DREAM[1];
  DELAY 10;
  IF DREAM[1] == 3 : SLEEP;
})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[Rete](1..n) = (A),(B),(C)
= [Rete] = [VIDEO-TEXT]`, {
        machine:{bridge:session}, signal:AbortSignal.timeout(5000),
        output:(_cell,_line,value)=>outputs.push(value.text),
      });
      assert.deepEqual(outputs,["1","2","3"]);
      assert.deepEqual(frames.filter(frame=>frame.kind==="fifo").map(frame=>frame.stimulus),outputs);
      assert.ok(frames.every(frame=>frame.machine==="process-2"));
    } finally { await session.close(); }
    assert.equal((await bridge.describe("process-2")).cells,0);
    const result = await run(`[B]({Kernel: IF INPUT == '+' : CLONE 'process-2'; IF MACHINE == 'process-2' : OUTPUT = SIGNAL; SLEEP;})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[T](1..n) = (KEYBOARD)[B][C]`, { machine:{bridge}, events:[{type:"KEYBOARD", value:"+àààààà"}] });
    assert.ok(result.emitted("C").includes("à"));
    const typed = await run(`[S]({Kernel: IF INPUT == '+' : OUTPUT = '+'; IF SIGNAL != '+' : OUTPUT = BYTE(255); SLEEP;})
[B]({Kernel: IF INPUT == '+' : CLONE 'process-2'; IF MACHINE == 'process-2' : OUTPUT = SIGNAL; SLEEP;})
[C]({Kernel: ADD DREAM[0], INPUT, 1; OUTPUT = DREAM[0]; SLEEP;})
[T](1..n) = (KEYBOARD)[S][B][C]`, { machine:{bridge}, events:[{type:"KEYBOARD", value:"+abcdef"}] });
    assert.ok(typed.emitted("C").some(x => x.domain === "BYTE" && x.value === "0"));
  } finally {
    await bridge.close();
    if (server.listening) server.close();
    if (child.exitCode == null) child.kill();
    await exit;
  }
});

test("FIFO preesistente, cache e Dream sono separati alla clonazione", async () => {
  const { cells, machine } = await run(chain("SCRIVI DREAM; CLONE;"));
  const parent = cells[1], copy = cells.at(-1);
  assert.equal(parent.runtime.input[0].fifo.length, 1);
  assert.equal(machine.dequeue(parent.runtime.input[0]), "10");
  assert.deepEqual(copy.runtime.input[0].fifo, []);
  assert.equal(parent.areas.Dream[0].output, "1");
  copy.areas.Dream[0].output = "12";
  assert.equal(parent.areas.Dream[0].output, "1");
  parent.runtime.weight = 3;
  copy.runtime.weight = 1;
  const sample = Array.from({length:40}, () => machine.select(parent));
  assert.equal(sample.filter(item => item === copy).length, 10);
  parent.runtime.weight = 0;
  assert.equal(machine.select(parent), copy);
});

test("l'indice sceglie la FIFO indipendentemente dal ramo che attiva il Kernel", async () => {
  const result = await run(`[Uno]({Kernel: OUTPUT = 3; SLEEP;})
[Due]({Kernel: OUTPUT = 7; SLEEP;})
[Leggi]({Kernel: OUTPUT = INPUT[2]; SLEEP;})
[T](1..n-1=n) = [Uno][Due][Leggi]`);
  const cell = result.machine.names.get("Leggi");
  assert.deepEqual(result.emitted("Leggi"), [null,"7"]);
  assert.deepEqual(cell.runtime.input[0].fifo, ["3"]);
  assert.equal(result.machine.read(cell, "SIGNAL[2]"), "7");
});

test("la somma usa il Dream su ingressi multipli", async () => {
  const result = await run(`[A]({Kernel: OUTPUT = 4; SLEEP;})
[B]({Kernel: OUTPUT = 6; SLEEP;})
[Somma](n-1=n) = [A][B](+)`);
  assert.equal(result.emitted("+").at(-1), "10");
});
