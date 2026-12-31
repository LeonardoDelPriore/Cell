// From the repository root: node scripts/audit-native.mjs PATH_TO_CELL04
// Compile only trusted repository examples. A bounded trace is not a parity test.
import {once} from "node:events";
import {cases} from "./distributed-cases.mjs";
import {spawn,spawnSync} from "node:child_process";
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,renameSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {readDictionary,writeDictionary} from "../src/cellc/dictionary.mjs";
import {compileSource} from "../src/cellc/compile.mjs";

if (!process.argv[2]) throw Error("Usage: node scripts/audit-native.mjs PATH_TO_CELL04");
const cli=resolve(process.argv[2]);
mkdirSync("build",{recursive:true});
const out=mkdtempSync("build/genome-04-");
const rows=[];
const expected=JSON.parse(readFileSync("tests/fixtures/core-0.3.json","utf8"));
const native=JSON.parse(readFileSync("native/expected.json","utf8"));
const call=(...args)=>{
  const result=spawnSync(cli,args,{encoding:"utf8",timeout:15000,windowsHide:true});
  if (result.error) throw result.error;
  return result;
};
async function distributed(genome,events){
  const child=spawn(cli,["worker","0","M2"],{windowsHide:true,stdio:["ignore","pipe","inherit"]});
  try {
    const [line]=await once(child.stdout,"data",{signal:AbortSignal.timeout(6000)});
    const port=/:(\d+)/.exec(String(line))[1];
    return call("distributed",genome,"M1","M2",port,...events);
  } finally {child.kill();}
}
console.log(out);
for (const dir of ["examples","native/examples"]) {
  const start=rows.length;
  mkdirSync(join(out,dir),{recursive:true});
  for (const file of readdirSync(dir).filter(f=>f.endsWith(".cell")).sort()) {
    const name=file.slice(0,-5),source=join(dir,file);
    const genome=join(out,dir,name+".cellg");
    const row={source};
    rows.push(row);
    try {compileSource(readFileSync(source,"utf8"));row.node=true;}
    catch(e){row.node=false;row.nodeError=e.message;}
    const compile=call("compile",source,genome+".part",".");
    if (compile.status!==0) {
      row.error=compile.stderr.trim().split(/\r?\n/)[0] || String(compile.status);
      console.log(row.error);
      continue;
    }
    const info=call("inspect",genome+".part");
    if (info.status!==0 || !/domain=10 .*valid=1\s*$/.test(info.stdout)) throw Error(source+" invalid Genome");
    const bytes=readFileSync(genome+".part");
    const tree=readDictionary(bytes,{file:true});
    row.dictionary=tree.domain===10 && writeDictionary(tree,{file:true}).equals(bytes);
    if(!row.dictionary) throw Error(source+" CELL/1 roundtrip");
    renameSync(genome+".part",genome);
    row.genome=genome;
    const remote=dir==="examples" && cases.find(([example])=>example===name);
    if(remote) row.peer="M2";
    const trace=remote?await distributed(genome,remote[1]):call("trace",genome,"128");
    row.started=trace.status===0;
    if (trace.stderr) row.trace=trace.stderr.trim().slice(0,300);
    const frames=remote?remote[2]:(dir==="examples"?expected:native)[name];
    if (frames) {
      const result=remote?trace:call("run",genome);
      const actual=result.stdout ? result.stdout.replace(/\r?\n$/,"").split(/\r?\n/) : [];
      row.matches=result.status===0 && JSON.stringify(frames)===JSON.stringify(actual);
      if (!row.matches) row.details={status:result.status,stderr:result.stderr.slice(0,200),actual:actual.slice(0,10),frames};
    }
  }
  const group=rows.slice(start);
  console.log(dir,group.length,"Node",group.filter(r=>r.node).length,"C",group.filter(r=>r.genome).length,
    "trace",group.filter(r=>r.started).length,"fixtures",group.filter(r=>r.matches).length);
}
writeFileSync(join(out,"audit.json"),JSON.stringify(rows,null,2)+"\n");
for (const row of rows) if (!row.node || row.started===false || row.matches===false || row.trace) console.log(JSON.stringify(row).slice(0,300));
