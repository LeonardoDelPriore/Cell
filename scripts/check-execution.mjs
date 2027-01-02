// Additional real programs with events, variable addresses or bounded traces.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {runProgram} from "../src/cellc/run.mjs";

const cli=resolve(process.argv[2]),dir=mkdtempSync(join(tmpdir(),"cell-examples-"));
const run=(...args)=>execFileSync(cli,args,{windowsHide:true,encoding:"utf8",timeout:30000,stdio:"pipe"});
const lines=text=>text ? text.replace(/\r?\n$/,"").split(/\r?\n/) : [];
const tests=[
  ["contatore",["0"]],["contatore-autonomo",["1","2","3","4","5"]],
  ["fitness-concorrente",["42"]],["fitness-rete",["42"]],["rna",["42"]],
  ["fattoriale",["6","24","24","120"],[3,4,4,5]],
  ["fitness",["120","120","132"],[10,10,11]],
  ["fitness-live",["11","12","13"],[1,2,3]],
  ["keyboard-video",["A","b","b"],["Abb"]],
  ["indirizzi",null],["repliche",null,["a+bcde"]],
  ["ciclo-continuo",Array(6).fill("42"),[],180],
  ["continuita",["1","2","3","4","5","6"],[],180],
  ...[["2026-03-29T00:59:59Z","01:59:59 CET"],["2026-03-29T01:00:00Z","03:00:00 CEST"],
      ["2026-10-25T00:59:59Z","02:59:59 CEST"],["2026-10-25T01:00:00Z","02:00:00 CET"]]
    .map(([utc,text])=>["orologio",[text],[],600,Date.parse(utc)])
];
try {
  for(const [name,want,inputs=[],rounds,ms] of tests) {
    const sourcePath=resolve("examples",name+".cell"),binary=join(dir,name+".cellg");
    run("compile",sourcePath,binary,".");
    let native;
    if(rounds) {
      const rows=lines(run("trace",binary,String(rounds),...(ms ? [String(ms)] : [])));
      native=rows.map(row=>{
        const [,device,,value]=row.split("\t");
        assert.equal(device,"VIDEO",name);
        return value;
      });
      if(!ms) native=native.slice(0,want.length);
    } else native=lines(inputs.length ? run("events",binary,...inputs.flatMap(x=>
      [typeof x==="number"?"--input":"--keyboard",String(x)])) : run("run",binary));
    const js=[],stop=new AbortController(),done=new Error("sample complete");
    const result=runProgram(readFileSync(sourcePath,"utf8"),join(dir,name+ (ms??"")),undefined,{
      sourcePath,events:inputs.map(x=>({type:typeof x==="number"?"NATURAL":"KEYBOARD",value:String(x)})),
      signal:AbortSignal.any([stop.signal,AbortSignal.timeout(20000)]),
      ...(ms ? {machine:{now:()=>ms}} : {}),
      ...(rounds ? {instruction(){}} : {}),
      output(cell,scope,value){
        assert.equal(cell.device,"VIDEO");
        js.push(value.text);
        if(rounds && js.length===want.length) stop.abort(done);
      }
    });
    if(rounds) await assert.rejects(result,e=>e===done);
    else await result;
    if(want) {
      assert.deepEqual(native,want,name+" C");
      assert.deepEqual(js,native,name+" Node");
    } else {
      // Addresses and load balancing are local. The owner handles '+'.
      for(const rows of [native,js]) {
        assert.equal(rows.length,inputs.length?inputs[0].length:1,name);
        assert(rows.every(x=>x && x!=="NULL" && x!=="0"));
        assert.equal(new Set(rows).size,inputs.length?2:1,name);
        if(inputs.length) assert.equal(rows[1],rows[0]);
      }
    }
    console.log("OK",name,ms??"");
    console.log("CHECKED","examples/"+name+".cell");
  }
} finally { rmSync(dir,{recursive:true,force:true}); }
