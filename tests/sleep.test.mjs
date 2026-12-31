import assert from "node:assert/strict";
import test from "node:test";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell} from "../src/cellc/cell.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";

function setup(body, policy) {
  const cell = createCell(compileSource("[A]({Kernel: " + body + "})")[0]);
  const outputs = [], states = [];
  const {deliver,machine} = prepareExecution({cells:[cell]},undefined,{
    machine:{policy},signal:AbortSignal.timeout(2000),
    trace(e) {
      if (e.kind === "fifo") outputs.push(e.stimulus);
      if (e.kind === "state") states.push(e.stimulus);
    },
  });
  return {cell,outputs,states,machine,send:value => deliver(cell,"A",value)};
}

test("KERNELID nei controlli identifica il Kernel chiamante", async ()=>{
  const {send,outputs,cell}=setup(`
    SLEEP;
  }{Kernel:
    WAIT STATE(KERNEL[1]) == SLEEP;
    IF STATE(KERNEL[KERNELID]) == RUNNING : OUTPUT = KERNELID;
    SLEEP KERNEL[KERNELID];
    OUTPUT = 99;
  `);
  await send(null);
  assert.deepEqual(outputs,["2"]);
  assert.equal(cell.runtime.kernels[1].state,"SLEEP");
});

test("NULL occupa un posto, senza dominio o anomalie, anche in uscita", async () => {
  const {cell,outputs,send} = setup(`
    WAIT AVAILABLE(INPUT) > 0;
    OUTPUT = AVAILABLE(INPUT[1]);
    INPUT;
    IF DOMAIN(SIGNAL) == NULL : OUTPUT = 7;
    IF ANOMALY(SIGNAL) == NULL : OUTPUT = 8;
    OUTPUT = AVAILABLE(INPUT);
    OUTPUT[2] = NULL;
    OUTPUT = AVAILABLE(OUTPUT[2]);
  `);
  await send(null);
  assert.deepEqual(outputs,["1","7","8","0",null,"1"]);
  assert.deepEqual(cell.runtime.output[1].fifo,[null]);
});

test("WAIT AVAILABLE osserva la FIFO senza estrarre il NULL arrivato", async () => {
  const {cell,outputs,send} = setup("WAIT AVAILABLE(INPUT) > 0; OUTPUT = INPUT;");
  const waiting = send(undefined);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cell.runtime.kernels[0].state,"WAITING");
  await send(null);
  await waiting;
  assert.deepEqual(outputs,[null]);
});

test("SLEEP termina il ciclo e libera il libro, preservando Dream e FIFO", async () => {
  const {cell,outputs,send} = setup("IF INPUT == 8 : OUTPUT = FOR POSITION; IF SIGNAL == 8 : OUTPUT = DREAM[0][1]; DREAM[0][1] = SIGNAL; FOR DREAM[0]; SLEEP; OUTPUT = 99;");
  await send("7");
  assert.equal(cell.runtime.kernels[0].state,"SLEEP");
  assert.equal(cell.runtime.state,"SLEEP");
  assert.deepEqual(outputs,[]);
  await send("8");
  assert.equal(cell.runtime.state,"SLEEP");
  assert.deepEqual(outputs,[null,"7"]);
  assert.equal(cell.runtime.input[0].fifo.length,0);
});

test("una FIFO con dati impedisce il riposo dell'intera cellula", async () => {
  const {cell,send} = setup("SLEEP; OUTPUT = INPUT;");
  await send("8");
  assert.equal(cell.runtime.state,"RUNNING");
  assert.equal(cell.runtime.kernels[0].state,"SLEEP");
  assert.deepEqual(cell.runtime.input[0].fifo,["8"]);
});

test("SLEEP in fondo al ciclo riparte dalla prima istruzione", async () => {
  const {send,outputs} = setup("OUTPUT = INPUT; SLEEP;");
  await send("4");
  await send("5");
  assert.deepEqual(outputs,["4","5"]);
});

test("WAKE riprende il Kernel sospeso senza estrarre un ingresso", async () => {
  const {send,outputs,cell} = setup("ADD DREAM[1], 1; IF DREAM[1] == 1 : SLEEP; OUTPUT = 42;}{Kernel: WAIT STATE(KERNEL[1]) == SLEEP; WAKE KERNEL[1];");
  await send("9");
  assert.deepEqual(outputs,["42"]);
  assert.deepEqual(cell.runtime.input[0].fifo,["9"]);
  assert.equal(cell.runtime.input[0].last,null);
});

test("SLEEP mirato e WAKE non duplicano un ciclo già in coda", async () => {
  const {send,outputs} = setup("SLEEP KERNEL[2]; WAKE KERNEL[2];}{Kernel: OUTPUT = INPUT;");
  await send("10");
  assert.deepEqual(outputs,["10"]);
});

for (const pause of ["DELAY 60000","WAIT DREAM[3] == 1"]) {
  test("SLEEP interrompe " + pause + " e WAKE immediato riparte dal principio", async () => {
    const ready = pause.startsWith("WAIT") ? "STATE(KERNEL[2]) == WAITING" : "DREAM[1] == 10";
    const {cell,send,outputs,machine} = setup(`
      WAIT ${ready};
      SLEEP KERNEL[2];
      IF STATE(KERNEL[2]) == SLEEP : OUTPUT = DREAM[1];
      WAKE KERNEL[2];
      DREAM[3] = 1;
      SLEEP;
    }{Kernel:
      ADD DREAM[2], 1;
      IF DREAM[2] == 2 : OUTPUT = FOR POSITION;
      IF DREAM[2] == 2 : SLEEP;
      DREAM[1] = 10;
      FOR DREAM[1];
      ${pause};
      DREAM[1] = 20;
      OUTPUT = 99;
    `);
    await send(null);
    assert.deepEqual(outputs,["10",null]);
    assert.equal(machine.read(cell,"DREAM[1]"),"10");
    assert.equal(machine.read(cell,"DREAM[2]"),"2");
    assert.equal(cell.runtime.kernels[1].state,"SLEEP");
  });
}

test("dopo SLEEP durante WAIT il vecchio evento non risveglia il Kernel",async ()=>{
  const {send,outputs,cell} = setup(`
    INPUT;
    IF SIGNAL == 2 : SLEEP;
    WAIT STATE(KERNEL[2]) == WAITING;
    SLEEP KERNEL[2];
    DREAM[0] = 1;
    SLEEP;
  }{Kernel:
    ADD DREAM[1], 1;
    IF DREAM[1] == 2 : OUTPUT = 42;
    IF DREAM[1] == 2 : SLEEP;
    WAIT DREAM[0] == 1;
    OUTPUT = 99;
  `);
  await send("1");
  assert.equal(cell.runtime.kernels[1].state,"SLEEP");
  assert.deepEqual(outputs,[]);
  await send("2");
  assert.deepEqual(outputs,["42"]);
});

test("WAKE annulla WAIT, riparte da capo e libera il libro", async () => {
  const {send,outputs} = setup("ADD DREAM[1], 1; IF DREAM[1] == 2 : OUTPUT = FOR POSITION; IF DREAM[1] == 2 : SLEEP; FOR DREAM[1]; WAIT DREAM[0] == 1; OUTPUT = 7;}{Kernel: WAIT STATE(KERNEL[1]) == WAITING; WAKE KERNEL[1]; DREAM[0] = 1;");
  await send(null);
  assert.deepEqual(outputs,[null]);
});

test("la politica di Machine propone SLEEP e il prossimo stimolo riattiva la cellula", async () => {
  const policy = () => ({transition:"SLEEP"});
  const {cell,send,outputs,states,machine} = setup("OUTPUT = INPUT;",policy);
  await send("11");
  assert.equal(cell.runtime.state,"SLEEP");
  await send("12");
  assert.deepEqual(outputs,["11","12"]);
  assert.deepEqual(states,["RUNNING","NEXT SLEEP","SLEEP","RUNNING","NEXT SLEEP","SLEEP"]);
  assert.equal(machine.read(cell,"STORED"),null);
  const veto = setup("IF NEXT STATE == SLEEP : NOT SLEEP; OUTPUT = INPUT;",policy);
  await veto.send("5");
  assert.equal(veto.cell.runtime.state,"RUNNING");
  assert.deepEqual(veto.states,["RUNNING","NEXT SLEEP"]);
  await veto.send("6");
  assert.deepEqual(veto.states,["RUNNING","NEXT SLEEP"]);
  assert.deepEqual(veto.outputs,["5","6"]);
  const direct=setup("NOT SLEEP; OUTPUT = INPUT;",policy);
  await direct.send("7");
  assert.deepEqual(direct.states,["RUNNING"]);
  assert.deepEqual(direct.cell.runtime.disabled,["SLEEP"]);
});
