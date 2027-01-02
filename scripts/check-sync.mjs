import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {runProgram} from "../src/cellc/run.mjs";

const cli=resolve(process.argv[2]);
const temp=mkdtempSync(join(tmpdir(),"cell-sync-"));
const run=(...args)=>execFileSync(cli,args,{windowsHide:true,timeout:15000,encoding:"utf8"});
const binary=join(temp,"test.cellg");
const source=path=>readFileSync(path,"utf8");
try {
  const pulse="native/examples/ascolto.cell";
  run("compile",pulse,binary,".");
  assert.equal(run("run",binary).trim(),"PRINTER 42");
  const values=[];
  await runProgram(source(pulse),join(temp,"pulse"),undefined,{
    signal:AbortSignal.timeout(5000),output:(c,line,v)=>values.push([c.device,v])
  });
  assert.deepEqual(values,[["PRINTER","42"]]);
  console.log("OK shared FIFO, ordinary cell");

  const independent="native/examples/ascolto-parallelo.cell";
  run("compile",independent,binary,".");
  const both=run("run",binary).trim().split(/\r?\n/).sort();
  assert.deepEqual(both,["12","PRINTER 11"]);
  const parallel=[];
  await runProgram(source(independent),join(temp,"parallel"),undefined,{
    signal:AbortSignal.timeout(5000),output:(c,line,v)=>parallel.push(c.device==="VIDEO"?v:"PRINTER "+v)
  });
  assert.deepEqual(parallel.sort(),both);
  console.log("OK independent subscriptions");

  const positions="native/examples/posizioni.cell";
  run("compile",positions,binary,".");
  const printed=run("trace",binary,"100").trim().split(/\r?\n/).map(row=>row.split("\t"));
  assert(printed.every(([,name])=>name==="PRINTER"));
  assert.deepEqual(printed.slice(0,6).map(r=>r[3]),["1","1","2","1","1","2"]);
  assert(Number(printed[1][0])-Number(printed[0][0])>=12);
  const positionStop=new AbortController(),complete=new Error("positions complete");
  const delivered=[];
  await assert.rejects(runProgram(source(positions),join(temp,"positions"),undefined,{
    signal:AbortSignal.any([positionStop.signal,AbortSignal.timeout(5000)]), instruction(){},
    output(cell,scope,value) {
      delivered.push(value);
      if (delivered.length===6) positionStop.abort(complete);
    }
  }),err=>err===complete);
  assert.deepEqual(delivered,printed.slice(0,6).map(r=>r[3]));
  console.log("OK repeated positions with ordinary receiving cell");

  const file="examples/brilla.cell";
  run("compile",file,binary,".");
  const rows=run("trace",binary,"400").trim().split(/\r?\n/).map(x=>x.split("\t"));
  assert(rows.every(([,name])=>name==="AUDIO"));
  const ids=[...new Set(rows.map(r=>r[2]))];
  assert.equal(ids.length,2);
  const c=rows.map(([tick,,id,value])=>[ids.indexOf(id),value,Number(tick)]);
  const js=[],stop=new AbortController(),done=new Error("two cycles");
  await assert.rejects(runProgram(source(file),join(temp,"brilla"),undefined,{
    instruction(){},signal:AbortSignal.any([stop.signal,AbortSignal.timeout(10000)]),
    output(cell,scope,value) {
      assert.equal(cell.device,"AUDIO");
      const voice=["MELODIA","ACCOMPAGNAMENTO"].indexOf(scope);
      assert(voice>=0);
      js.push([voice,value]);
      if (js.length===58) stop.abort(done);
    }
  }),err=>err===done);
  assert(c.length>=js.length);
  assert.deepEqual(c.slice(0,js.length).map(([voice,value])=>[voice,value]),js);
  for (const events of [js,c.slice(0,58)]) {
    let count=0;
    const starts=[];
    for (const [voice] of events) voice===0 ? ++count : starts.push(count);
    assert.deepEqual(starts,[1,9,13,17,21,23,24,32,36,40,44,46]);
    assert.deepEqual(events.slice(0,29).map(e=>e.slice(0,2)),events.slice(29).map(e=>e.slice(0,2)));
  }
  // The finite form must drain both voices and stop at exactly one cycle.
  // Compile separately so host compilation time never enters the trace.
  const finite=join(temp,"finite.cell");
  writeFileSync(finite,source(file).replace(/ = \.(?=\r?$)/gm,""));
  run("compile",finite,binary,".");
  const once=run("trace",binary,"400").trim().split(/\r?\n/).map(row=>{
    const [,device,id,value]=row.split("\t");
    assert.equal(device,"AUDIO");
    return [id,value];
  });
  const voices=[...new Set(once.map(([id])=>id))];
  assert.equal(voices.length,2);
  assert.deepEqual(once.map(([id,value])=>[voices.indexOf(id),value]),js.slice(0,29));
  const times=c.filter(([voice])=>!voice).map(e=>e[2]);
  assert(times[1]-times[0]>=450);
  console.log("OK Brilla: two cycles, 46 melody and 12 accompaniment events");
  for(const path of [pulse,independent,positions,file]) console.log("CHECKED",path);
} finally {
  rmSync(temp,{recursive:true,force:true});
}
