import test from "node:test";
import assert from "node:assert/strict";
import {serialize} from "node:v8";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell} from "../src/cellc/cell.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";
import {display} from "../src/cellc/numbers.mjs";

async function execute(body,input=null) {
  const cell = createCell(compileSource("[A]({Kernel: "+body+"})")[0]);
  const outputs = [];
  const {deliver,machine} = prepareExecution({cells:[cell]},undefined,{
    signal:AbortSignal.timeout(6000),
    trace(e) { if (e.kind === "fifo") outputs.push(display(e.stimulus)); }
  });
  await deliver(cell,"A",input);
  return {outputs,cell,machine};
}

test("CLEAR crea NULL senza dominio, DELETE rimuove chiave e figli",async()=>{
  const {outputs} = await execute(`
    CLEAR DREAM[nuovo]; OUTPUT = EXISTS(DREAM[nuovo]);
    DREAM[nuovo][BYTE(1)] = 9; DREAM[nuovo][1] = 8;
    DELETE DREAM[nuovo][BYTE(1)]; OUTPUT = EXISTS(DREAM[nuovo][BYTE(1)]);
    OUTPUT = DREAM[nuovo][1]; CLEAR DREAM[nuovo]; OUTPUT = EXISTS(DREAM[nuovo][1]);
    OUTPUT = DOMAIN(DREAM[nuovo]); OUTPUT = ANOMALY(DREAM[nuovo]);
    DELETE DREAM[nuovo]; DELETE DREAM[nuovo]; OUTPUT = EXISTS(DREAM[nuovo]);
  `);
  assert.deepEqual(outputs,["TRUE","FALSE","8","FALSE",null,null,"FALSE"]);
});

test("DELETE e CLEAR attraverso un libro con selezione stabile",async()=>{
  const {outputs} = await execute(`
    DREAM[1] = INPUT; FOR DREAM[1]; CLEAR FOR VALUE;
    OUTPUT = EXISTS(FOR VALUE); DELETE FOR VALUE;
    OUTPUT = FOR KEY; OUTPUT = EXISTS(FOR VALUE); OUTPUT = FOR COUNT;
    FOR NEXT; OUTPUT = FOR VALUE; FOR DREAM[1]; OUTPUT = FOR COUNT;
  `,[1,2]);
  assert.deepEqual(outputs,["TRUE","0","FALSE","2",2,"1"]);
});

test("SWAP scambia rami, sposta NULL e pubblica le due scritture insieme",async()=>{
  const {outputs} = await execute(`
    WAIT EXISTS(DREAM[3]) == TRUE; OUTPUT = EXISTS(DREAM[1]); OUTPUT = DREAM[3][2];
  }{Kernel:
    DREAM[1][1] = BYTE(12); CLEAR DREAM[1][2];
    SWAP DREAM[1][1], DREAM[1][2]; SWAP DREAM[1][1], DREAM[1][4];
    SWAP DREAM[1], DREAM[3];
  `);
  assert.deepEqual(outputs,["FALSE","12"]);
});

test("SWAP verso chiave mancante conserva NULL e lascia intatti i rami sovrapposti",async()=>{
  const {outputs} = await execute(`
    CLEAR DREAM[0][1]; SWAP DREAM[0][1], DREAM[0][2];
    SWAP DREAM[0], DREAM[0][2];
    OUTPUT = EXISTS(DREAM[0][1]); OUTPUT = EXISTS(DREAM[0][2]); OUTPUT = DREAM[0][2];
  `);
  assert.deepEqual(outputs,["FALSE","TRUE",null]);
});

test("MERGE ricorsivo preserva precedenza, domini e storia anche in FIFO",async()=>{
  const {outputs,machine,cell} = await execute(`
    DREAM[1][1][1] = 10; DREAM[1][2] = NULL; DREAM[1][3] = BYTE(500);
    DREAM[1][4][1] = 40; DREAM[1][5] = 50;
    DREAM[2][1][1] = 100; DREAM[2][1][2] = 20; DREAM[2][2] = 30;
    DREAM[2][3][1] = 31; DREAM[2][4] = 44; DREAM[2][5][1] = 51;
    MERGE DREAM[1], DREAM[2]; MERGE DREAM[1], DREAM[2];
    OUTPUT = DREAM[1]; FOR DREAM[1]; OUTPUT = FOR COUNT;
    DREAM[1][3][1] = 32; OUTPUT = DREAM[2][3][1];
    OUTPUT = ANOMALY(DREAM[1])[1][previous]; CLEAR ANOMALY(DREAM[1]);
    OUTPUT = ANOMALY(DREAM[1]); OUTPUT = DREAM[1][3][1];
  `);
  assert.deepEqual(outputs.slice(1),["5","31","50",null,"32"]);
  const packet = machine.dequeue(cell.runtime.output[0]);
  machine.writeMemory(cell,["9"],packet);
  assert.deepEqual(["1][1","1][2","2","3][1","4][1","5][1"].map(k=>machine.read(cell,"DREAM[9]["+k+"]")),
    ["10","20",null,"31","40","51"]);
  const stack = machine.read(cell,"ANOMALY(DREAM[9])");
  assert.equal(Object.keys(stack).length,2);
  assert.deepEqual(stack[2].path,["3"]);
  assert.deepEqual(stack[2].previous,{type:"cell-number",domain:"BYTE",value:"244"});
});

test("SIZE include dominio, chiavi e anomalie e non consuma SIGNAL",async()=>{
  const {outputs} = await execute(`
    INPUT; OUTPUT = SIZE(SIGNAL); OUTPUT = SIGNAL;
    DIV DREAM[0][1], 12, 0; FOR DREAM[0]; OUTPUT = SIZE(FOR VALUE);
    OUTPUT = SIZE(DREAM[0]); CLEAR ANOMALY(FOR VALUE); OUTPUT = SIZE(FOR VALUE);
    OUTPUT = SIZE(DREAM[99]); CLEAR DREAM[99]; OUTPUT = SIZE(DREAM[99]);
    OUTPUT = SIZE(BYTE(12));
  `,"12");
  assert.equal(outputs[0],String(serialize("12").length));
  assert.equal(outputs[1],"12");
  assert.ok(+outputs[3] > +outputs[2] && +outputs[2] > +outputs[4]);
  assert.equal(outputs[5],"0");
  assert.ok(+outputs[6] > 0 && +outputs[7] > +outputs[4]);
});

test("le primitive di modifica rifiutano destinazioni di sola lettura",()=>{
  for (const line of ["DELETE SIGNAL","CLEAR FOR KEY","SWAP INPUT, DREAM[1]","MERGE DREAM[0], OUTPUT"])
    assert.throws(()=>compileSource("[A]({Kernel: "+line+";})"),/non ammessa/);
});
