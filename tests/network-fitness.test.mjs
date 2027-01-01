import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {loadProgram,prepareExecution,runProgram} from "../src/cellc/run.mjs";
import {selectNetwork} from "../src/cellc/network-fitness.mjs";

const source=fs.readFileSync(new URL("../examples/fitness-rete.cell",import.meta.url),"utf8");
function directory(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cell-network-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test("Fitness di rete prova tre varianti senza esporre gli effetti della simulazione",async t=>{
  const dir=directory(t);
  for (const enabled of [false,true,false]) {
    const outputs=[], starts=[];
    const result=await runProgram(source,dir,undefined,{
      networkFitness:enabled,output:(cell,_,frame)=>outputs.push([cell.name,frame.text]),
      onLoad:graph=>starts.push(graph)
    });
    assert.equal(starts.length,1);
    assert.deepEqual(outputs,[["Video","42"]]);
    const cell=name=>result.cells.find(c=>c.name===name);
    assert.equal(cell("Sorgente").entanglements.output[0].to.name,enabled?"Somma":"Ponte");
    assert.equal(cell("Somma").kernels[1].filter(s=>s.wait).length,enabled?1:2);
    assert.equal(cell("Somma").areas.Dream.find(r=>r.input==="3").output,"42");
    if (enabled) {
      const {plan,tested,baseline,best}=result.networkFitness;
      assert.deepEqual([plan,tested,baseline.links,best.links,baseline.waits,best.waits],[3,3,4,3,2,1]);
      assert.ok(best.steps<baseline.steps && best.peak<=baseline.peak);
    }
  }
});

test("Il limite di prova preserva la rete e una cellula con effetti non si scavalca",async t=>{
  const dir=directory(t);
  const loaded=loadProgram(source,dir);
  const result=await selectNetwork(loaded,prepareExecution,1);
  assert.equal(result.winner,loaded);
  assert.equal(result.report.plan,0);
  assert.ok(loaded.cells.every(c=>!c.runtime));
  const effect=source.replace("OUTPUT = INPUT;","DREAM[9] = INPUT; OUTPUT = SIGNAL;");
  const {networkFitness,cells}=await runProgram(effect,dir,undefined,{networkFitness:true});
  assert.equal(networkFitness.plan,2);
  assert.equal(cells.find(c=>c.name==="Ponte").areas.Dream[0].output,"17");
});

test("Una WAIT che non termina non è un risultato valido",async t=>{
  const loaded=loadProgram(source.replace("DREAM[2] = 25;",""),directory(t));
  const result=await selectNetwork(loaded,prepareExecution);
  assert.equal(result.report.plan,0);
  assert.equal(result.winner,loaded);
  assert.ok(loaded.cells.every(c=>!c.runtime));
});


const liveSource=fs.readFileSync(new URL("../examples/fitness-live.cell",import.meta.url),"utf8");

test("Flusso continuo, due conferme e applicazione senza sostituire le FIFO",async t=>{
  const output=[], actions=[];
  let graph, input, receiver, execution;
  async function* events() {
    for (let i=1;i<=12;i++) {
      if (i===2) assert.equal(execution.setNetworkFitness(true),true);
      if (i===3) assert.equal(actions.length,0);
      if (i===4) {
        assert.equal(actions.length,1);
        assert.equal(execution.setNetworkFitness(false),false);
      }
      yield {type:"NATURAL",value:i};
      assert.equal(receiver.runtime.input[0],input);
      assert.equal(graph.cells.find(c=>c.name==="Somma").areas.Dream.find(r=>r.input==="1").output,String(i));
      await new Promise(resolve=>setImmediate(resolve));
    }
  }
  const result=await runProgram(liveSource,directory(t),undefined,{
    networkFitness:false,events:events(),onExecution:e=>{execution=e;},
    onLoad:loaded=>{
      graph=loaded;
      receiver=graph.cells.find(c=>c.name==="Calcolo");
      input=receiver.runtime.input[0];
    },
    output:(_,line,frame)=>output.push(frame.text),
    trace:e=>{if(e.kind==="network-fitness") actions.push(e.stimulus.plan);}
  });
  assert.deepEqual(actions,[3]);
  assert.equal(result.liveFitness.windows,2);
  assert.deepEqual(output,Array.from({length:12},(_,i)=>String(i+11)));
  assert.equal(receiver.entanglements.input[0].from.name,"Natural");
});

test("Il replay di M2 non contatta il Bridge e conserva la replica",async t=>{
  const {Bridge}=await import("../src/cellc/bridge.mjs");
  const bridge=new Bridge();
  t.after(()=>bridge.close());
  bridge.spawn("M2");
  const seen=[],sent=[],output=[];
  const deliver=bridge.deliver.bind(bridge);
  bridge.deliver=(cell,slot,stimulus,...rest)=>{
    sent.push([cell.runtime.address,slot,stimulus]);
    return deliver(cell,slot,stimulus,...rest);
  };
  const events=Array.from({length:9},(_,value)=>({type:"NATURAL",value}));
  let execution;
  async function* feed() {
    yield events[0];
    // M2 must be installed before the two windows under test.
    await execution.drain();
    yield* events.slice(1);
  }
  const result=await runProgram(liveSource,directory(t),undefined,{
    machine:{bridge},networkFitness:true,events:feed(),onExecution:e=>{execution=e;},
    output:(_,line,frame)=>output.push(frame.text),
    trace:e=>{ if (e.kind==="network-fitness") seen.push(e.stimulus); }
  });
  assert.deepEqual(output,events.map(e=>String(e.value+10)));
  assert.equal(seen.length,1,JSON.stringify(result.liveFitness));
  assert.equal(seen[0].plan,3);
  assert.ok(seen[0].remote>0);
  assert.equal(new Set(sent.map(row=>String(row[2]))).size,sent.length);
  const remote=result.cells.find(c=>c.runtime.machine==="M2");
  assert.ok(remote && sent.every(([id])=>id===remote.runtime.address));
});

test("Una FIFO ancora piena rinvia la Fitness senza perdere dati",async t=>{
  const code=liveSource.replace("OUTPUT = SIGNAL;","OUTPUT[5] = SIGNAL; OUTPUT = SIGNAL;");
  const result=await runProgram(code,directory(t),undefined,{
    networkFitness:true,events:[1,2,3].map(value=>({type:"NATURAL",value}))
  });
  assert.equal(result.liveFitness.plan,0);
  const cell=result.cells.find(c=>c.name==="Calcolo");
  assert.deepEqual(result.machine.fifoData(cell.runtime.output.find(c=>c.key==="5")),["1","2","3"]);
});
