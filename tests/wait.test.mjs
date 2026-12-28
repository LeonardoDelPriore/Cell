import test from "node:test";
import assert from "node:assert/strict";
import {setImmediate as tick} from "node:timers/promises";
import {compileSource,compileKernelCode} from "../src/cellc/compile.mjs";
import {createCell} from "../src/cellc/cell.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";

async function start(condition, body="OUTPUT = 42;", prefix="") {
  const cells=compileSource(prefix+"[C]({Kernel: WAIT "+condition+"; "+body+" SLEEP;})").map(createCell);
  const outputs=[];
  const {machine,deliver}=prepareExecution({cells},undefined,{
    signal:AbortSignal.timeout(3000),
    trace(e){ if (e.kind==="fifo" && e.cell.name==="C") outputs.push(e.stimulus); }
  });
  const cell=machine.names.get("C");
  const done=deliver(cell,"C",undefined);
  await tick();
  return {cell,machine,done,outputs,state:()=>cell.runtime.kernels[0].state,
    write:(i,value)=>machine.writeMemory(cell,"DREAM["+i+"]",value)};
}

test("WAIT rivaluta entrambi i confronti, senza memorizzare un vero passato",async()=>{
  const p=await start("DREAM[1] == 1 AND DREAM[2] == 2");
  p.write(1,"1");
  p.write(1,"0");
  p.write(2,"2");
  await tick();
  assert.equal(p.state(),"WAITING");
  p.write(1,"1");
  await p.done;
  assert.deepEqual(p.outputs,["42"]);
  for (const set of p.machine.listeners.get(p.cell).values()) assert.equal(set.size,0);
});

test("WAIT osserva anche il lato destro e rispetta parentesi e costanti",async()=>{
  const p=await start("(DREAM[1] == soglia OR DREAM[2] == 7) AND DREAM[3] < DREAM[4]","OUTPUT = 42;","soglia = 5\n");
  p.write(3,"9");
  p.write(4,"8");
  p.write(1,"5");
  await tick();
  assert.equal(p.state(),"WAITING");
  p.write(4,"10");
  await p.done;
  assert.deepEqual(p.outputs,["42"]);
});

test("AND precede OR, gli operatori fra apici sono dati",async()=>{
  const p=await start("'a AND b' == 'a AND b' OR DREAM[1] == 1 AND DREAM[2] == 2");
  await p.done;
  assert.deepEqual(p.outputs,["42"]);
});

test("WAIT AVAILABLE non prenota gli ingressi per il Kernel risvegliato",async()=>{
  const p=await start("AVAILABLE(INPUT[1]) > 0 AND AVAILABLE(INPUT[2]) > 0","OUTPUT = INPUT[1]; OUTPUT = INPUT[2];");
  const {machine:m,cell:c}=p;
  m.enqueue(m.port(c,"INPUT[2]").channel,"20");
  assert.equal(p.state(),"WAITING");
  m.enqueue(m.port(c,"INPUT[1]").channel,"10");
  assert.equal(m.read(c,"INPUT[1]"),"10");
  await p.done;
  assert.deepEqual(p.outputs,[null,"20"]);
});

test("WAIT combina OUTPUT di due cellule diverse",async()=>{
  const p=await start("OUTPUT(A) == 1 AND OUTPUT(B) == 2","OUTPUT = 42;","[A]({Kernel: SLEEP;})\n[B]({Kernel: SLEEP;})\n");
  for (const [name,value] of [["B","2"],["A","1"]]) {
    const channel=p.machine.port(p.cell,"OUTPUT("+name+")").channel;
    channel.last=value;
    p.machine.notify(channel,"OUTPUT");
  }
  await p.done;
  assert.deepEqual(p.outputs,["42"]);
});

test("WAIT rifiuta gruppi incompleti",()=>{
  for (const text of ["DREAM[1] == 1 AND", "(DREAM[1] == 1 OR DREAM[2] == 2", "DREAM[1] == 1 AND ()"])
    assert.throws(()=>compileKernelCode("WAIT "+text+";"));
});
