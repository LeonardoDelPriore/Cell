import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {stream,numericConstant} from "../src/cellc/numbers.mjs";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell,openThreads} from "../src/cellc/cell.mjs";
import {prepareExecution,restoreExecution} from "../src/cellc/run.mjs";

function setup(body,options={},autonomous=false) {
  const cells=openThreads(compileSource("[A]({Kernel: "+body+"})").map(createCell));
  const ex=prepareExecution({cells},undefined,{machine:{idleApoptosisMs:0,...options},
    autonomous,signal:AbortSignal.timeout(3000)});
  const cell=cells[0];
  return {...ex,cells,cell,send:(value,owner=cell)=>ex.deliver(owner,"A",value,[],undefined,undefined,true)};
}

test("CLONE legge una sola volta e conserva il dominio dello stimolo",async()=>{
  const p=setup("IF 0 == 1 : CLONE INPUT; CLONE INPUT; DREAM[1] = SIGNAL; DREAM[2] = INPUT; SLEEP;",{id:"2"});
  const channel=p.machine.port(p.cell,"INPUT").channel;
  p.machine.enqueue(channel,stream("2"),p.cell,"INPUT");
  await p.send("42");
  assert.deepEqual(p.machine.read(p.cell,"DREAM[1]"),stream("2"));
  assert.equal(p.machine.read(p.cell,"DREAM[2]"),"42");
  assert.equal(p.cells.length,2);
  for(const value of ["2",numericConstant("BYTE(2)"),numericConstant("CHAR(50)"),null,{"1":"2"}]){
    const q=setup("CLONE INPUT; SLEEP;",{id:"2"});
    await q.send(value);
    assert.deepEqual(q.machine.read(q.cell,"SIGNAL"),value);
    assert.equal(q.cells.length,1);
  }
});

test("CLONE risolve un blocco Unicode da letterale, Dream e SIGNAL",async()=>{
  for(const cmd of ["CLONE '🌍2'","DREAM[1] = INPUT; CLONE DREAM[1]","INPUT; CLONE SIGNAL"]){
    const p=setup(cmd+"; SLEEP;",{id:"🌍2"});
    await p.send(stream("🌍2"));
    assert.equal(p.cells.length,2,cmd);
  }
});

test("NOT eseguito una volta sopravvive a SLEEP, risveglio e checkpoint",async()=>{
  const policy=({cell})=>cell.runtime.deliveries>1 && {transition:"CLONING"};
  const p=setup("IF STATE == BIRTH : NOT CLONE; INPUT; SLEEP;",{policy});
  await p.send("1");
  assert.deepEqual(p.cell.runtime.disabled,["CLONING"]);
  const snapshot=JSON.parse(JSON.stringify(await p.freeze()));
  const restored=restoreExecution(snapshot,{autonomous:false,machine:{policy}});
  restored.thaw();
  const a=restored.machine.names.get("A");
  await restored.deliver(a,"A","2");
  assert.equal(restored.machine.groups.get(a.runtime.origin).length,1);
  assert.deepEqual(a.runtime.disabled,["CLONING"]);
});

test("NOT condizionale non eseguito lascia libera la politica, NEXT la blocca",async()=>{
  const policy=()=>({transition:"CLONING"});
  const p=setup("IF INPUT == 1 : NOT CLONE;",{policy});
  await p.send("0");
  assert.equal(p.cells.length,2);
  const q=setup("IF NEXT STATE == CLONING : NOT CLONE;",{policy});
  await q.send("0");
  assert.equal(q.cells.length,1);
  assert.deepEqual(q.cell.runtime.disabled,["CLONING"]);
});

test("CLONE esplicito, figlia senza direttive attive fino alla prima esecuzione",async()=>{
  const p=setup("NOT CLONE; IF INPUT == 5 : CLONE; SLEEP;");
  await p.send("5");
  const child=p.cells[1];
  assert.equal(child.runtime.state,"BIRTH");
  assert.deepEqual(child.runtime.disabled,[]);
  await p.send("6",child);
  assert.deepEqual(child.runtime.disabled,["CLONING"]);
  assert.notEqual(child.runtime.disabled,p.cell.runtime.disabled);
});

test("FITNESS può togliere NOT dalla figlia senza modificare la madre",async()=>{
  const p=setup("NOT CLONE; NOT FITNESS; IF INPUT == 1 : FITNESS; SLEEP;",{
    mutateKernel:({code})=>code.replace("NOT CLONE;",""),
    policy:({cell})=>cell.replicaOf && {transition:"CLONING"}
  });
  await p.send("1");
  const child=p.cells[1];
  assert.ok(p.cell.genotype.includes("NOT CLONE"));
  assert.ok(!child.genotype.includes("NOT CLONE"));
  await p.send("2",child);
  assert.deepEqual(p.cell.runtime.disabled,["CLONING","FITNESS"]);
  assert.deepEqual(child.runtime.disabled,["FITNESS"]);
  assert.equal(p.cells.length,3);
});

test("NEXT APOPTOSIS trasferisce uno stimolo, NOT ferma solo la scelta automatica",async()=>{
  const p=setup("NOT APOPTOSIS; IF NEXT STATE == APOPTOSIS : OUTPUT[2] = INPUT[1]; IF AVAILABLE(INPUT[1]) == 2 : APOPTOSIS;",{
    policy:()=>({transition:"APOPTOSIS"})
  });
  await p.send("10");
  assert.equal(p.cell.runtime.state,"RUNNING");
  await p.send("20");
  assert.equal(p.cell.runtime.state,"APOPTOSIS");
  assert.deepEqual(p.machine.fifoData(p.cell.runtime.input[0]),["20"]);
  assert.equal(p.cell.runtime.retired,false);
  assert.equal(p.machine.dequeue(p.cell.runtime.output[1]),"10");
  assert.equal(p.cell.runtime.retired,true);
});

test("lotto FIFO limitato alla profondità iniziale, compresi NULL e dati composti",async()=>{
  const p=setup("NOT APOPTOSIS; IF DREAM[1] == NULL : DREAM[1] = AVAILABLE(INPUT[1]); OUTPUT[2] = INPUT[1]; SUB DREAM[1], 1; IF DREAM[1] == 0 : SLEEP;",{},true);
  const m=p.machine, a=p.cell, input=m.port(a,"INPUT[1]").channel;
  const values=[null,{type:"cell-number",domain:"BYTE",value:"9"},{node:{x:"42"}}];
  for (const value of values) m.enqueue(input,value);
  await p.send(undefined);
  m.enqueue(input,"successivo");
  await p.drain();
  assert.deepEqual(m.fifoData(a.runtime.output[1]),values);
  assert.deepEqual(m.fifoData(input),["successivo"]);
});

test("raccolta solo in assenza di legami, scritture, code e veto",async()=>{
  const idleApoptosisMs=25;
  const p=setup("INPUT; SLEEP;",{idleApoptosisMs});
  const q=setup("NOT APOPTOSIS; INPUT; SLEEP;",{idleApoptosisMs});
  const r=setup("SLEEP;",{idleApoptosisMs});
  await Promise.all([p.send("1"),q.send("1"),r.send("1")]);
  assert.equal(p.cell.runtime.state,"SLEEP");
  await delay(65);
  assert.equal(p.cell.runtime.retired,true);
  assert.equal(q.cell.runtime.retired,false);
  assert.equal(r.cell.runtime.retired,false);
});

test("NEXT STATE inoltra sull'indirizzo predisposto prima dell'isolamento",async()=>{
  const cells=openThreads(compileSource("[A]({Kernel: NOT APOPTOSIS; IF NEXT STATE == APOPTOSIS : OUTPUT[2] = INPUT[1]; APOPTOSIS;})\n[B]({Kernel: SLEEP;})").map(createCell));
  const [a,b]=cells;
  const ex=prepareExecution({cells});
  const m=ex.machine;
  m.rewire(a,"ADDRESS(OUTPUT[2])",b.runtime.address);
  assert.equal(m.read(a,"ADDRESS(OUTPUT[2])"),b.runtime.address);
  await ex.deliver(a,"A","19");
  await ex.drain();
  assert.deepEqual(m.fifoData(b.runtime.input[0]),["19"]);
  assert.equal(m.read(a,"ADDRESS(OUTPUT[2])"),null);
  assert.equal(m.read(b,"ADDRESS(INPUT[1])"),null);
  assert.equal(a.runtime.retired,true);
});

test("dopo SLEEP la politica automatica resta bloccata al risveglio",async()=>{
  const p=setup("IF STATE == BIRTH : NOT FITNESS; INPUT; SLEEP;",{
    policy:({cell})=>({transition:cell.runtime.deliveries===1?"SLEEP":"FITNESS"})
  });
  await p.send("1");
  assert.equal(p.cell.runtime.state,"SLEEP");
  await p.send("2");
  assert.equal(p.cell.runtime.previous,"SLEEP");
  assert.equal(p.cell.runtime.state,"RUNNING");
});
