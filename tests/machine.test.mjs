import test from "node:test";
import { Bridge } from "../src/cellc/bridge.mjs";
import { createServer } from "node:net";
import { once } from "node:events";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runProgram } from "../src/cellc/run.mjs";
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
[A]({Kernel: OUTPUT = 1;})
[B]({Kernel: DELAY 2; OUTPUT = 2;})
[C]({Kernel: DELAY 3; OUTPUT = 3;})
[D]({Kernel: DELAY 4; OUTPUT = INPUT;})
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

test("sotto-ordinatore: un ramo silenzioso lascia passare il risultato dell'altro", async () => {
  const {emitted} = await run(`
[Origine]({Kernel: OUTPUT = 7;})
[Passo]({Kernel: OUTPUT = INPUT;})
[Prima]({Kernel: OUTPUT = INPUT;})
[Filtro]({Kernel: OUTPUT = NULL;})
[Seconda]({Kernel: OUTPUT = INPUT;})
[Fine]({Kernel: OUTPUT = INPUT;})
[R](1..3..(4,5)..n) = (Origine),(Passo),(Prima),(Filtro),(Seconda),(Fine)
= [R]`);
  assert.deepEqual(emitted("Passo"), ["7"]);
  assert.deepEqual(emitted("Fine"), ["7"]);
});

const chain = (body, first = "OUTPUT = 10;") => `
[A]({Kernel: ${first}})
[B]({Kernel: ${body}})
[T](1..n) = [A][B]`;

test("costanti, cellule inizializzate e trame hanno ruoli diversi", async () => {
  const {cells, emitted} = await run(`
centouno = 101
uno = 1
valore = (101)
[centouno](uno..n) = (valore)
[Lettore]({Kernel: DREAM[centouno] = INPUT; OUTPUT = DREAM[101];})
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
  const {emitted} = await run("alto = 9007199254740993\n" + chain("DREAM[alto] = INPUT; OUTPUT = DREAM[9007199254740993];"));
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
  OUTPUT = DREAM[101];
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
    OUTPUT[1canale] = 9;`));
  assert.deepEqual(emitted("B"), [cells[0].runtime.address, "10", "9"]);
  assert.equal(cells[1].runtime.output[1].last, "9");
  assert.throws(() => compileSource(chain("OUTPUT = DREAM['nome'];")), /non ammessa/);
  await assert.rejects(run(chain("OUTPUT = DREAM[1ignoto];")), /non inizializzato/);
});

test("due Kernel competono sulla FIFO e una lettura a vuoto azzera SIGNAL", async () => {
  const { emitted, cells } = await run(chain("OUTPUT = INPUT;}{Kernel: OUTPUT = INPUT;"));
  assert.deepEqual(emitted("B"), ["10"]);
  assert.equal(cells[1].runtime.input[0].last, null);
  assert.equal(cells[1].runtime.output[0].last, "10");
});

test("ADDRESS osserva il legame, SIGNAL è condiviso, INPUT[2] è indipendente", async () => {
  const { cells, emitted } = await run(chain("OUTPUT = ADDRESS(INPUT[1]); OUTPUT[2] = INPUT[2]; OUTPUT = INPUT; OUTPUT = SIGNAL;"));
  assert.deepEqual(emitted("B"), [cells[0].runtime.address, "10", "10"]);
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

test("BIRTH, versione, stato sconosciuto e veto condizionato", async () => {
  const { cells, emitted } = await run(chain("IF STATE == BIRTH : OUTPUT = VERSION; IF STATE == FUTURE : OUTPUT = 3; CLONE; IF NEXT STATE == CLONING : NOT CLONE;"), {machine:{version:"123456"}});
  assert.deepEqual(emitted("B"), ["123456"]);
  assert.equal(cells.length, 3);
  assert.equal(cells[1].runtime.state, "RUNNING");
  assert.throws(() => compileSource(chain("STATE = BIRTH;")));
  assert.throws(() => compileSource(chain("NOT CLONE;")));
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
  const source = `[A]({Kernel: OUTPUT = 4;})
[B]({Kernel: OUTPUT = 6;})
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
    const source = `[B]({Kernel: IF INPUT == 'a' : CLONE 'M2'; OUTPUT = VERSION;})
[C]({Kernel: OUTPUT = INPUT;})
[T](1..n) = (KEYBOARD)[B][C]`;
    const result = await run(source, {machine:{bridge}, events:[{type:"KEYBOARD", value:"abcdef"}]});
    const outputs = result.emitted("C");
    assert.equal(outputs.length, 6);
    assert.equal(outputs[0], "0.2");
    assert.ok(outputs.includes("123456"));
  } finally { await bridge.close(); }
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
  const { cells, emitted } = await run(chain("FITNESS; IF STATE == FITNESS : OUTPUT = 8; IF PREVIOUS STATE == FITNESS : APOPTOSIS;"));
  assert.deepEqual(emitted("B"), ["8"]);
  assert.equal(cells[1].runtime.retired, true);
  assert.equal(cells[1].thread.running, false);
  assert.equal(cells[1].runtime.state, "APOPTOSIS");
});

test("un collegamento creato dal Kernel consegna sul nuovo canale", async () => {
  const { emitted } = await run(chain("ADDRESS(OUTPUT[2]) = ADDRESS(INPUT[1]); OUTPUT[2] = 7;", "IF STATE == BIRTH : OUTPUT = 10; OUTPUT[2] = INPUT;"));
  assert.deepEqual(emitted("A"), ["10", "7"]);
});

test("la trama esterna raccoglie entrambe le uscite e attiva tutti gli ingressi della successiva", async () => {
  const result = await run(`[A]({Kernel: OUTPUT = 1;})
[B]({Kernel: OUTPUT = 2;})
[C]({Kernel: OUTPUT = 3;})
[D]({Kernel: OUTPUT = 4;})
[Prima](n) = [A][B]
[Dopo](n) = [C][D]
[T](1..n) = [Prima][Dopo]`);
  assert.deepEqual(result.emitted("C"), ["3","3"]);
  assert.deepEqual(result.emitted("D"), ["4","4"]);
});

test("l'esempio a costanti numeriche risolve il modulo +.cell", async () => {
  const result = await run("[somma](n-1=n) = (1)(2)(+)");
  assert.equal(result.emitted("+").at(-1), "3");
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
  const result = await run(`[S]({Kernel: OUTPUT = 1; OUTPUT[2] = 2;})
[A]({Kernel: OUTPUT = INPUT;})
[B]({Kernel: OUTPUT = INPUT;})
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
    const result = await run(`[B]({Kernel: IF INPUT == '+' : CLONE 'process-2'; IF MACHINE == 'process-2' : OUTPUT = SIGNAL;})
[C]({Kernel: OUTPUT = INPUT;})
[T](1..n) = (KEYBOARD)[B][C]`, { machine:{bridge}, events:[{type:"KEYBOARD", value:"+àààààà"}] });
    assert.ok(result.emitted("C").includes("à"));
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
  assert.deepEqual(parent.runtime.input[0].fifo, ["10"]);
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
  const result = await run(`[Uno]({Kernel: OUTPUT = 3;})
[Due]({Kernel: OUTPUT = 7;})
[Leggi]({Kernel: OUTPUT = INPUT[2];})
[T](1..n-1=n) = [Uno][Due][Leggi]`);
  const cell = result.machine.names.get("Leggi");
  assert.deepEqual(result.emitted("Leggi"), ["7"]);
  assert.deepEqual(cell.runtime.input[0].fifo, ["3"]);
  assert.equal(result.machine.read(cell, "SIGNAL[2]"), "7");
});

test("la somma usa il Dream su ingressi multipli", async () => {
  const result = await run(`[A]({Kernel: OUTPUT = 4;})
[B]({Kernel: OUTPUT = 6;})
[Somma](n-1=n) = [A][B](+)`);
  assert.equal(result.emitted("+").at(-1), "10");
});
