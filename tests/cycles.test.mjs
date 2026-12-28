import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runProgram} from "../src/cellc/run.mjs";

// Bound the observation, never the number of cycles in the Cell source.
async function observe(t,source,until,options={}) {
  const dir=mkdtempSync(join(tmpdir(),"cell-cycles-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const stop=new AbortController(), done=new Error("fine osservazione");
  let runtime;
  await assert.rejects(runProgram(source,dir,undefined,{
    machine:options,signal:AbortSignal.any([stop.signal,AbortSignal.timeout(3000)]),
    onLoad:loaded=>{runtime=loaded.machine;},
    trace:e=>{if(until(e,runtime)) stop.abort(done);}
  }),error=>error===done);
  return runtime;
}

test("A genera 42 senza timer, B inoltra, C consuma e si risveglia",async t=>{
  const received=[];
  const m=await observe(t,`[A]({Kernel: OUTPUT = 42;})
[B]({Kernel: OUTPUT = INPUT;})
[C]({Kernel: INPUT; SLEEP;})
[R](1..n) = (A),(B),(C)`,e=>{
    if (e.kind==="cell" && e.cell.name==="C") received.push(e.stimulus);
    return e.kind==="kernel" && e.cell.name==="C" && e.step.control==="SLEEP" && received.filter(x=>x==="42").length>=6;
  });
  assert.equal(m.names.get("A").runtime.deliveries,1);
  assert.equal(m.read(m.names.get("C"),"AVAILABLE(INPUT)"),"0");
  assert.ok(received.every(x=>x===null || x==="42"));
});

test("B senza stimoli produce NULL ripetutamente su una trama attiva",async t=>{
  const received=[];
  const m=await observe(t,`[A]({Kernel: INPUT; SLEEP;})
[B]({Kernel: OUTPUT = INPUT;})
[C]({Kernel: INPUT; SLEEP;})
[R](1..n) = (A),(B),(C)`,e=>{
    if (e.kind==="cell" && e.cell.name==="C") received.push(e.stimulus);
    return received.length===5;
  });
  assert.deepEqual(received,[null,null,null,null,null]);
  assert.equal(m.names.get("B").runtime.deliveries,0);
  assert.equal(m.read(m.names.get("B"),"SIGNAL"),null);
});

test("un produttore costante si ferma per pressione e riprende allo scarico",async t=>{
  const counts=[];
  await observe(t,"[A]({Kernel: OUTPUT = 42;})", (e,m)=>{
    if (e.kind!=="fifo-pressure") return false;
    const port=e.cell.runtime.output[0];
    counts.push(port.fifo.length);
    if(counts.length===2) return true;
    setTimeout(()=>{while(port.fifo.length) m.dequeue(port);},15);
    return false;
  },{fifoLimitBytes:32});
  assert.equal(counts[0],counts[1]);
});

test("anche un Kernel senza uscite resta ciclico",async t=>{
  let reads=0;
  await observe(t,"[Solo]({Kernel: INPUT;})",e=>e.kind==="kernel" && ++reads===4);
  assert.equal(reads,4);
});

test("la cessione della CPU non viene osservata come SLEEP",async t=>{
  const states=[];
  let count=0;
  await observe(t,"[A]({Kernel: OUTPUT = 42;}{Kernel: WAIT STATE(KERNEL[1]) == SLEEP; OUTPUT = 9; SLEEP;})",e=>{
    if (count<5 && e.kind==="kernel-state" && e.detail.startsWith("KERNEL[1]")) states.push(e.stimulus);
    if (e.kind==="fifo") assert.equal(e.stimulus,"42");
    return e.kind==="fifo" && ++count===5;
  });
  assert.deepEqual(states,["RUNNING"]);
});
