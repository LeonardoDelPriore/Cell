import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CellError, compileSource, dreamFromBackup, filesFor } from "../src/cellc/compile.mjs";
import { runCell, runPhase, runSession } from "../src/cellc/run.mjs";

const root = path.resolve(import.meta.dirname, "..");

test("la cellula che conta emette i tre file e stampa da 0 all'input", () => {
  const source = fs.readFileSync(path.join(root, "examples/contatore.cell"), "utf8");
  const [cell] = compileSource(source);
  const files = filesFor(cell);
  assert.equal(files["cellContatore.CELL"], "");
  assert.match(files["cellContatore.CEX"], /FOR \[CONTATORE\], limite/);
  assert.match(files["cellContatore.CBK"], /^CELL\nCEX\n/);
  assert.deepEqual(runCell(files["cellContatore.CELL"], files["cellContatore.CEX"], ["3"]), [
    "0",
    "1",
    "2",
    "3",
  ]);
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

test("un input non numerico è una situazione non gestibile", () => {
  const source = fs.readFileSync(path.join(root, "examples/contatore.cell"), "utf8");
  const [cell] = compileSource(source);
  const files = filesFor(cell);
  assert.throws(
    () => runCell(files["cellContatore.CELL"], files["cellContatore.CEX"], ["ciao"]),
    /situazione non gestibile/,
  );
});

test("('Hello') è la stringa e ogni simbolo è una cellula", () => {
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
    assert.equal(filesFor(leaf)[`${leaf.name}.CEX`], `RILASCIO ${symbol}\n`);
  }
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
  const session = runSession(cell, ["3", "4", "4", "5"]);
  assert.deepEqual(
    session.traces.map((trace) => [trace.scelta, trace.output]),
    [
      ["dream", "6"],
      ["peso", "24"],
      ["dream", "24"],
      ["genotipo", "120"],
    ],
  );
  assert.ok(session.traces[2].passi < session.traces[1].passi);
  assert.equal(session.history[3].length, 3);
  assert.equal(session.history[3][2].peso, "opcode");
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
  assert.equal(copia.scelta, "dream");
  const alone = runSession(cell, ["2", "1"]);
  assert.equal(alone.traces[1].decisione, "resta");
  assert.deepEqual(alone.tissue.map((item) => item.name), ["cellFattoriale"]);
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
