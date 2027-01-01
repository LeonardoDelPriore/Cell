import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseAction } from "../src/cellc/expressions.mjs";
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
  assert.match(files["cellContatore.CEX"], /SCRIVI DREAM\nOUTPUT = SIGNAL\n/);
  assert.match(files["cellContatore.CBK"], /0 = 0/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "contatore-"));
  const written = [];
  const first = await runProgram(source, dir, async (item, _line, stimulus) => {
    if (item.device === "VIDEO") written.push(stimulus.text);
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
  const source = "[c]( {Kernel: SCRIVI DREAM 7; WRITE; SLEEP;} )\n= [c]\n";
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
  assert.equal(cell.name, "HELLO");
  assert.match(files["HELLO.CELL"], /input cellulaCarattere_H/);
  assert.deepEqual(cell.opcode, ["(1..n)", "=('H')", "=('e')", "=('l')", "=('l')", "=('o')"]);
  const explicit = source.replace("[HELLO] = ('Hello')", "[HELLO](1..n)=('H'),('e'),('l'),('l'),('o')");
  assert.deepEqual(compileSource(explicit), cells);
  const mixed = compileSource("[Messaggio] = ('Ab,c=é')\n('Ab,c=é')\n= [Messaggio],('Ab,c=é')");
  assert.deepEqual(mixed.entry, [["Messaggio", "2"]]);
  assert.deepEqual(mixed.slice(0, 3).map((item) => item.name), ["Messaggio", "1", "2"]);
  assert.deepEqual(mixed[0].opcode, mixed[2].opcode);
  assert.deepEqual(cells.entry, [["HELLO"], ["VIDEO-TEXT"]]);
  assert.deepEqual(cells.filter((item) => item.opcode.some((line) => line === "=('H')")).map((item) => item.name), ["HELLO"]);
  const anonymousSource = source.replace("[HELLO] = ('Hello')", "('Hello')").replace("= [HELLO]", "= ('Hello')")
    .replace(/^\[KEYBOARD\].*=>.*$/gm, "");
  const anonymous = compileSource(anonymousSource);
  assert.deepEqual(anonymous.entry, [["2"], ["VIDEO-TEXT"]]);
  assert.deepEqual(anonymous.find((item) => item.name === "1").opcode, cell.opcode);
  assert.deepEqual(anonymous.find((item) => item.name === "2").opcode, cell.opcode);
  assert.equal(anonymous.some((item) => item.name === "HELLO"), false);
  const inline = compileSource("= ('Hello'),('Hello'),('H,i=')");
  assert.deepEqual(inline.entry, [["1", "2", "3"]]);
  assert.deepEqual(inline[2].opcode, ["(1..n)", "=('H')", "=(',')", "=('i')", "=('=')"]);
  assert.ok(inline.some((item) => item.name === "cellulaCarattere_H"));
  assert.match(files["HELLO.CBK"], /CEX/);
  assert.deepEqual(
    runCell(files["HELLO.CELL"], files["HELLO.CEX"], [], cells.map((item) => item.name)),
    ["Hello"],
  );
  for (const symbol of ["H", "e", "l", "o"]) {
    const leaf = cells.find((item) => item.name === `cellulaCarattere${symbol === "H" ? "_H" : symbol}`);
    assert.ok(leaf);
    assert.equal(filesFor(leaf)[`${leaf.name}.CEX`], `('${symbol}')\n`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hello-"));
  const run = activateProgram(source, dir);
  const video = run.cells.find((item) => item.name === "Video");
  const last = run.cells.find((item) => item.name === "cellulaCarattereo");
  assert.deepEqual(run.chain, ["H", "e", "l", "l", "o"]);
  const tissue = run.cells.find((item) => item.name === "HELLO");
  assert.equal(tissue.placeCells.length, 5);
  assert.equal(tissue.placeCells[2], tissue.placeCells[3]);
  assert.equal(video.device, "VIDEO");
  const raster = run.cells.find((item) => item.name === "RasterizeText");
  assert.equal(raster.entanglements.input.find((bond) => bond.from === last).to, raster);
  const written = [];
  const steps = [];
  await runProgram(source, fs.mkdtempSync(path.join(os.tmpdir(), "hello-run-")), async (cell, _line, stimulus) => {
    if (cell.device === "VIDEO") {
      assert.equal(stimulus.type, "pixels");
      assert.equal(stimulus.width, 29);
      assert.equal(stimulus.height, 8);
      assert.equal(stimulus.rows[0], ["10001", "00000", "01100", "01100", "00000"].join("0"));
      written.push(stimulus.text);
    }
  }, { trace: (event) => { if (event.kind === "kernel") steps.push(event.step.function); } });
  assert.deepEqual(written, ["Hello"]);
  assert.equal(steps.filter((step) => step === "APPEND").length, 5);
  assert.deepEqual(filesFor(cells.find((item) => item.name === "Video"))["Video.CEX"], "INPUT\nSLEEP\n");
  assert.equal(cells.filter((item) => item.name === "cellulaCaratterel").length, 1);
  assert.throws(
    () => compileSource("[STRINGAHELLO] = ('h') = ('e') ="),
    /non hanno un ordinamento/,
  );
});

// Keep compatibility coverage for CEX sessions separate from the live example.
const legacyFactorial = `[cellFattoriale]( {Dream: 3 = 6; peso 4 = opcode;}{Fitness: Clean; stimoli in diminuzione; verifica tessuto; Close #1; Clone; stimoli veloci; numeri grandi 8; Mutation;}{Kernel:
ADD DREAM;
Line Input #1, n;
ADD STREAM i;
ADD STREAM risultato;
= risultato, (1);
FOR [i], (1), n;
* risultato, i;
NEXT i;
GUI_PRINT risultato;
Close #1;
} )`;

test("il fattoriale parte con un dream scritto e poi sceglie", () => {
  const source = legacyFactorial;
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
  const source = legacyFactorial;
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
    ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Pausa", "MELODIA", "BassoDo", "BassoFa", "BassoDo2", "BassoSol", "BassoDo3", "PausaBasso", "ACCOMPAGNAMENTO", "Audio", "Audio-1", "Audio2", "Audio2-1"],
  );
  assert.equal(filesFor(cells[0])["Do.CEX"], "READ INPUT nota\nOUTPUT = 261.63\nDELAY 450\nSLEEP\n");
  assert.equal(filesFor(cells.find((cell) => cell.name === "La"))["La.CEX"], "READ INPUT nota\nOUTPUT = 440\nDELAY 450\nSLEEP\n");
  assert.equal(filesFor(cells.find((cell) => cell.name === "Si"))["Si.CEX"], "READ INPUT nota\nOUTPUT = 493.88\nDELAY 450\nSLEEP\n");
  assert.equal(filesFor(cells.find((cell) => cell.name === "Pausa"))["Pausa.CEX"], "READ INPUT nota\nOUTPUT = OFF\nDELAY 450\nSLEEP\n");
  assert.deepEqual(cells.find((cell) => cell.name === "Audio-1").opcode, ["SOUND INPUT = OUTPUT", "SLEEP"]);
  assert.deepEqual(cells.find((cell) => cell.name === "BassoDo3").opcode, ["READ INPUT nota", "IF OUTPUT(Audio) == 329.63 : OUTPUT = 130.81", "SLEEP"]);
  assert.equal(cells.some((cell) => cell.opcode.some((line) => line.startsWith("SEND "))), false);
  assert.throws(() => compileSource("[a]( {Kernel: SOUND;} )"), /richiede un dispositivo AUDIO/);
  const melody = cells.find((cell) => cell.name === "MELODIA");
  assert.equal(melody.opcode[0], "(1..n)");
  assert.equal(melody.opcode.length, 24);
  assert.equal(melody.opcode.filter((line) => line === "=(Do)").length, 3);
  assert.equal(melody.opcode.includes("=(Si)"), false);
  assert.match(filesFor(melody)["MELODIA.CELL"], /input Do/);
  assert.equal(filesFor(melody)["MELODIA.CELL"].includes("input Si"), false);
  const implicit = compileSource("[MELODIA](1..n) = [Do] =");
  assert.equal(implicit.find(c => c.name === "Do").tissueIndex, "0");
  assert.equal(implicit.find(c => c.name === "MELODIA").tissueIndex, "1");
});

test("brilla la prima volta crea le cellule e poi lo stimolo nullo attiva la catena", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brilla-"));
  const source = fs.readFileSync(path.join(root, "examples", "brilla.cell"), "utf8");
  const first = activateProgram(source, dir);
  assert.equal(first.exists, false);
  assert.deepEqual(first.created, ["Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Pausa", "MELODIA", "BassoDo", "BassoFa", "BassoDo2", "BassoSol", "BassoDo3", "PausaBasso", "ACCOMPAGNAMENTO", "Audio", "Audio-1", "Audio2", "Audio2-1"]);
  assert.equal(first.chain.length, 20);
  assert.equal(first.chain[0], "261.63");
  assert.equal(first.chain.includes("0"), false);
  assert.equal(first.chain.filter((hz) => hz === "493.88").length, 0);
  assert.equal(first.cells.every((cell) => cell.thread.kind === "thread" && cell.thread.running), true);
  const note = first.cells.find((cell) => cell.name === "Do");
  const melody = first.cells.find((cell) => cell.name === "MELODIA");
  const silent = first.cells.find((cell) => cell.name === "Si");
  assert.deepEqual(Object.keys(note.areas), ["Dream", "Fitness", "Kernel"]);
  assert.deepEqual(note.areas.Kernel, [
    { function: "READ INPUT", target: "nota" },
    { function: "OUTPUT", output: "261.63" },
    { function: "DELAY", time: "450" },
    { function: "ACTION", text: "SLEEP", control: "SLEEP", guard: null, target: undefined },
  ]);
  assert.deepEqual(note.areas.Dream, []);
  assert.equal(note.areas.Fitness, null);
  assert.equal(note.entanglements.defined, false);
  assert.equal(note.entanglements.output.length, 4);
  assert.equal(note.entanglements.output[0].synapse, "1..n");
  assert.equal(note.entanglements.output[0].from, note);
  assert.equal(note.entanglements.output[0].to, note);
  assert.equal(note.entanglements.input[0].open, "input");
  assert.equal(note.entanglements.input[0].from, null);
  assert.equal(note.entanglements.input[0].to, note);
  assert.equal(note.entanglements.input[1], note.entanglements.output[0]);
  assert.equal(note.entanglements.output[1].to.name, "Sol");
  assert.equal(note.thread.starts[0].input, note.entanglements.input[0]);
  assert.equal(note.thread.starts[1].input.order, 1);
  assert.equal(melody.entanglements.input.length, 0);
  assert.equal(melody.entanglements.output.length, 0);
  assert.equal(note.entanglements.input[0].waiting, false);
  const rest = first.cells.find((cell) => cell.name === "Pausa");
  assert.equal(rest.entanglements.output.find((bond) => bond.feedback).to.name, "Do");
  const bassRest = first.cells.find((cell) => cell.name === "PausaBasso");
  assert.equal(bassRest.entanglements.output.find((bond) => bond.feedback).to.name, "BassoDo");
  assert.equal(silent.entanglements.input.length, 0);
  assert.equal(silent.entanglements.output.length, 0);
  assert.equal(melody.input.includes("Si"), false);
  assert.equal(note.thread.starts.length, 3);
  assert.equal(silent.thread.starts.length, 0);
  assert.equal(note.pause, undefined);
  const other = propagate(melody, "altro");
  assert.deepEqual(other, first.chain.slice(0, other.length));
  assert.deepEqual(first.chain.slice(other.length), []);
  assert.equal(melody.stimulus, "altro");
  assert.equal(note.stimulus, "altro");
  assert.equal(silent.stimulus, undefined);
  fs.writeFileSync(path.join(dir, "Do.CEX"), "SOUND 1\n");
  const second = activateProgram(source, dir);
  assert.equal(second.exists, true);
  assert.deepEqual(second.created, []);
  const living = second.cells.find((cell) => cell.name === "Do");
  assert.deepEqual(living.areas.Kernel, [{ function: "SOUND", hz: "1" }]);
  assert.equal(living.entanglements.output[0].to, living);
  assert.equal(second.cells.find((cell) => cell.name === "MELODIA").entanglements.output.length, 0);
  assert.equal(living.entanglements.input[0].open, "input");
  assert.equal(living.entanglements.input[0].from, null);
  assert.equal(second.chain[0], "1");
  assert.equal(second.chain[1], "1");
  assert.match(formatLiving(second), /^NULL\n1\n1\n/);
});

function programma(ordinatore) {
  const names = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"];
  const defs = names.map((name, index) => `[${name}]( {Kernel: SOUND ${index + 1};} )`).join("\n");
  const chain = names.map((name) => `[${name}]`).join("");
  return `${defs}\n[catena](${ordinatore}) = ${chain} =\n`;
}

test("4..7 crea i legami interni e gli esterni di input e output", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "span-"));
  const result = activateProgram(programma("4..7"), dir);
  assert.deepEqual(result.chain, ["4", "5", "6", "7"]);
  const cells = Object.fromEntries(result.cells.map((cell) => [cell.name, cell]));
  const openIn = cells.c4.entanglements.input.find((bond) => bond.open === "input");
  const openOut = cells.c7.entanglements.output.find((bond) => bond.open === "output");
  assert.equal(openIn.from, null);
  assert.equal(openIn.to, cells.c4);
  assert.equal(openOut.from, cells.c7);
  assert.equal(openOut.to, null);
  assert.equal(openOut.waiting, false);
  assert.equal(cells.c4.entanglements.output[0].to, cells.c5);
  assert.equal(cells.c5.entanglements.output[0].to, cells.c6);
  assert.equal(cells.c6.entanglements.output[0].to, cells.c7);
  assert.equal(cells.c1.entanglements.input.length, 0);
  assert.equal(cells.c8.entanglements.output.length, 0);
});

test("6..n-1 e n-4 scelgono i posti contati dalla fine", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "posto-"));
  const span = activateProgram(programma("6..n-1"), dir);
  assert.deepEqual(span.chain, ["6", "7"]);
  const byName = Object.fromEntries(span.cells.map((cell) => [cell.name, cell]));
  assert.equal(byName.c6.entanglements.input.some((bond) => bond.open === "input" && bond.from === null), true);
  assert.equal(byName.c7.entanglements.output.some((bond) => bond.open === "output" && bond.to === null), true);
  assert.equal(byName.c6.entanglements.output[0].to, byName.c7);
  const one = activateProgram(programma("n-4"), fs.mkdtempSync(path.join(os.tmpdir(), "uno-")));
  assert.deepEqual(one.chain, ["4"]);
  const cell = one.cells.find((item) => item.name === "c4");
  const inward = cell.entanglements.input.find((bond) => bond.open === "input");
  const outward = cell.entanglements.output.find((bond) => bond.open === "output");
  assert.equal(inward.from, null);
  assert.equal(inward.continues, outward);
  assert.equal(outward.to, null);
  assert.equal(outward.stimulus, null);
  for (const order of ["7..4", "n-1..n-4"]) {
    const reverse = activateProgram(programma(order), fs.mkdtempSync(path.join(os.tmpdir(), "giro-")));
    assert.deepEqual(reverse.chain, ["7","6","5","4"]);
  }
  assert.throws(() => activateProgram(programma("n-9"), fs.mkdtempSync(path.join(os.tmpdir(), "fuori-"))), /posto fuori catena/);
});

test("un legame di output scollegato da un lato lascia uscire lo stimolo", () => {
  const cell = createCell({ name: "a", opcode: ["SOUND 1"], meta: [] });
  const tissue = createCell({ name: "seq", opcode: [], meta: [] });
  tissue.ordinatore = "1..n";
  tissue.places = ["a"];
  connect([cell, tissue]);
  const outward = { synapse: "1..n", from: cell, to: null, open: "output", tissue: "seq", waiting: true, continues: null };
  cell.entanglements.output.push(outward);
  cell.entanglements.input[0].continues = outward;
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
[insieme](n) = [a][b] =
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
  assert.equal(left.entanglements.output.some((bond) => bond.synapse === "n" && bond.to === right), true);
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

const dueLinee = `[a]( {Kernel: SOUND 1; DELAY 40; OUTPUT = INPUT; SLEEP;} )
[b]( {Kernel: SOUND 2; DELAY 40; SLEEP;} )
[Prima](1..n) = [a] =
[Dopo](1..n) = [b] =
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
  assert.equal(second.entanglements.input[0].from, null);
  assert.equal(second.entanglements.input[0].open, "input");
});

test("= [Prima] = [Dopo] lega gli input aperti di Dopo agli output aperti di Prima", async () => {
  const source = `${dueLinee}= [Prima] = [Dopo]\n`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sequenza-"));
  const result = activateProgram(source, dir);
  const first = result.cells.find((cell) => cell.name === "a");
  const second = result.cells.find((cell) => cell.name === "b");
  const link = second.entanglements.input.find((bond) => bond.from === first && bond.to === second);
  assert.ok(link);
  assert.equal(link.open, undefined);
  assert.equal(first.entanglements.output.includes(link), true);
  assert.equal(second.entanglements.input.some((bond) => bond.open === "input" && bond.from == null), false);
  assert.equal(first.entanglements.input.some((bond) => bond.open === "input" && bond.from == null), true);
  assert.deepEqual(result.chain, ["1", "2"]);
  assert.deepEqual(await segna(source), ["in a", "out a", "in b", "out b"]);
  const implicit = compileSource(`${dueLinee}= [Manca]\n`);
  assert.deepEqual(implicit.entry, [["Manca"]]);
  assert.equal(implicit.find(c => c.name === "Manca").opcode.length, 2);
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

test("gli eventi dei dispositivi attraversano cellule e tessuti di uscita", async () => {
  const source = fs.readFileSync(path.join(root, "examples", "dispositivi.cell"), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dispositivi-"));
  const outputs = [];
  const output = (cell, _line, value) => outputs.push([cell.device, cell.device === "VIDEO" ? value.text : value]);
  await runProgram(source, dir, undefined, { output });
  assert.deepEqual(outputs, []);
  const events = [{ type: "KEYBOARD", value: "aaé" }, { type: "MOUSE", value: "10,20" }];
  const result = await runProgram(source, dir, undefined, { output, events });
  assert.equal(result.exists, true);
  assert.deepEqual(outputs, [
    ["VIDEO", "a"], ["PRINTER", "a"],
    ["VIDEO", "a"], ["PRINTER", "a"],
    ["VIDEO", "é"], ["PRINTER", "é"],
    ["VIDEO", "10,20"],
  ]);
  assert.equal(result.cells.find((cell) => cell.device === "KEYBOARD").lastKey, "é");
  assert.throws(() => compileSource("(Mouse)\n" + source.replace("[MostraTesto] = [Printer]", "[MostraTesto] = [Mouse]")), /destinazione del collegamento non valida/);
});

// The watchdog measures execution only. Compilation and loading are synchronous
// and may already exhaust a timer created before runProgram on a cold host.
async function runAudio(source,dir,options) {
  const stop=new AbortController();
  const signal=options.signal ? AbortSignal.any([options.signal,stop.signal]) : stop.signal;
  let timer;
  try {
    return await runProgram(source,dir,undefined,{
      ...options,signal,
      onExecution() {
        timer=setTimeout(()=>stop.abort(new DOMException("Audio execution timed out","TimeoutError")),2000);
      }
    });
  } finally {
    clearTimeout(timer);
  }
}

test("Audio riceve frequenza e chiusura nell'ordine del kernel", async t => {
  const source = fs.readFileSync(path.join(root, "examples", "brilla.cell"), "utf8").replace(/ = \.(?=\r?$)/gm, "");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "audio-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const events = [];
  const played = [], arrivals = [];
  const result = await runAudio(source, dir, {
    trace(e) {
      if (e.kind === "cell" && e.cell.name === "Do") arrivals.push(e.cell.runtime.input.flatMap(port => port.fifo));
    },
    output(cell, channel, value) {
      played.push([cell.name, value]);
      events.push([cell.device, channel, value]);
    },
    instruction: (instruction, channel) => {
      if (instruction.function === "DELAY") events.push(["DELAY", channel, instruction.time]);
    },
  });
  assert.deepEqual(events.filter(([, channel]) => channel === "MELODIA").slice(0, 3),
    [["AUDIO", "MELODIA", "261.63"], ["DELAY", "MELODIA", "450"], ["AUDIO", "MELODIA", "261.63"]]);
  assert.deepEqual(played.filter(([name]) => name === "Audio2-1").map(([, value]) => value),
    ["130.81", "174.61", "130.81", "196", "130.81", "OFF"]);
  let melodyNotes = 0;
  const bassEntries = [];
  for (const [name] of played) {
    if (name === "Audio-1") melodyNotes += 1;
    if (name === "Audio2-1") bassEntries.push(melodyNotes);
  }
  assert.deepEqual(bassEntries, [1, 9, 13, 17, 21, 23]);
  assert.deepEqual(arrivals, [[null], ["261.63"], ["293.66"]]);
  assert.ok(result.machine.names.get("Do").runtime.input.every(port => !port.fifo.length));
  assert.equal(events.filter(([kind, name]) => kind === "DELAY" && name === "ACCOMPAGNAMENTO").length, 0);
});

test("il punto riporta ognuno dei due tessuti audio al proprio primo posto", async () => {
  const source = fs.readFileSync(path.join(root, "examples", "brilla.cell"), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brilla-loop-"));
  const stop = new AbortController();
  const finished = new Error("verifica completata");
  const returns = new Set();
  const outputs = new Map();
  try {
    await assert.rejects(runAudio(source, dir, {
      signal: stop.signal,
      instruction() {}, // orologio virtuale per verificare due giri senza attese reali
      trace(event) {
        if (event.kind === "bond" && event.bond.feedback) returns.add(event.bond.tissue);
      },
      output(_cell, channel, value) {
        const notes = outputs.get(channel) ?? [];
        notes.push(value);
        outputs.set(channel, notes);
        if (outputs.get("MELODIA")?.length >= 24 && outputs.get("ACCOMPAGNAMENTO")?.length >= 7) stop.abort(finished);
      },
    }), (error) => error === finished);
    assert.deepEqual([...returns].sort(), ["ACCOMPAGNAMENTO", "MELODIA"]);
    assert.equal(outputs.get("MELODIA")[23], "261.63");
    assert.equal(outputs.get("ACCOMPAGNAMENTO")[6], "130.81");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("prima si riusano le dichiarazioni, poi si cercano i moduli per cellule e trame", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-modulo-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const sourcePath = path.join(dir, "Programma.cell");
  const compile = (source) => compileSource(source, { sourcePath });
  const local = "[Locale]( {Kernel: WRITE;} )\n";
  assert.deepEqual(compile(local + "[TESSUTO](1..n) = [Locale] =")[1].opcode, ["(1..n)", "=(Locale)"]);
  assert.deepEqual(compile(local + "[TESSUTO](1..n) = (Locale) =")[1].opcode, ["(1..n)", "=(Locale)"]);
  const raster = compile("[TESSUTO](1..n) = [RasterizeText] =");
  assert.ok(raster.find(c => c.name === "RasterizeText").opcode.includes("READ INPUT text"));
  fs.writeFileSync(path.join(dir, "Locale.cell"), local);
  const external = compile("[TESSUTO](1..n) = (Locale)[Locale](Locale) =\n= [TESSUTO]");
  assert.deepEqual(external.map((cell) => cell.name), ["Locale", "TESSUTO"]);
  assert.deepEqual(external[1].opcode, ["(1..n)", "=(Locale)", "=(Locale)", "=(Locale)"]);
  assert.equal(compile(local + "[TESSUTO](1..n) = (Locale) =").length, 2);
  fs.writeFileSync(path.join(dir, "errore.cell"), "[Altro]({Kernel: WRITE;})");
  assert.throws(() => compile("[Errore]"), /non definisce Errore/);
  fs.writeFileSync(path.join(dir, "Ciclo.cell"), "(Ciclo)\n");
  assert.throws(() => compile("(Ciclo)"), /riferimento circolare/);
  assert.deepEqual(compile("= (Locale)").entry, [["Locale"]]);
});

test("una libreria generica può definire una cellula e una trama come Audio", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-library-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const sourcePath = path.join(dir, "Programma.cell");
  fs.writeFileSync(path.join(dir, "strumento.cell"),
    "[Strumento]({Kernel: OUTPUT = 42;})\n(Strumento) =>+ [Strumento]");
  for (const first of ["(Strumento)", "[Strumento]", "(Strumento) =>+ [Secondo]"]) {
    const records = compileSource(first + "\n[Strumento]\n(Strumento)", {sourcePath});
    assert.equal(records.filter(c => c.name === "Strumento").length, 1);
    assert.deepEqual(records.find(c => c.name === "Strumento-1").opcode, ["OUTPUT = 42"]);
    if (first.includes("Secondo")) assert.deepEqual(records.find(c => c.name === "Secondo-1").opcode, ["OUTPUT = 42"]);
  }
  const audio = compileSource("[Audio]\n(Audio)");
  assert.deepEqual(audio.find(c => c.name === "Audio-1").opcode, ["SOUND INPUT = OUTPUT", "SLEEP"]);
  const indexed = compileSource("Strumento = 101\nalias = 101\n[Strumento]\n= [alias]", {sourcePath});
  assert.equal(indexed.find(c => c.name === "Strumento").tissueIndex, "101");
  assert.deepEqual(indexed.entry, [["Strumento"]]);
});

test("senza libreria si alloca il primo indice libero senza inventare un Kernel", () => {
  const records = compileSource("primo = 0\n[primo] = ('Ok')\n(Inedita)\n[Inedita]\n[Altra]\n[Catena](1..n) = (Elemento)");
  const one = records.find(c => c.name === "Inedita");
  assert.equal(one.tissueIndex, "1");
  assert.equal(records.filter(c => c.name === "Inedita").length, 1);
  assert.equal(records.find(c => c.name === "Altra").tissueIndex, "2");
  assert.deepEqual(records.find(c => c.name === "Elemento").opcode, []);
  assert.deepEqual(records.find(c => c.name === one.meta[0].slice(6)).opcode, []);
});

test("KEYBOARD si collega direttamente a VIDEO-TEXT e rilascia un simbolo per pressione", async () => {
  const source = fs.readFileSync(path.join(root, "examples", "keyboard-video.cell"), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keyboard-video-"));
  const frames = [];
  const output = (cell, _line, frame) => frames.push([cell.name, frame.text]);
  await runProgram(source, dir, undefined, { output });
  assert.deepEqual(frames, []);
  const strokes = [];
  const result = await runProgram(source, dir, undefined, {
    events: [{ type: "KEYBOARD", value: "AAB" }],
    output,
    trace(event) {
      if (event.kind === "bond" && event.bond.from?.name === "KEYBOARD") strokes.push(event.stimulus);
    },
  });
  assert.deepEqual(strokes, ["A", "A", "B"]);
  assert.deepEqual(frames, [["Video", "A"], ["Video", "A"], ["Video", "B"]]);
  assert.equal(result.cells.find((cell) => cell.name === "KEYBOARD").lastKey, "B");
});

test("l'avvio e KEYBOARD condividono l'input di VIDEO-TEXT", async () => {
  const hello = fs.readFileSync(path.join(root, "examples", "hello-cell.cell"), "utf8");
  const source = hello.replace(/^\[KEYBOARD\].*=>.*$/gm, "").trimEnd() + "\n[KEYBOARD] = [VIDEO-TEXT]";
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hello-keyboard-"));
  const frames = [];
  const output = (_cell, _line, frame) => frames.push(frame.text);
  await runProgram(source, dir, undefined, { output });
  assert.deepEqual(frames, ["Hello"]);
  frames.length = 0;
  const result = await runProgram(source, dir, undefined, {
    events: [{ type: "KEYBOARD", value: "AAB" }],
    output,
  });
  assert.deepEqual(frames, ["Hello", "A", "A", "B"]);
  const raster = result.cells.find((cell) => cell.name === "RasterizeText");
  assert.deepEqual(raster.entanglements.input.map((bond) => bond.from.name), ["cellulaCarattereo", "KEYBOARD"]);
});

test("KEYBOARD propaga mentre il ramo iniziale è in attesa", { timeout: 2000 }, async () => {
  const source = `
[HELLO] = ('Hello')
[Attesa]( {Kernel: DELAY 50; OUTPUT = INPUT; SLEEP;} )
[AVVIO](1..n) = [Attesa] =
[VIDEO-TEXT](1..n) = (RasterizeText) =
= [HELLO] = [AVVIO] = [VIDEO-TEXT]
[KEYBOARD] = [VIDEO-TEXT]
`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-concorrente-"));
  const frames = [];
  let started;
  let resume;
  const startedWaiting = new Promise((resolve) => { started = resolve; });
  const paused = new Promise((resolve) => { resume = resolve; });
  async function* keyboard() {
    await startedWaiting;
    yield { type: "KEYBOARD", value: "B" };
  }
  await runProgram(source, dir, undefined, {
    events: keyboard(),
    async instruction(step) {
      if (step.function === "DELAY") {
        started();
        await paused;
      }
    },
    output(_cell, _line, frame) {
      frames.push(frame.text);
      if (frame.text === "B") resume();
    },
  });
  assert.deepEqual(frames, ["B", "Hello"]);
});

test("=>+ estende il tessuto prima di inviarlo al video", async () => {
  const source = fs.readFileSync(path.join(root, "examples", "hello-cell.cell"), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hello-crescita-"));
  const frames = [];
  const changes = [];
  const result = await runProgram(source, dir, undefined, {
    events: [{ type: "KEYBOARD", value: "xlx'" }],
    output: (_cell, _line, frame) => frames.push(frame.text),
    trace(event) { if (event.kind === "growth") changes.push(event); },
  });
  assert.deepEqual(frames, ["Hello", "Hellox", "Helloxl", "Helloxlx", "Helloxlx'"]);
  assert.deepEqual(changes.map((event) => event.symbol?.name ?? null), ["cellulaCaratterex", null, null, "cellulaCarattere39"]);
  const hello = result.cells.find((cell) => cell.name === "HELLO");
  assert.equal(hello.ordinatore, "1..n");
  assert.equal(hello.placeCells.length, 9);
  assert.equal(hello.placeCells[5], hello.placeCells[7]);
  assert.equal(hello.placeCells[3], hello.placeCells[6]);
});

test("i due filtri ricevono ogni pressione e =>- scollega senza rimuovere cellule", async () => {
  const hello = fs.readFileSync(path.join(root, "examples", "hello-cell.cell"), "utf8");
  const source = hello.replace("IF INPUT != BACKSPACE", "READ INPUT key; ? SIGNAL != BACKSPACE");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hello-elimina-"));
  const frames = [];
  const paths = [];
  const mutations = [];
  const result = await runProgram(source, dir, undefined, {
    events: [{ type: "KEYBOARD", value: "x\b\b\b\b\b\b\bx" }],
    output: (_cell, _line, frame) => frames.push(frame.text),
    trace(event) {
      if (event.kind === "bond" && event.bond.from?.name === "KEYBOARD") paths.push(event.bond.to.name);
      if (event.kind === "growth") mutations.push([event.operation, event.symbol?.name]);
    },
  });
  assert.deepEqual(frames, ["Hello", "Hellox", "Hello", "Hell", "Hel", "He", "H", "", "x"]);
  assert.deepEqual(paths, Array.from({ length: 9 }, () => ["FilterChar", "DeleteChar"]).flat());
  assert.deepEqual(mutations, [["+", "cellulaCaratterex"], ...Array.from({ length: 6 }, () => ["-", undefined]), ["+", undefined]]);
  assert.equal(result.cells.find((cell) => cell.name === "cellulaCarattere_H").thread.running, true);
  assert.equal(result.cells.find((cell) => cell.name === "cellulaCarattere_H").entanglements.output.length, 0);
  assert.deepEqual(result.cells.find((cell) => cell.name === "HELLO").places, ["cellulaCaratterex"]);
});

test("ordinatore composto e Kernel concorrenti nella stessa cellula", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-kernels-"));
  const events = [];
  try {
    const source = [
      "[Uno]( {Kernel: OUTPUT = 1; SLEEP;} )",
      "[Due]( {Kernel: OUTPUT = 2; SLEEP;} )",
      "[Ricevi]( {Kernel: DELAY 1; OUTPUT = INPUT; SLEEP;}{Kernel: SCRIVI DREAM; SLEEP;} )",
      "[Raccolta](n-1=n) = [Uno][Due][Ricevi] =",
    ].join("\n");
    const result = await runProgram(source, dir, undefined, {
      trace(event) { if (event.kind === "cell") events.push([event.cell.name, event.stimulus]); },
      async instruction(step) {
        if (step.function === "DELAY") {
          await new Promise((resolve) => setImmediate(resolve));
        }
      },
    });
    const receiver = result.cells.find((cell) => cell.name === "Ricevi");
    assert.deepEqual(events.filter(([name]) => name === "Ricevi").map(([, value]) => value).sort(), ["1", "2"]);
    assert.equal(receiver.kernels.length, 2);
    assert.equal(receiver.areas.Dream.find((row) => row.memoria).output, "2");
    const ordered = [];
    await runProgram(source.replace("(n-1=n)", "(1..n-1=n)"), path.join(dir, "ordered"), undefined, {
      trace(event) { if (event.kind === "cell") ordered.push([event.cell.name, event.stimulus]); },
    });
    assert.deepEqual(ordered, [["Uno", null], ["Ricevi", "1"], ["Due", null], ["Ricevi", "2"]]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("i gruppi di posti attraversano n anche se un posto compare sui due lati", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-groups-"));
  const events = [];
  const source = [
    ...Array.from("ABCDEFG", (name, index) => "[" + name + "]( {Kernel: OUTPUT = " + (index + 1) + "; SLEEP;} )"),
    "[Trama](1,4,6=n=3,4,2) = [A][B][C][D][E][F][G] =",
  ].join("\n");
  try {
    await runProgram(source.replace("1,4,6=n=3,4,2", "1,n-3,n-1=n=n-4,4,2"), dir, undefined, {
      trace(event) { if (event.kind === "cell") events.push([event.cell.name, event.stimulus]); },
    });
    assert.deepEqual(events.filter(([name]) => name === "G").map(([, value]) => value).sort(), ["1", "4", "6"]);
    assert.deepEqual(events.filter(([, value]) => value === "7").map(([name]) => name).sort(),
      ["B", "B", "B", "C", "C", "C", "D", "D", "D"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("una trama sequenziale attraversa i connettori delle trame annidate", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-nested-"));
  const events = [];
  try {
    fs.writeFileSync(path.join(dir, "Bacio.cell"), "[Bacio]( {Kernel: OUTPUT = 3; SLEEP;} )");
    const program = [
      "[A]( {Kernel: OUTPUT = 1; SLEEP;} )",
      "[B]( {Kernel: OUTPUT = 2; SLEEP;} )",
      "[C]( {Kernel: OUTPUT = INPUT; SLEEP;} )",
      "[Fuori]( {Kernel: OUTPUT = 7; SLEEP;} )",
      "[Uomo](1..n) = [A][B] =",
      "[Donna](1..n) = [C] =",
      "[Indipendente](1..n) = [Fuori] =",
      "[BACINO]\\(1..n)=[Uomo],(Bacio),[Donna]",
    ].join("\n");
    const result = await runProgram(program, dir, undefined, {
      sourcePath: path.join(dir, "Programma.cell"),
      trace(event) { if (event.kind === "cell") events.push([event.cell.name, event.stimulus]); },
    });
    assert.deepEqual(events.filter(([name]) => name !== "Fuori"),
      [["A", null], ["B", "1"], ["Bacio", "2"], ["C", "3"]]);
    assert.deepEqual(events.filter(([name]) => name === "Fuori"), [["Fuori", null]]);
    const independent = result.cells.find((cell) => cell.name === "Fuori");
    assert.equal(independent.entanglements.input[0].from, null);
    assert.equal(independent.entanglements.output[0].to, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("custom Device forwards only the output of its Cell Kernel",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"sensor-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const values=[];
  await runProgram("[Sensore]({Device: SENSOR;}{Kernel: DREAM[0] = INPUT; ADD DREAM[0], 1; OUTPUT = DREAM[0]; SLEEP;})\n[Sensore] = [Printer]",dir,undefined,{
    events:[{type:"SENSOR",value:"41"}],
    output:(cell,line,value)=>values.push([cell.device,value])
  });
  assert.deepEqual(values,[["PRINTER","42"]]);
});

test("gli operandi separano solo le virgole esterne a conversioni e simboli", () => {
  for (const [line,left,right] of [
    ["ADD DREAM[1], COMPLEX(1, RATIONAL(2, 3)), @x","COMPLEX(1, RATIONAL(2, 3))","@x"],
    ["SUB @x, RATIONAL(3, 5)","@x","RATIONAL(3, 5)"],
    ["EQ @x, 'a,b', 'c,d'","'a,b'","'c,d'"],
    ["NE @x, DOMAIN(INPUT), BYTE","DOMAIN(INPUT)","BYTE"],
    ["ABS @x","@x",undefined],
    ["NEG @x, COMPLEX(1,2)","COMPLEX(1,2)",undefined],
  ]) {
    const step=parseAction(line);
    assert.deepEqual([step?.operand,step?.addend],[left,right],line);
  }
  for (const line of ["ADD @x", "SUB @x, 1, 2, 3", "EQ @x, 'a,b',", "NEG @x, 1, 2", "ADD @x, '1'", "ADD @x, COMPLEX(1,2"])
    assert.equal(parseAction(line),null,line);
});
