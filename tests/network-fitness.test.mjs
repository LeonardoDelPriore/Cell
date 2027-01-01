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

test("La Fitness conserva la rete se le tre varianti costano troppa CPU",async t=>{
  const loaded=loadProgram(source,directory(t));
  let measured=0;
  t.mock.method(process,"cpuUsage",start=>{
    if (!start) return {user:0,system:0};
    return {user:++measured===1 ? 1000 : 100000,system:0};
  });
  const {winner,report}=await selectNetwork(loaded,prepareExecution);
  assert.equal(report.baseline.cpu,1000);
  assert.equal(report.tested,3);
  assert.equal(measured,1+3*3); // baseline plus three samples per slow variant
  assert.equal(report.plan,0);
  assert.equal(winner,loaded);
});

test("Flusso continuo, due conferme e applicazione senza sostituire le FIFO",async t=>{
  // Qui si verificano due voti concordi. Il carico dell'host può altrimenti
  // far scartare una finestra correttamente, anche con le stesse FIFO.
  t.mock.method(process,"cpuUsage",start=>({user:start ? 1000 : 0,system:0}));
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

for (const spike of [false,true]) test("Il replay di M2 non contatta il Bridge e conserva la replica"+
    (spike ? " con picchi CPU alternati" : ""),async t=>{
  let samples=0;
  // Charge the combined plan in alternating windows. Without confirmation
  // the two consecutive decisions never agree.
  if (spike) t.mock.method(process,"cpuUsage",start=>({
    user:start && ++samples%8===4 ? 46875 : 0,system:0
  }));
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
  if (spike) assert.equal(samples,10);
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


const distributedSource=fs.readFileSync(new URL("../examples/fitness-distribuita.cell",import.meta.url),"utf8");
async function groupRun(t,mode) {
  const {Bridge}=await import("../src/cellc/bridge.mjs");
  const bridge=new Bridge(), votes=[], output=[];
  t.after(()=>bridge.close());
  for (const id of ["M2","M3"]) bridge.spawn(id);
  const vote=bridge.fitness.bind(bridge);
  bridge.fitness=async (cell,phase,tx,pc)=>{
    const peer=cell.runtime.machine;
    votes.push([peer,phase,tx]);
    if (peer==="M3" && phase===5 && mode==="veto") return false;
    const ok=await vote(cell,phase,tx,pc);
    if (phase===6 && mode==="lost") throw Error("ACK perso");
    return ok;
  };
  let execution;
  async function* events() {
    for (let value=0;value<9;value++) {
      yield {type:"NATURAL",value};
      await execution.drain();
    }
  }
  const result=await runProgram(distributedSource.replace("CLONE 'M2';","CLONE 'M2';\n  IF DREAM[1] == 0 : CLONE 'M3';"),directory(t),undefined,{
    machine:{bridge},networkFitness:true,events:events(),onExecution:e=>{execution=e;},
    output:(_,line,frame)=>output.push(frame.text)
  });
  assert.deepEqual(output,Array.from({length:9},(_,i)=>String(10+i)));
  const group=result.cells.filter(c=>c.name==="Calcolo" || c.replicaOf==="Calcolo");
  assert.equal(group.length,3,JSON.stringify(votes));
  for (const cell of group) {
    assert.equal(cell.genotype.filter(s=>s.startsWith("WAIT ")).length,mode==="veto"?2:1);
    assert.ok(cell.areas.Dream.every(row=>!Number.isNaN(row.frequenza)));
  }
  return {votes,stats:result.liveFitness};
}
test("M1, M2 e M3 installano insieme la stessa fusione delle WAIT",async t=>{
  const {votes,stats}=await groupRun(t,"commit");
  assert.equal(stats.coordinated,2);
  assert.deepEqual(votes.map(x=>x[1]),[5,5,6,6]);
});
test("Il veto di M3 annulla anche la preparazione di M2",async t=>{
  const {votes,stats}=await groupRun(t,"veto");
  assert.ok(stats.aborted>0);
  assert.equal(stats.plan,0);
  assert.deepEqual(votes.slice(0,3).map(x=>x[1]),[5,5,7]);
  assert.ok(!votes.some(x=>x[1]===6));
});
test("Un ACK di commit incerto interrompe il flusso",async t=>{
  await assert.rejects(groupRun(t,"lost"),/Fitness distribuita incerta/);
});


test("Conferma persa e riavvio del coordinatore riprendono dal primo evento non emesso",async t=>{
  const {Bridge}=await import("../src/cellc/bridge.mjs");
  const dir=directory(t),file=path.join(dir,"decision.bin");
  const output=[],events=Array.from({length:9},(_,value)=>({type:"NATURAL",value}));
  async function attempt(fault,source=distributedSource) {
    const bridge=new Bridge();
    bridge.spawn("M2");
    const deliver=bridge.fitness.bind(bridge);
    let replies=0;
    bridge.fitness=async (...args)=>{
      const result=await deliver(...args);
      if (args[1]===6) {
        assert.equal(result,true);
        replies++;
        if (fault==="lost" || (fault==="once" && replies===1)) throw Error("ACK perso");
      }
      return result;
    };
    try {
      return await runProgram(source,dir,undefined,{fitnessJournal:file,
        machine:{bridge},networkFitness:true,events,output:(_,line,f)=>output.push(f.text)});
    } finally { await bridge.close(); }
  }
  await assert.rejects(attempt("lost"),/Fitness distribuita incerta/);
  assert.ok(fs.existsSync(file));
  await assert.rejects(attempt(null,distributedSource+"\n"),/incompatibile/);
  const resumed=await attempt("once");
  assert.ok(resumed.liveFitness.recovered);
  assert.equal(fs.existsSync(file),false);
  assert.deepEqual(output,events.map(e=>String(10+e.value)));
});


test("Dopo un commit parziale M2 conferma e M3 completa senza ripetere gli eventi",async t=>{
  const {Bridge}=await import("../src/cellc/bridge.mjs");
  const dir=directory(t),file=path.join(dir,"partial.bin"),output=[];
  const source=distributedSource.replace("CLONE 'M2';","CLONE 'M2';\n  IF DREAM[1] == 0 : CLONE 'M3';");
  const events=Array.from({length:10},(_,value)=>({type:"NATURAL",value}));
  const bridge=new Bridge(),applied=[];
  t.after(()=>bridge.close());
  bridge.spawn("M2"); bridge.spawn("M3");
  const send=bridge.fitness.bind(bridge);
  let split=true;
  bridge.fitness=async (cell,phase,...args)=>{
    const peer=cell.runtime.machine;
    if (split && phase===6 && peer==="M3") throw Error("M3 irraggiungibile");
    const result=await send(cell,phase,...args);
    if (phase===6 && result) applied.push(peer);
    return result;
  };
  const run=()=>runProgram(source,dir,undefined,{fitnessJournal:file,
    machine:{bridge},networkFitness:true,events,output:(_,line,f)=>output.push(f.text)});
  await assert.rejects(run(),/Fitness distribuita incerta/);
  assert.deepEqual(applied,["M2"]);
  split=false;
  const result=await run();
  assert.ok(result.liveFitness.recovered);
  assert.deepEqual(applied.slice(1).sort(),["M2","M3"]);
  assert.deepEqual(output,events.map(e=>String(e.value+10)));
  assert.equal(fs.existsSync(file),false);
});
