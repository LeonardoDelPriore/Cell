import {executableCode,codeValue} from "../src/cellc/cell1.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {runProgram,prepareExecution} from "../src/cellc/run.mjs";
import {createCell,SUPPRESS_OUTPUT} from "../src/cellc/cell.mjs";
import {compileSource,compileKernelCode} from "../src/cellc/compile.mjs";
import {STATES} from "../src/cellc/machine.mjs";
import {Bridge} from "../src/cellc/bridge.mjs";

async function run(t, body, data = {type:"RNA",code:"OUTPUT = 42; SLEEP;"}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cell-rna-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const events = [];
  const result = await runProgram(`
[A]({Kernel: OUTPUT = ${JSON.stringify(data)}; SLEEP;})
[B](${body})
[C]({Kernel: OUTPUT = INPUT; SLEEP;})
[R](1..n) = (A),(B),(C)
= [R]`,dir,undefined,{signal:AbortSignal.timeout(2000),trace:e=>events.push(e)});
  return {cell:result.machine.names.get("B"),machine:result.machine,events,
    outputs:events.filter(e=>e.kind==="fifo" && e.cell.name==="C").map(e=>e.stimulus)};
}

test("una struttura occupa un solo posto e si legge da Dream e SIGNAL", async t => {
  const data = {nota:{hz:440},righe:[[11,12]],testo:"}; {"};
  const {cell,outputs} = await run(t,"{Kernel: DREAM[nota] = INPUT; OUTPUT = DREAM[nota][nota][hz]; OUTPUT = SIGNAL[1][righe][0][1]; SLEEP;}", data);
  assert.deepEqual(outputs,[440,12]);
  assert.deepEqual(cell.runtime.input[0].last,data);
  assert.equal(cell.runtime.input[0].fifo.length,0);
});

test("l'operatore tra cellule =>+ non è un'istruzione del Kernel", () => {
  for (const operand of ["SIGNAL", "SIGNAL[1][code]"]) {
    const body = "INPUT; KERNEL =>+ " + operand + ";";
    assert.throws(() => compileSource("[A]({Kernel: " + body + "})"), /istruzione non ammessa/);
    assert.throws(() => compileKernelCode(body), /istruzione non ammessa/);
  }
});

test("RNA accettato da un Kernel sostituisce il codice senza clonare lo stato", async t => {
  const {outputs,cell,machine} = await run(t,"{Kernel: INPUT; IF SIGNAL[1][type] == RNA : KERNEL[2] = SIGNAL[1][code]; SLEEP;}{Kernel: SLEEP;}");
  assert.deepEqual(outputs,["42"]);
  assert.equal(cell.kernels.length,2);
  assert.equal(machine.read(cell,"STATE(KERNEL[2])"),STATES.SLEEP);
  assert.equal(machine.read(cell,"PREVIOUS STATE(KERNEL[2])"),STATES.RUNNING);
  assert.equal(machine.read(cell,"NEXT STATE(KERNEL[2])"),STATES.RUNNING);
  assert.deepEqual(machine.read(cell,"RNA(KERNEL[2])"),{type:"RNA",code:codeValue({type:"cell-code",code:"OUTPUT = 42; SLEEP;"})});
});

test("dati rifiutati dal ricevente non modificano il codice", async t => {
  const {outputs,cell} = await run(t,"{Kernel: INPUT; IF SIGNAL[1][type] == RNA : KERNEL[1] = SIGNAL[1][code]; SLEEP;}",{type:"altro",code:"OUTPUT = 42; SLEEP;"});
  assert.equal(cell.kernels.length,1);
  assert.deepEqual(outputs,[]);
});

test("sostituzione a caldo interrompe DELAY e conserva il Dream", async t => {
  const {outputs,cell} = await run(t,"{Kernel: INPUT; WAIT STATE(KERNEL[2]) == RUNNING; KERNEL[2] = SIGNAL[1][code]; SLEEP;}{Kernel: DREAM[1] = 77; DELAY 60000; OUTPUT = 99; SLEEP;}");
  assert.deepEqual(outputs,["42"]);
  assert.equal(cell.areas.Dream.find(r=>r.input==="1").output,"77");
  assert.equal(cell.kernels.length,2);
});

test("sostituzione dopo SLEEP e sostituzione del proprio Kernel", async t => {
  const result = await run(t,"{Kernel: INPUT; WAIT STATE(KERNEL[2]) == SLEEP; KERNEL[2] = SIGNAL[1][code]; SLEEP;}{Kernel: DELAY 5; OUTPUT = 7; SLEEP;}");
  assert.deepEqual(result.outputs,["7","42"]);
  const self = await run(t,"{Kernel: INPUT; KERNEL[1] = SIGNAL[1][code]; OUTPUT = 99; SLEEP;}");
  assert.deepEqual(self.outputs,["42"]);
});

test("WAIT INPUT consuma, WAIT SIGNAL osserva, la lettura a vuoto cancella la cache", async () => {
  const cell = createCell(compileSource("[A]({Kernel: WAIT INPUT[2] != NULL; OUTPUT = SIGNAL[2]; SLEEP;}{Kernel: WAIT SIGNAL[2] != NULL; OUTPUT = SIGNAL[2]; SLEEP;})")[0]);
  const {machine,deliver} = prepareExecution({cells:[cell]},undefined,{signal:AbortSignal.timeout(2000)});
  cell.entanglements.input.push({}, {});
  const first = deliver(cell,"A",null);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(cell.runtime.kernels.map(k=>k.state),["WAITING","WAITING"]);
  assert.equal(await deliver(cell,"A","88",[],"A",cell.entanglements.input[1]),SUPPRESS_OUTPUT);
  const result = await first;
  assert.deepEqual(result.branches.map(b=>b.output),["88","88"]);
  assert.equal(machine.read(cell,"INPUT[2]"),null);
  assert.equal(machine.read(cell,"SIGNAL[2]"),null);
});

test("WAIT sul Dream riprende alla scrittura di un altro Kernel", async t => {
  const {outputs} = await run(t,"{Kernel: WAIT DREAM[pronto] == 1; OUTPUT = 8; SLEEP;}{Kernel: DELAY 5; DREAM[pronto] = 1; SLEEP;}");
  assert.deepEqual(outputs,["8"]);
});

test("il Kernel sospeso lascia propagare lo stimolo di un altro Kernel", async t => {
  const {outputs} = await run(t,"{Kernel: WAIT OUTPUT(C) == 7; OUTPUT = 9; SLEEP;}{Kernel: OUTPUT = 7; SLEEP;}");
  assert.deepEqual(outputs,["7","9"]);
});

test("l'RNA generato dal mittente include solo codice e tipo", async t => {
  const {outputs} = await run(t,"{Kernel: OUTPUT = RNA(KERNEL[2]); SLEEP;}{Kernel: OUTPUT = NULL; SLEEP;}");
  assert.deepEqual(outputs.filter(x=>x !== null),[{type:"RNA",code:codeValue({type:"cell-code",code:"OUTPUT = NULL; SLEEP;"})}]);
  assert.ok(outputs.includes(null));
});

test("WAIT sul secondo carattere non blocca il dispositivo", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cell-wait-"));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const events = [];
  await runProgram(`
[A]({Kernel: INPUT; WAIT INPUT != NULL; OUTPUT = SIGNAL; SLEEP;})
[T](1..n) = (KEYBOARD),(A)`,dir,undefined,{
    events:[{type:"KEYBOARD",value:"ab"}],signal:AbortSignal.timeout(2000),
    trace(e){ if(e.kind === "fifo" && e.cell.name==="A") events.push(e.stimulus); }
  });
  assert.deepEqual(events,["b"]);
});

test("il codice passa tra cellule, resta nel Dream e crea chiavi distinte", async () => {
  const cells = compileSource("[A]({Kernel: OUTPUT = KERNEL[1];})\n[B]({Kernel: INPUT; DREAM[0] = SIGNAL; IF DOMAIN(DREAM[0]) == CELL_CODE : KERNEL[BYTE(1)] = DREAM[0];})").map(record=>createCell(record));
  const [a,b] = cells;
  const {machine,deliver} = prepareExecution({cells});
  const code = machine.read(a,"KERNEL[1]");
  assert.equal(machine.read(a,"DOMAIN(KERNEL[1])"),"CELL_CODE");
  assert.equal(machine.read(b,"KERNEL[BYTE(1)]"),null);
  const first = {type:"cell-code",code:"OUTPUT = KERNELID;"};
  await deliver(b,"B",first);
  assert.equal(b.kernels.length,2);
  assert.deepEqual(machine.read(b,"OUTPUT"),machine.read(b,"BYTE(1)"));
  assert.deepEqual(executableCode(machine.read(b,"KERNEL[BYTE(1)]")),first);
  assert.equal(machine.read(b,"STATE(KERNEL[BYTE(1)])"),STATES.SLEEP);
  assert.equal(machine.read(b,"KERNEL[2]"),null);
  assert.deepEqual(machine.read(b,"SIGNAL"),first);
  assert.deepEqual(machine.read(b,"DREAM[0]"),first);
  assert.equal(code.domain,6);
  assert.equal(executableCode(code).code,"OUTPUT = KERNEL[1];");
});

test("il bridge consegna codice Cell e la replica crea un Kernel a chiave sparsa", async t => {
  const bridge = new Bridge();
  t.after(() => bridge.close());
  bridge.spawn("M2");
  const [a,b] = compileSource("[A]({Kernel: OUTPUT = KERNELID;})\n[B]({Kernel: INPUT; IF DOMAIN(SIGNAL) == CELL_CODE : KERNEL[9999999] = SIGNAL;})").map(record=>createCell(record));
  const {machine} = prepareExecution({cells:[a,b]});
  const signal = AbortSignal.timeout(5000);
  b.runtime.machine = "M2";
  await bridge.install("M2",b,signal);
  const code = machine.read(a,"KERNEL[1]");
  const result = await bridge.deliver(b,0,code,signal);
  assert.deepEqual(result.outputs,["9999999"]);
  assert.deepEqual(result.input[0].last,code);
  assert.equal(b.kernels.length,1);
});

test("il bridge trasporta un RNA e l'innesto resta nella replica", async t => {
  const bridge = new Bridge();
  t.after(() => bridge.close());
  bridge.spawn("M2","123456");
  const cell = createCell(compileSource("[A]({Kernel: INPUT; IF SIGNAL[1][type] == RNA : KERNEL[1] = SIGNAL[1][code];})")[0]);
  const {machine} = prepareExecution({cells:[cell]});
  const signal = AbortSignal.timeout(5000);
  cell.runtime.machine = "M2";
  await bridge.install("M2",cell,signal);
  const message = {type:"RNA",code:"OUTPUT = 44;"};
  const result = await bridge.deliver(cell,0,message,signal);
  assert.deepEqual(result.outputs,["44"]);
  assert.deepEqual(result.input[0].last,message);
  assert.deepEqual((await bridge.deliver(cell,0,"nuovo",signal)).outputs,["44"]);
  assert.equal(machine.read(cell,"STATE(KERNEL[1])"),STATES.BIRTH);
});

test("un RNA invalido non sostituisce il Kernel e non può dichiarare un device", async () => {
  const cell = createCell(compileSource("[A]({Kernel: INPUT; KERNEL[1] = SIGNAL[1][code];})")[0]);
  const initial = cell.genotype.slice();
  const {deliver} = prepareExecution({cells:[cell]});
  await assert.rejects(deliver(cell,"A",{type:"RNA",code:"DEVICE AUDIO;"}),/non ammessa/);
  assert.deepEqual(cell.genotype,initial);
});

test("stati e SIGNAL sono di sola lettura", () => {
  for (const target of ["SIGNAL[1]","STATE(KERNEL[1])","KERNEL[1][STATE]","PREVIOUS STATE(KERNEL[1])"]) {
    assert.throws(() => compileSource("[A]({Kernel: "+target+" = 1;})"), /non ammessa/);
  }
});
