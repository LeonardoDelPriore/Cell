// Interrupt a real CEL/3 commit before or after application. Both processes
// restart. Only the test proxy keeps its listening port across the cut.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {createServer,connect} from "node:net";
import {once} from "node:events";
import {readFileSync,writeSync,existsSync,mkdtempSync,rmSync} from "node:fs";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
if (process.argv[2]==="node-coordinator") {
  const {Bridge}=await import("../src/cellc/bridge.mjs");
  const {runProgram}=await import("../src/cellc/run.mjs");
  const bridge=new Bridge();
  try {
    await bridge.connectNative("M2",{port:Number(process.argv[3])});
    const result=await runProgram(readFileSync("examples/fitness-distribuita.cell","utf8"),process.argv[4],undefined,{
      machine:{id:"M1",bridge},events:Array.from({length:9},(_,value)=>({type:"NATURAL",value})),
      networkFitness:true,output:(_,line,f)=>writeSync(1,f.text+"\n")
    });
    assert.ok(result.liveFitness.recovered,JSON.stringify(result.liveFitness));
  } finally { await bridge.close(); }
  process.exit(0);
}
const cli=resolve(process.argv[2]);
const dir=mkdtempSync(join(tmpdir(),"cell-vote-"));
const journal=join(dir,"commit.cellg"), genome=join(dir,"live.cellg");
const env={...process.env,CELL_NETWORK_FITNESS:"1",CELL_FITNESS_JOURNAL:journal,CELL_FITNESS_STORE:dir};
const options={env,windowsHide:true,stdio:["ignore","pipe","inherit"]};
const children=new Set();
function start(cmd,args) {
  const child=spawn(cmd,args,options);
  children.add(child);
  child.once("close",()=>children.delete(child));
  return child;
}
async function check(kind,after,source="C") {
  let target,worker,coordinator,interrupted=false;
  async function boot(){
    worker=kind==="C"?start(cli,["worker","0","M2"]):start(process.execPath,["src/cellc/native-bridge.mjs","worker","0","M2"]);
    const [data]=await once(worker.stdout,"data",{signal:AbortSignal.timeout(15000)});
    target=Number(/:(\d+)/.exec(String(data))[1]);
  }
  const proxy=createServer(socket=>{
    socket.on("error",()=>{});
    const stop=()=>{interrupted=true;coordinator.kill();socket.destroy();};
    if (!interrupted && !after && existsSync(journal)) return stop();
    const peer=connect(target,"127.0.0.1");
    peer.on("error",()=>socket.destroy());
    socket.on("close",()=>peer.destroy());
    socket.pipe(peer);
    const blocks=[];
    peer.on("data",b=>blocks.push(b));
    peer.on("end",()=>{
      if (!interrupted && after && existsSync(journal)) return stop();
      socket.end(Buffer.concat(blocks));
    });
  });
  const values=Array.from({length:9},(_,i)=>i);
  const output=[];
  async function run(){
    coordinator=source==="Node"?start(process.execPath,[process.argv[1],"node-coordinator",String(proxy.address().port),join(dir,"out")]):start(cli,["distributed",genome,"M1","M2",String(proxy.address().port),
      ...values.flatMap(n=>["--input",String(n)])]);
    coordinator.stdout.on("data",b=>output.push(b));
    return (await once(coordinator,"close",{signal:AbortSignal.timeout(30000)}))[0];
  }
  try {
    await boot();
    proxy.listen(0,"127.0.0.1");
    await once(proxy,"listening");
    assert.notEqual(await run(),0);
    assert.ok(interrupted && existsSync(journal));
    const stopped=once(worker,"close");
    worker.kill();
    await stopped;
    await boot();
    assert.equal(await run(),0);
    assert.ok(!existsSync(journal));
    assert.deepEqual(Buffer.concat(output).toString().trim().split(/\r?\n/),values.map(n=>String(10+n)));
    console.log(source,"->",kind,after?"lost ACK":"lost COMMIT","both restarted OK");
  } finally {proxy.close();worker?.kill();}
}
try {
  execFileSync(cli,["compile","examples/fitness-distribuita.cell",genome,"."]);
  for (const kind of (process.argv[3]?[process.argv[3]]:["C","Node"]))
    for (const after of [false,true]) {
      await check(kind,after);
      if (!process.argv[3]) await check(kind,after,"Node");
    }
  if (!process.argv[3]) console.log("CHECKED","examples/fitness-distribuita.cell");
} finally {
  for (const child of children) child.kill();
  rmSync(dir,{recursive:true,force:true});
}
