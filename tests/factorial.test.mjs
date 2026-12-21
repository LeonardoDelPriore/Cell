import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runProgram } from "../src/cellc/run.mjs";
import { dreamPolicy, predict } from "../src/cellc/dream.mjs";

test("anni di inattività lasciano invariato il Dream anche su una copia", t => {
  const clock = t.mock.method(Date, "now", () => 100);
  const cell = {areas:{Dream:[{input:"2", output:"4", verifiedAt:100, fissato:true}]},
    dreamStats:{correct:0, checks:0}};
  const policy = dreamPolicy(.8);
  const copy = structuredClone(cell);
  const recent = predict(cell, "3", policy);
  clock.mock.mockImplementation(() => 20 * 365 * 86400000);
  assert.equal(recent.anticipate, true);
  assert.deepEqual(predict(cell, "3", policy), recent);
  assert.deepEqual(predict(copy, "3", policy), recent);
  assert.deepEqual(cell, copy);
  assert.equal(predict(cell, "3", dreamPolicy()).anticipate, false);
  assert.throws(() => dreamPolicy(1.1), RangeError);
});

const source = fs.readFileSync(new URL("../examples/fattoriale.cell", import.meta.url), "utf8");

test("la latenza finisce alla FIFO di uscita anche per una previsione", async t => {
  const original = globalThis.performance;
  let time = 0;
  globalThis.performance = { now: () => time };
  t.after(() => { globalThis.performance = original; });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-latency-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const times = [];
  await runProgram(source, dir, undefined, {
    machine: {tolerance:1},
    events: [4,4].map(value => ({type:"NATURAL", value})),
    output() { time += 500; },
    trace({kind,cell}) {
      if (cell?.name !== "cellFattoriale") return;
      if (kind === "cell") time += 7;
      if (kind === "verification" || kind === "response")
        times.push(cell.areas.Dream.find(row => row.input === "4").tempoRisposta);
    }
  });
  assert.deepEqual(times, [7,7]);
});

async function run(t, inputs, code = source, tolerance = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-factorial-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const video = [], responses = [], links = [];
  let products = 0;
  const {cells} = await runProgram(code, dir, undefined, {
    machine: {tolerance},
    events: inputs.map(value => ({type:"NATURAL", value})),
    output(cell, line, pixels) { video.push(pixels.text); },
    trace(event) {
      if (event.kind === "bond") links.push([event.bond.from?.name, event.bond.to?.name]);
      if (event.step?.op === "mul") products++;
      if (event.kind === "response") {
        responses.push([event.cell.cache, products]);
        products = 0;
      }
    }
  });
  return {cells, video, responses, links};
}

test("fattoriale passa dalle FIFO e riusa il Dream senza moltiplicare", async t => {
  const {cells, video, responses, links} = await run(t, [3,4,4,4,5,0,1,25]);
  assert.deepEqual(video, ["6","24","24","24","120","1","1","15511210043330985984000000"]);
  assert.deepEqual(responses.slice(0,5), [[true,0],[false,4],[true,0],[true,0],[false,5]]);
  const cell = cells[0];
  assert.ok(links.some(([a,b]) => a === "Natural" && b === cell.name));
  assert.ok(links.some(([a,b]) => a === cell.name && b === "RasterizeText"));
  assert.deepEqual(cell.runtime.input[0].fifo, []);
  assert.equal(cell.runtime.input[0].last, "25");
  assert.deepEqual(cell.runtime.output[0].fifo, []);
  assert.equal(cell.runtime.output[0].last, video.at(-1));
  const row = cell.areas.Dream.find(r => r.input === "4");
  assert.ok(row.fissato && row.tempo >= 0 && row.tempoDream >= 0 && row.passi > 0);
  assert.equal(row.riusi, 2);
});

test("l'anticipo errato viene emesso una volta sola, la correzione vale dal prossimo ingresso", async t => {
  const {video, cells} = await run(t, [4,4], source, 1);
  assert.deepEqual(video, ["6","24"]);
  const stats = cells[0].dreamStats;
  assert.equal(stats.anticipated, 1);
  assert.equal(stats.accuracy, 0);
  assert.equal(stats.last.verified, "24");
  assert.equal(cells[0].areas.Dream.find(row => row.input === "4").output, "24");
});

test("le trame numeriche annidate apprendono separatamente dalle cellule", async t => {
  const code = `[A]({Kernel: ADD DREAM; READ INPUT x; * x, x; OUTPUT = @x;})
[B]({Kernel: ADD DREAM; READ INPUT x; * x, x; OUTPUT = @x;})
[Inner](1..n) = [A]
[Outer](1..n) = [Inner], [B]
(Natural)
[Natural] = [Outer]
[B] = [VIDEO-TEXT]`;
  const {cells,video} = await run(t, [3], code);
  assert.deepEqual(video, ["81"]);
  const rows = name => cells.find(c => c.name === name).areas.Dream;
  assert.equal(rows("Inner")[0].output, "9");
  assert.equal(rows("Outer")[0].input, "3");
  assert.equal(rows("Outer")[0].output, "81");
  assert.notEqual(rows("A"), rows("Inner"));
});

test("Fitness clona con Dream indipendente e mantiene un esecutore dopo il calo", async t => {
  const {cells, video, responses} = await run(t, [10,10,10,2,10]);
  assert.deepEqual(video, ["3628800","3628800","3628800","2","3628800"]);
  const group = cells.filter(c => c.runtime.origin === cells[0].runtime.origin);
  assert.equal(group.length, 2);
  assert.equal(group.filter(c => !c.runtime.retired).length, 1);
  assert.notEqual(group[0].areas.Dream, group[1].areas.Dream);
  assert.ok(responses.at(-1)[0]);
});

test("Natural rifiuta input fuori dominio", async t => {
  for (const n of [-1, 2.5, 1001]) await assert.rejects(run(t, [n]), /naturale/);
});
