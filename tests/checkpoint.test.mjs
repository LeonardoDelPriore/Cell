import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { setImmediate } from "node:timers/promises";
import { createCell } from "../src/cellc/cell.mjs";
import { prepareExecution, restoreExecution } from "../src/cellc/run.mjs";
import { readState, writeState } from "../src/cellc/checkpoint.mjs";

const copy = value=>JSON.parse(JSON.stringify(value));
const collect = values=>event=>{ if (event.kind==="fifo") values.push(event.stimulus); };

test("AGE avanza in SLEEP, si ferma nel gelo e le FIFO viaggiano nei due formati",async t=>{
  let now = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cell-age-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cell = createCell({name:"A",opcode:["OUTPUT = INPUT","SLEEP"]});
  const execution = prepareExecution({cells:[cell]},undefined,{machine:{clock:()=>now}});
  await execution.deliver(cell,"A","10");
  now = 360;
  await execution.freeze();
  now = 10000;
  for (const v of ["12",null,"67"]) await execution.deliver(cell,"A",v);
  assert.equal(execution.machine.age(cell),360);
  for (const ext of ["json","bin"]) {
    const file = path.join(dir,"example."+ext);
    writeState(file,execution.snapshot());
    const values = [];
    const restored = restoreExecution(readState(file),{machine:{id:"NEW",clock:()=>now},trace:collect(values)});
    const a = restored.machine.names.get("A");
    assert.equal(restored.machine.age(a),360);
    assert.deepEqual(restored.machine.fifoData(a.runtime.input[0]),["12",null,"67"]);
    restored.thaw();
    await restored.drain();
    assert.deepEqual(values,["12",null,"67"]);
    now+=25;
    assert.equal(restored.machine.age(a),385);
  }
});

test("DELAY salva solo il residuo e conserva registri e Dream",async()=>{
  let now = 0;
  const cell = createCell({name:"A",opcode:["READ INPUT x","ADD DREAM[0], 1","DELAY 10000","OUTPUT = @x","OUTPUT = DREAM[0]","SLEEP"]});
  const execution = prepareExecution({cells:[cell]},undefined,{machine:{clock:()=>now}});
  const job = execution.deliver(cell,"A","37");
  await setImmediate();
  now = 3000;
  const state = await execution.freeze();
  await job;
  const values = [];
  const restored = restoreExecution(copy(state),{trace:collect(values),
    instruction:step=>{if(step.function==="DELAY") values.push(Number(step.time));}});
  restored.thaw();
  await restored.drain();
  assert.deepEqual(values,[7000,"37","1"]);
});

test("WAIT riprende dalla condizione dopo un riavvio",{timeout:3000},async()=>{
  const cell = createCell({name:"A",opcode:["ADD DREAM[0], 1","WAIT DREAM[2] == 1","OUTPUT = DREAM[0]","SLEEP"]});
  const execution = prepareExecution({cells:[cell]});
  const job = execution.deliver(cell,"A",null);
  await setImmediate();
  const state = await execution.freeze();
  await job;
  const values = [];
  const restored = restoreExecution(copy(state),{trace:collect(values)});
  restored.thaw();
  await setImmediate();
  assert.deepEqual(values,[]);
  restored.machine.writeMemory(restored.machine.names.get("A"),"DREAM[2]","1");
  await restored.drain();
  assert.deepEqual(values,["1"]);
});

test("un nuovo legame abbandona entrambe le vecchie code e conserva il Dream",async()=>{
  const [a,b,c] = ["A","B","C"].map(name=>createCell({name,opcode:["SLEEP"]}));
  const ex = prepareExecution({cells:[a,b,c]});
  const m = ex.machine;
  m.rewire(a,"ADDRESS(OUTPUT[1])",b.runtime.address);
  m.rewire(b,"ADDRESS(OUTPUT[1])",c.runtime.address);
  m.enqueue(a.runtime.output[0],"10",a,"OUTPUT");
  m.enqueue(b.runtime.input[0],"20",b,"INPUT");
  m.enqueue(c.runtime.input[0],"30",c,"INPUT");
  m.writeMemory(b,"DREAM[0]","20");
  b.placeCells=[c];
  const state = await ex.freeze("B",{detach:true});
  assert.equal(state.cells.length,2);
  assert.equal(state.cells[0].reconnect.length,1);
  assert.deepEqual(m.fifoData(a.runtime.output[0]),[]);
  ex.thaw("B");
  assert.equal(b.entanglements.input[0].from,a);
  assert.deepEqual(m.fifoData(b.runtime.input[0]),[]);
  assert.deepEqual(m.fifoData(c.runtime.input[0]),["30"]);
  assert.equal(b.areas.Dream[0].output,"20");
});

test("il congelamento interrompe l'attesa di spazio senza perdere OUTPUT",{timeout:3000},async()=>{
  const cell = createCell({name:"A",opcode:["ADD DREAM[0], 1","OUTPUT = DREAM[0]"]});
  const execution = prepareExecution({cells:[cell]},undefined,{autonomous:true,machine:{fifoLimitBytes:1}});
  await setImmediate();
  await setImmediate();
  assert.equal(cell.runtime.output[0].pressure,true);
  const state = await execution.freeze();
  await execution.drain();
  assert.deepEqual(state.cells[0].runtime.output[0].fifo,["1"]);
  const restored = restoreExecution(copy(state),{machine:{fifoLimitBytes:1}});
  const a = restored.machine.names.get("A");
  restored.thaw();
  await setImmediate();
  assert.equal(restored.machine.dequeue(a.runtime.output[0]),"1");
  await setImmediate();
  const next = await restored.freeze();
  await restored.drain();
  assert.deepEqual(next.cells[0].runtime.output[0].fifo,["2"]);
});

test("trasferimento con rimappatura del mittente e una nuova FIFO",async()=>{
  const [a,b] = ["A","B"].map(name=>createCell({name,opcode:["OUTPUT = INPUT","SLEEP"]}));
  const ex = prepareExecution({cells:[a,b]});
  ex.machine.rewire(a,"ADDRESS(OUTPUT[1])",b.runtime.address);
  ex.machine.enqueue(b.runtime.input[0],"10",b,"INPUT");
  const state = await ex.freeze("B",{detach:true});
  const restored = restoreExecution(copy(state),{machine:{id:"Other"}});
  const sender = createCell({name:"Sender",opcode:["OUTPUT = INPUT","SLEEP"]});
  restored.machine.open(sender);
  const receiver = restored.machine.names.get("B");
  restored.thaw("B",{[a.runtime.address]:sender.runtime.address});
  assert.equal(receiver.entanglements.input[0].from,sender);
  assert.deepEqual(restored.machine.fifoData(receiver.runtime.input[0]),[]);
  await restored.deliver(sender,"Sender","25");
  await restored.drain();
  assert.deepEqual(restored.machine.fifoData(receiver.runtime.output[0]),["25"]);
});
