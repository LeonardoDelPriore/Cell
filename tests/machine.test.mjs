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

const chain = (body, first = "OUTPUT = 10;") => `
[A]({Kernel: ${first}})
[B]({Kernel: ${body}})
[T](1..n) = [A][B]`;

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
