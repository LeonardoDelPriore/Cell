import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runProgram } from "../src/cellc/run.mjs";
import {genomeOf} from "../src/cellc/genome.mjs";
import {codeValue,executableCode} from "../src/cellc/cell1.mjs";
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
  const outer=cells.find(c=>c.name==="Outer");
  const packet=executableCode(codeValue(genomeOf(outer,true))).genome.members.at(-1);
  assert.equal(packet.stats.computed,1);
  assert.equal(packet.dream[0].output,"81");
  assert.equal(packet.dream[0].memoria,false);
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

test("Fitness distingue un picco CPU dal costo persistente del fattoriale",async t=>{
  let samples=[];
  t.mock.method(process,"cpuUsage",start=>({user:start ? samples.shift() : 0,system:0}));
  for (const persistent of [false,true]) {
    samples=[0,46875,0,persistent ? 46875 : 0];
    const {cells}=await run(t,[10,10]);
    const report=cells.find(c=>c.memoizable).dreamStats.evolution;
    assert.equal(report.accepted,!persistent);
    assert.deepEqual(samples,[]);
  }
});

test("Fitness verifica il campione completo e cambia solo la figlia",async t=>{
  for (const bad of [false,true]) {
    const {cells}=await run(t,[10,10],bad ? source.replace("3 = 6","3 = 99") : source);
    const [mother,child]=cells.filter(cell=>cell.memoizable);
    assert.ok(child);
    assert.equal(mother.dreamStats.evolution.accepted,!bad);
    assert.match(mother.genotype[5],/\(1\)/);
    if (bad) assert.deepEqual(child.genotype,mother.genotype);
    else {
      assert.match(child.genotype.at(-4),/\(2\)/);
      const e=child.dreamStats.evolution;
      assert.deepEqual([e.tested,e.before,e.after,e.variants],[2,34,30,1]);
      assert.ok(e.best.memory<=e.baseline.memory && e.best.fifo<e.baseline.fifo);
      assert.ok(e.baseline.cpu>=0 && e.best.cpu>=0);
      assert.notEqual(child.dreamStats,mother.dreamStats);
    }
  }
});

test("CELL/1 conserva statistiche e dati verificati senza fissare i pesi pendenti",async t=>{
  const {cells}=await run(t,[5],source,1);
  const packet=executableCode(codeValue(genomeOf(cells[0],true))).genome.members[0];
  assert.deepEqual(packet.stats,cells[0].dreamStats);
  assert.equal(packet.dream.find(r=>r.input==="5").output,"120");
  assert.equal(packet.dream.find(r=>r.input==="4").fissato,false);
  assert.equal(packet.dream.find(r=>r.input==="3").memoria,false);
});

test("Fitness combina mutazioni di registro e conserva la FIFO originale",async t=>{
  const code=fs.readFileSync(new URL("../examples/fitness.cell",import.meta.url),"utf8");
  const {video,cells}=await run(t,[10,10,11],code);
  assert.deepEqual(video,["120","120","132"]);
  const [parent,child]=cells.filter(c=>c.memoizable);
  assert.equal(parent.genotype.length,11);
  assert.equal(child.genotype.length,8);
  assert.equal(child.dreamStats.evolution.variants,3);
  assert.ok(child.genotype.includes("= base, (12)"));
  const {compileKernelCode}=await import("../src/cellc/compile.mjs");
  assert.deepEqual(compileKernelCode(child.genotype.join("; ")+";"),child.genotype);
  const {evolveKernel,improves}=await import("../src/cellc/evolution.mjs");
  const runtime={...parent.runtime,input:[{bytes:80,fifo:[{sealed:true}]}],output:[]};
  const trial=evolveKernel({...parent,runtime});
  assert.equal(trial.report.backlog,80);
  assert.deepEqual(runtime.input[0].fifo,[{sealed:true}]);
  const b={steps:10,cpu:30000,memory:500,fifo:100};
  for (const change of [{memory:501},{fifo:101},{cpu:80000}])
    assert.equal(improves({...b,steps:9,...change},b),false);
});

test("Fitness concorrente conserva i due Kernel, il collegamento tipizzato e una sola emissione",async t=>{
  const code=fs.readFileSync(new URL("../examples/fitness-concorrente.cell",import.meta.url),"utf8");
  const {video,cells}=await run(t,[],code);
  assert.deepEqual(video,["42"]);
  const mother=cells.find(c=>c.name==="Ricevitore");
  const child=cells.find(c=>c.replicaOf===mother.name);
  assert.ok(child);
  const e=mother.dreamStats.evolution;
  assert.ok(e.accepted && e.best.memory<e.baseline.memory);
  assert.deepEqual([e.before,e.after,e.kernels,e.barriers],[16,16,2,10]);
  assert.deepEqual(child.kernelKeys,mother.kernelKeys);
  assert.equal(mother.entanglements.input.filter(b=>b.dynamic).length,1);
  assert.ok(mother.genotype.includes("MUL @x, 6") && mother.genotype.includes("ADD @x, 3"));
  assert.ok(child.genotype.includes("= x, (42)") && child.genotype.includes("= x, (43)"));
  assert.notEqual(child.areas.Dream,mother.areas.Dream);
  const replacement=child.genotype.join("; ").split("; BEGIN KERNEL; ")
    .map(lines=>"{Kernel: "+lines+";}").join("\n");
  const evolved=code.slice(0,code.indexOf("{Kernel:",code.indexOf("[Ricevitore]")))+
    replacement+code.slice(code.indexOf("\n)",code.indexOf("[Ricevitore]")));
  const fresh=await run(t,[],evolved);
  assert.deepEqual(fresh.video,["42"]);
  // The pending second delivery can be routed to the newly available clone.
  const read=(cell,id)=>cell.areas.Dream.find(r=>r.input===id)?.output;
  assert.equal(read(mother,"1"),"42");
  assert.equal(read(child,"1"),"42");
  assert.ok([mother,child].some(c=>read(c,"2")==="43"));
  const receiver=fresh.cells.find(c=>c.name==="Ricevitore");
  assert.equal(read(receiver,"1"),"42");
  assert.equal(read(receiver,"2"),"43");
  assert.ok(!fresh.cells.some(c=>c.replicaOf===mother.name));
});

test("Fitness automatica evita gli effetti di prova e rispetta NOT FITNESS",async t=>{
  const code=fs.readFileSync(new URL("../native/tests/fitness-effects.cell",import.meta.url),"utf8");
  for (const veto of [false,true]) {
    const {cells,video}=await run(t,[10,11,12],veto ? code.replace("READ INPUT n;","NOT FITNESS; READ INPUT n;") : code);
    assert.deepEqual(video,["70","77","84"]);
    const parent=cells.find(c=>c.name==="Calcolo"),child=cells.find(c=>c.replicaOf==="Calcolo");
    assert.ok(parent.genotype.includes("ADD @fattore, 2"));
    assert.equal(child.genotype.includes("ADD @fattore, 2"),veto);
    assert.equal(Boolean(parent.dreamStats.evolution?.accepted),!veto);
  }
  const visible=code.replace("OUTPUT = @n;","DREAM[8] = KERNEL[1]; OUTPUT = @n;");
  const observed=await run(t,[10,11,12],visible);
  assert.deepEqual(observed.video,["70","77","84"]);
  assert.ok(observed.cells.find(c=>c.replicaOf==="Calcolo").genotype.includes("ADD @fattore, 2"));
  const split=code.replace("ADD @fattore, 2;","DREAM[9] = @fattore; ADD @fattore, 2;");
  const {video,cells}=await run(t,[10,11,12],split);
  assert.deepEqual(video,["70","77","84"]);
  const child=cells.find(c=>c.replicaOf==="Calcolo");
  assert.ok(child.genotype.includes("ADD @fattore, 2"));
  assert.equal(child.areas.Dream.find(row=>row.input==="9").output,"5");
});

test("Natural rifiuta input fuori dominio", async t => {
  for (const n of [-1, 2.5, 1001]) await assert.rejects(run(t, [n]), /naturale/);
});
