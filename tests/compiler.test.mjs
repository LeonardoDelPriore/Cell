import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CellError, compileSource, dreamFromBackup, filesFor } from "../src/cellc/compile.mjs";
import { begin, createCell, connect, openThreads, performanceMs, propagate } from "../src/cellc/cell.mjs";
import { activateProgram, formatLiving, runCell, runPhase, runProgram, runSession } from "../src/cellc/run.mjs";

const root = path.resolve(import.meta.dirname, "..");

test("il contatore scrive il conto nel dream e la tabella tiene tempo e frequenza", async () => {
  const source = fs.readFileSync(path.join(root, "examples/contatore.cell"), "utf8");
  const [cell] = compileSource(source);
  const files = filesFor(cell);
  assert.equal(cell.name, "cellContatore");
  assert.equal(files["cellContatore.CELL"], "");
  assert.match(files["cellContatore.CEX"], /SCRIVI DREAM\nWRITE\n/);
  assert.match(files["cellContatore.CBK"], /0 = 0/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "contatore-"));
  const written = [];
  const first = await runProgram(source, dir, async (item, _line, stimulus) => {
    if (item.areas.Kernel.some((instruction) => instruction.function === "WRITE")) written.push(stimulus);
  });
  const memory = first.cells[0].areas.Dream.find((row) => row.memoria);
  const table = first.cells[0].areas.Dream.find((row) => !row.memoria);
  assert.equal(first.exists, false);
  assert.equal(first.cells[0].cache, false);
  assert.deepEqual(first.chain, ["0"]);
  assert.deepEqual(written, ["0"]);
  assert.equal(memory.output, "1");
  assert.equal(table.input, "");
  assert.equal(table.output, "0");
  assert.equal(typeof table.tempo, "number");
  assert.equal(table.frequenza, 1);
  assert.equal(table.fissato, false);
  const second = await runProgram(source, dir, async () => {});
  assert.equal(second.exists, true);
  assert.deepEqual(second.chain, ["1"]);
  assert.equal(second.cells[0].areas.Dream.find((row) => row.memoria).output, "2");
  const third = activateProgram(source, dir);
  assert.deepEqual(third.chain, ["2"]);
  const backup = fs.readFileSync(path.join(dir, "cellContatore.CBK"), "utf8");
  assert.match(backup, /0 = 3/);
  assert.match(backup, /tempo .+ frequenza /);
});

test("lo stesso stimolo, ripetuto, fissa il legame e non riesegue il kernel", async () => {
  const source = "[c]( {Kernel: SCRIVI DREAM 7; WRITE;} )\n= [c]\n";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cache-"));
  let kernels = 0;
  const run = () => runProgram(source, dir, async (cell) => {
    if (!cell.cache) kernels += 1;
  });
  const first = await run();
  const second = await run();
  const third = await run();
  assert.deepEqual(first.chain, ["7"]);
  assert.equal(first.cells[0].cache, false);
  assert.equal(second.cells[0].cache, false);
  assert.equal(second.cells[0].areas.Dream.find((row) => row.input === "").fissato, true);
  assert.equal(third.cells[0].cache, true);
  assert.deepEqual(third.chain, ["7"]);
  assert.equal(kernels, 2);
});

test("il limite letterale del foglio conta fino a quel numero", () => {
  const [cell] = compileSource(`
New Dynamic Cell cellCifra
Begin Executable Code
    ADD STREAM CONTATORE
    FOR [CONTATORE], 2
    GUI_PRINT CONTATORE
    NEXT CONTATORE
End Executable Code
`);
  const files = filesFor(cell);
  assert.deepEqual(runCell(files["cellCifra.CELL"], files["cellCifra.CEX"], []), ["0", "1", "2"]);
});

test("la comunicazione finisce nel .CELL e il resto nel .CEX", () => {
  const [cell] = compileSource(`
New Dynamic Cell cellulaFiglia
Begin Executable Code
    Communication With cellulaMadre, cellulaNonna For Input
        Line Input #1, a
        Close #1
    End Communication
End Executable Code
`);
  const files = filesFor(cell);
  assert.equal(files["cellulaFiglia.CELL"], "input cellulaMadre\ninput cellulaNonna\n");
  assert.equal(files["cellulaFiglia.CEX"], "Line Input #1, a\nClose #1\n");
  assert.throws(
    () => runCell(files["cellulaFiglia.CELL"], files["cellulaFiglia.CEX"], ["1"]),
    (error) => error instanceof CellError && error.message === "cellula non trovata: cellulaMadre",
  );
});

test("('Hello') è la stringa e ogni simbolo è una cellula", async () => {
  const source = fs.readFileSync(path.join(root, "examples", "hello-cell.cell"), "utf8");
  const cells = compileSource(source);
  const cell = cells[0];
  const files = filesFor(cell);
  assert.equal(cell.name, "cellulaHello");
  assert.match(files["cellulaHello.CELL"], /input cellulaCarattereH/);
  assert.match(files["cellulaHello.CEX"], /\(1\.\.n\)/);
  assert.match(files["cellulaHello.CBK"], /CEX/);
  assert.deepEqual(
    runCell(files["cellulaHello.CELL"], files["cellulaHello.CEX"], [], cells.map((item) => item.name)),
    ["Hello"],
  );
  for (const symbol of ["H", "e", "l", "o"]) {
    const leaf = cells.find((item) => item.name === `cellulaCarattere${symbol}`);
    assert.ok(leaf);
    assert.equal(filesFor(leaf)[`${leaf.name}.CEX`], `('${symbol}')\n`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hello-"));
  const run = activateProgram(source, dir);
  const video = run.cells.find((item) => item.name === "Video");
  const last = run.cells.find((item) => item.name === "cellulaCarattereo");
  assert.deepEqual(run.chain, ["H", "e", "l", "l", "o"]);
  assert.equal(video.areas.Kernel[0].function, "WRITE");
  assert.equal(video.areas.Cuore.input[0].from, last);
  assert.equal(video.areas.Cuore.input[0].to, video);
  const written = [];
  await runProgram(source, fs.mkdtempSync(path.join(os.tmpdir(), "hello-run-")), async (cell, _line, stimulus) => {
    if (cell.areas.Kernel.some((instruction) => instruction.function === "WRITE")) written.push(stimulus);
  });
  assert.deepEqual(written, ["Hello"]);
  assert.equal(cells.filter((item) => item.name === "cellulaCaratterel").length, 1);
  assert.throws(
    () => compileSource("[STRINGAHELLO] = ('h') = ('e') ="),
    /non hanno un ordinamento/,
  );
});

test("il fattoriale parte con un dream scritto e poi sceglie", () => {
  const source = fs.readFileSync(path.join(root, "examples", "fattoriale.cell"), "utf8");
  const cells = compileSource(source);
  const cell = cells[0];
  const constant = cells.find((item) => item.name === "cellulaNumero1");
  assert.ok(constant);
  assert.equal(filesFor(constant)["cellulaNumero1.CEX"], "RILASCIO 1\n");
  const files = filesFor(cell);
  const initial = dreamFromBackup(files["cellFattoriale.CBK"]);
  assert.deepEqual(
    initial.map((item) => [item.input, item.output, item.peso]),
    [
      ["3", "6", "tabella"],
      ["4", null, "opcode"],
    ],
  );
  const session = runSession(cell, ["3", "4", "4", "4", "5"]);
  assert.deepEqual(
    session.traces.map((trace) => [trace.scelta, trace.output]),
    [
      ["dream", "6"],
      ["peso", "24"],
      ["genotipo", "24"],
      ["dream", "24"],
      ["genotipo", "120"],
    ],
  );
  assert.ok(session.traces[3].passi < session.traces[1].passi);
  assert.equal(session.history[2][1].fissato, true);
  assert.equal(typeof session.history[1][1].tempo, "number");
  assert.equal(session.history[4].length, 3);
  assert.equal(session.history[4][2].peso, "opcode");
});

test("la fitness è facoltativa e gestisce spegnimento, duplicazione e mutazione", () => {
  const source = fs.readFileSync(path.join(root, "examples", "fattoriale.cell"), "utf8");
  const [cell] = compileSource(source);
  const spento = runPhase(cell, "Clean");
  const copia = runPhase(cell, "Clone");
  const mutata = runPhase(cell, "Mutation");
  assert.equal(spento.spento, true);
  assert.equal(copia.copia.name, "cellFattorialeCopia");
  assert.deepEqual(copia.copia.opcode, cell.opcode);
  assert.deepEqual(copia.copia.dream, cell.dream);
  assert.equal(mutata.mutazione, "nessuna");
  assert.deepEqual(mutata.opcode, cell.opcode);
  const hello = compileSource(fs.readFileSync(path.join(root, "examples", "hello-cell.cell"), "utf8"))[0];
  assert.equal(hello.fitness, null);
  assert.throws(() => runPhase(hello, "Clean"), /fitness assente/);
});

test("stimoli veloci su numeri grandi duplicano tutto, e la diminuzione spegne solo se il tessuto ha un'altra cellula", () => {
  const source = fs.readFileSync(path.join(root, "examples", "fattoriale.cell"), "utf8");
  const cell = compileSource(source)[0];
  const session = runSession(cell, ["10", "10", "2"]);
  assert.equal(session.traces[1].decisione, "Clone");
  assert.equal(session.traces[1].copia, "cellFattorialeCopia");
  assert.equal(session.traces[2].decisione, "Clean");
  assert.deepEqual(session.tissue.map((item) => item.name), ["cellFattorialeCopia"]);
  const copia = session.traces[1];
  const saved = session.history[1];
  assert.equal(session.tissue[0].dream.length, saved.length);
  assert.deepEqual(session.tissue[0].opcode, cell.opcode);
  assert.equal(copia.scelta, "genotipo");
  const alone = runSession(cell, ["2", "1"]);
  assert.equal(alone.traces[1].decisione, "resta");
  assert.deepEqual(alone.tissue.map((item) => item.name), ["cellFattoriale"]);
});

test("brilla crea le note e poi la catena ordinata", () => {
  const source = fs.readFileSync(path.join(root, "examples", "brilla.cell"), "utf8");
  const cells = compileSource(source);
  assert.deepEqual(
    cells.map((cell) => cell.name),
    ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Pausa", "MELODIA", "BassoDo", "BassoFa", "BassoDo2", "BassoSol", "BassoDo3", "ACCOMPAGNAMENTO"],
  );
  assert.equal(filesFor(cells[0])["Do.CEX"], "SOUND 261.63\nDELAY 450\n");
  assert.equal(filesFor(cells.find((cell) => cell.name === "La"))["La.CEX"], "SOUND 440\nDELAY 450\n");
  assert.equal(filesFor(cells.find((cell) => cell.name === "Si"))["Si.CEX"], "SOUND 493.88\nDELAY 450\n");
  assert.equal(filesFor(cells.find((cell) => cell.name === "Pausa"))["Pausa.CEX"], "CLOSE\nDELAY 450\n");
  const melody = cells.find((cell) => cell.name === "MELODIA");
  assert.equal(melody.opcode[0], "(1..n)");
  assert.equal(melody.opcode.length, 24);
  assert.equal(melody.opcode.filter((line) => line === "=(Do)").length, 3);
  assert.equal(melody.opcode.includes("=(Si)"), false);
  assert.match(filesFor(melody)["MELODIA.CELL"], /input Do/);
  assert.equal(filesFor(melody)["MELODIA.CELL"].includes("input Si"), false);
  assert.throws(
    () => compileSource("[MELODIA](1..n) = (Do) ="),
    /cellula non creata/,
  );
});

test("brilla la prima volta crea le cellule e poi lo stimolo nullo attiva la catena", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brilla-"));
  const source = fs.readFileSync(path.join(root, "examples", "brilla.cell"), "utf8");
  const first = activateProgram(source, dir);
  assert.equal(first.exists, false);
  assert.deepEqual(first.created, ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Pausa", "MELODIA", "BassoDo", "BassoFa", "BassoDo2", "BassoSol", "BassoDo3", "ACCOMPAGNAMENTO"]);
  assert.equal(first.chain.length, 25);
  assert.equal(first.chain[0], "261.63");
  assert.equal(first.chain.includes("0"), false);
  assert.equal(first.chain.filter((hz) => hz === "493.88").length, 0);
  assert.equal(first.cells.every((cell) => cell.thread.kind === "thread" && cell.thread.running), true);
  const note = first.cells.find((cell) => cell.name === "Do");
  const melody = first.cells.find((cell) => cell.name === "MELODIA");
  const silent = first.cells.find((cell) => cell.name === "Si");
  assert.deepEqual(Object.keys(note.areas), ["Dream", "Fitness", "Kernel", "Cuore"]);
  assert.deepEqual(note.areas.Kernel, [
    { function: "SOUND", hz: "261.63" },
    { function: "DELAY", time: "450" },
  ]);
  assert.deepEqual(note.areas.Dream, []);
  assert.equal(note.areas.Fitness, null);
  assert.equal(note.areas.Cuore.defined, false);
  assert.equal(note.areas.Cuore.output.length, 3);
  assert.equal(note.areas.Cuore.output[0].synapse, "1..n");
  assert.equal(note.areas.Cuore.output[0].from, note);
  assert.equal(note.areas.Cuore.output[0].to, note);
  assert.equal(note.areas.Cuore.input[0].open, "input");
  assert.equal(note.areas.Cuore.input[0].from, null);
  assert.equal(note.areas.Cuore.input[0].to, note);
  assert.equal(note.areas.Cuore.input[1], note.areas.Cuore.output[0]);
  assert.equal(note.areas.Cuore.output[1].to.name, "Sol");
  assert.equal(note.thread.starts[0].input, note.areas.Cuore.input[0]);
  assert.equal(note.thread.starts[1].input.order, 1);
  assert.equal(melody.areas.Cuore.input.length, 0);
  assert.equal(melody.areas.Cuore.output.length, 0);
  assert.equal(note.areas.Cuore.input[0].waiting, false);
  const rest = first.cells.find((cell) => cell.name === "Pausa");
  assert.equal(rest.areas.Cuore.output.some((bond) => bond.open === "output" && bond.to === null), true);
  assert.equal(silent.areas.Cuore.input.length, 0);
  assert.equal(silent.areas.Cuore.output.length, 0);
  assert.equal(melody.input.includes("Si"), false);
  assert.equal(note.thread.starts.length, 3);
  assert.equal(silent.thread.starts.length, 0);
  assert.equal(note.pause, undefined);
  const other = propagate(melody, "altro");
  assert.deepEqual(other, first.chain.slice(0, other.length));
  assert.deepEqual(first.chain.slice(other.length), ["130.81", "174.61", "130.81", "196", "130.81"]);
  assert.equal(melody.stimulus, "altro");
  assert.equal(note.stimulus, "altro");
  assert.equal(silent.stimulus, undefined);
  fs.writeFileSync(path.join(dir, "Do.CEX"), "SOUND 1\n");
  const second = activateProgram(source, dir);
  assert.equal(second.exists, true);
  assert.deepEqual(second.created, []);
  const living = second.cells.find((cell) => cell.name === "Do");
  assert.deepEqual(living.areas.Kernel, [{ function: "SOUND", hz: "1" }]);
  assert.equal(living.areas.Cuore.output[0].to, living);
  assert.equal(second.cells.find((cell) => cell.name === "MELODIA").areas.Cuore.output.length, 0);
  assert.equal(living.areas.Cuore.input[0].open, "input");
  assert.equal(living.areas.Cuore.input[0].from, null);
  assert.equal(second.chain[0], "1");
  assert.equal(second.chain[1], "1");
  assert.match(formatLiving(second), /^NULL\n1\n1\n/);
});

function programma(ordinatore) {
  const names = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"];
  const defs = names.map((name, index) => `[${name}]( {Kernel: SOUND ${index + 1};} )`).join("\n");
  const chain = names.map((name) => `(${name})`).join("");
  return `${defs}\n[catena](${ordinatore}) = ${chain} =\n`;
}

test("4..7 crea i legami interni e gli esterni di input e output", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "span-"));
  const result = activateProgram(programma("4..7"), dir);
  assert.deepEqual(result.chain, ["4", "5", "6", "7"]);
  const cells = Object.fromEntries(result.cells.map((cell) => [cell.name, cell]));
  const openIn = cells.c4.areas.Cuore.input.find((bond) => bond.open === "input");
  const openOut = cells.c7.areas.Cuore.output.find((bond) => bond.open === "output");
  assert.equal(openIn.from, null);
  assert.equal(openIn.to, cells.c4);
  assert.equal(openOut.from, cells.c7);
  assert.equal(openOut.to, null);
  assert.equal(openOut.waiting, false);
  assert.equal(cells.c4.areas.Cuore.output[0].to, cells.c5);
  assert.equal(cells.c5.areas.Cuore.output[0].to, cells.c6);
  assert.equal(cells.c6.areas.Cuore.output[0].to, cells.c7);
  assert.equal(cells.c1.areas.Cuore.input.length, 0);
  assert.equal(cells.c8.areas.Cuore.output.length, 0);
});

test("6..n-1 e n-4 scelgono i posti contati dalla fine", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "posto-"));
  const span = activateProgram(programma("6..n-1"), dir);
  assert.deepEqual(span.chain, ["6", "7"]);
  const byName = Object.fromEntries(span.cells.map((cell) => [cell.name, cell]));
  assert.equal(byName.c6.areas.Cuore.input.some((bond) => bond.open === "input" && bond.from === null), true);
  assert.equal(byName.c7.areas.Cuore.output.some((bond) => bond.open === "output" && bond.to === null), true);
  assert.equal(byName.c6.areas.Cuore.output[0].to, byName.c7);
  const one = activateProgram(programma("n-4"), fs.mkdtempSync(path.join(os.tmpdir(), "uno-")));
  assert.deepEqual(one.chain, ["4"]);
  const cell = one.cells.find((item) => item.name === "c4");
  const inward = cell.areas.Cuore.input.find((bond) => bond.open === "input");
  const outward = cell.areas.Cuore.output.find((bond) => bond.open === "output");
  assert.equal(inward.from, null);
  assert.equal(inward.continues, outward);
  assert.equal(outward.to, null);
  assert.equal(outward.stimulus, null);
  assert.throws(() => activateProgram(programma("7..4"), fs.mkdtempSync(path.join(os.tmpdir(), "giro-"))), /ordinatore invertito/);
  assert.throws(() => activateProgram(programma("n-9"), fs.mkdtempSync(path.join(os.tmpdir(), "fuori-"))), /posto fuori catena/);
});

test("un legame di output scollegato da un lato lascia uscire lo stimolo", () => {
  const cell = createCell({ name: "a", opcode: ["SOUND 1"], meta: [] });
  const tissue = createCell({ name: "seq", opcode: [], meta: [] });
  tissue.ordinatore = "1..n";
  tissue.places = ["a"];
  connect([cell, tissue]);
  const outward = { synapse: "1..n", from: cell, to: null, open: "output", tissue: "seq", waiting: true, continues: null };
  cell.areas.Cuore.output.push(outward);
  cell.areas.Cuore.input[0].continues = outward;
  assert.deepEqual(propagate(tissue, null), ["1"]);
  assert.equal(outward.stimulus, null);
  assert.equal(outward.waiting, false);
  assert.equal(cell.thread.starts.length, 1);
});

test("lo stimolo propaga in parallelo quando l'ordinatore è n", () => {
  const left = createCell({ name: "a", opcode: ["SOUND 1"], meta: [] });
  const right = createCell({ name: "b", opcode: ["SOUND 2"], meta: [] });
  const tissue = createCell({ name: "insieme", opcode: [], meta: [] });
  tissue.ordinatore = "n";
  tissue.places = ["a", "b"];
  connect([left, right, tissue]);
  assert.deepEqual(propagate(tissue, null), ["1", "2"]);
  assert.deepEqual(propagate(tissue, "altro"), ["1", "2"]);
  assert.equal(left.stimulus, "altro");
  assert.equal(right.stimulus, "altro");
  assert.equal(tissue.stimulus, "altro");
});

test("con solo n le cellule ricevono lo stimolo insieme", () => {
  const source = `[a]( {Kernel: SOUND 1; DELAY 450;} )
[b]( {Kernel: SOUND 2; DELAY 450;} )
[insieme](n) = (a)(b) =
`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "insieme-"));
  const result = activateProgram(source, dir);
  const left = result.cells.find((cell) => cell.name === "a");
  const right = result.cells.find((cell) => cell.name === "b");
  assert.equal(result.together, true);
  assert.deepEqual(result.chain, ["1", "2"]);
  assert.equal(performanceMs(result.order, true), 450);
  assert.equal(performanceMs(result.order, false), 900);
  assert.equal(left.thread.starts.length, 1);
  assert.equal(right.thread.starts.length, 1);
  assert.equal(left.areas.Cuore.output.some((bond) => bond.synapse === "n" && bond.to === right), true);
});

test("le cellule sono thread aperti insieme e una pausa nel codice non ferma le altre", () => {
  const slow = createCell({ name: "Lenta", opcode: ["DELAY 60000", "SOUND 1"], meta: [] });
  const fast = createCell({ name: "Veloce", opcode: ["SOUND 2"], meta: [] });
  openThreads([slow, fast]);
  begin(slow, null);
  begin(fast, null);
  assert.equal(slow.thread.running, true);
  assert.equal(fast.thread.running, true);
  assert.equal(slow.thread.starts.length, 1);
  assert.equal(fast.thread.starts.length, 1);
  assert.deepEqual(fast.released, ["2"]);
  assert.equal(slow.pause, undefined);
  clearTimeout(slow.thread.starts[0].timer);
});

const dueLinee = `[a]( {Kernel: SOUND 1; DELAY 40;} )
[b]( {Kernel: SOUND 2; DELAY 40;} )
[Prima](1..n) = (a) =
[Dopo](1..n) = (b) =
`;

async function segna(source) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "invio-"));
  const marks = [];
  await runProgram(source, dir, async (cell) => {
    marks.push(`in ${cell.name}`);
    const delay = cell.areas.Kernel.find((instruction) => instruction.function === "DELAY");
    if (delay) await new Promise((resolve) => setTimeout(resolve, Number(delay.time)));
    marks.push(`out ${cell.name}`);
  });
  return marks;
}

test("lo stimolo nullo non scritto è la virgola delle etichette", async () => {
  const marks = await segna(dueLinee);
  assert.ok(marks.indexOf("in b") < marks.indexOf("out a"));
  assert.ok(marks.indexOf("in a") < marks.indexOf("out b"));
});

test("= [Prima],[Dopo] lascia aperti i legami", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "virgola-"));
  const result = activateProgram(`${dueLinee}= [Prima],[Dopo]\n`, dir);
  const second = result.cells.find((cell) => cell.name === "b");
  assert.equal(second.areas.Cuore.input[0].from, null);
  assert.equal(second.areas.Cuore.input[0].open, "input");
});

test("= [Prima] = [Dopo] lega gli input aperti di Dopo agli output aperti di Prima", async () => {
  const source = `${dueLinee}= [Prima] = [Dopo]\n`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sequenza-"));
  const result = activateProgram(source, dir);
  const first = result.cells.find((cell) => cell.name === "a");
  const second = result.cells.find((cell) => cell.name === "b");
  const link = second.areas.Cuore.input.find((bond) => bond.from === first && bond.to === second);
  assert.ok(link);
  assert.equal(link.open, undefined);
  assert.equal(first.areas.Cuore.output.includes(link), true);
  assert.equal(second.areas.Cuore.input.some((bond) => bond.open === "input" && bond.from == null), false);
  assert.equal(first.areas.Cuore.input.some((bond) => bond.open === "input" && bond.from == null), true);
  assert.deepEqual(result.chain, ["1", "2"]);
  assert.deepEqual(await segna(source), ["in a", "out a", "in b", "out b"]);
  assert.throws(
    () => compileSource(`${dueLinee}= [Manca]\n`),
    /etichetta non dichiarata/,
  );
});

test("compile scrive i tre file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-"));
  const source = path.join(root, "examples/contatore.cell");
  const [cell] = compileSource(fs.readFileSync(source, "utf8"));
  for (const [name, text] of Object.entries(filesFor(cell))) {
    fs.writeFileSync(path.join(dir, name), text);
  }
  assert.equal(fs.existsSync(path.join(dir, "cellContatore.CEX")), true);
  assert.equal(fs.existsSync(path.join(dir, "cellContatore.CBK")), true);
  assert.equal(fs.existsSync(path.join(dir, "cellContatore.CELL")), true);
});
