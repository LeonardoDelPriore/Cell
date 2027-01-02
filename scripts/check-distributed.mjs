import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {once} from "node:events";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {resolve,join} from "node:path";
import {tmpdir} from "node:os";
import {cases} from "./distributed-cases.mjs";
import {Bridge} from "../src/cellc/bridge.mjs";
import {runProgram} from "../src/cellc/run.mjs";
import {MACHINE_VERSION} from "../src/cellc/version.mjs";
const cli=resolve(process.argv[2]), temp=mkdtempSync(join(tmpdir(),"cell-distributed-"));
const run=(...args)=>execFileSync(cli,args,{encoding:"utf8",timeout:20000,windowsHide:true});
const identity=join(temp,"identity.cell");
writeFileSync(identity,`[Test]({Kernel:
  IF MACHINE == 'M1' : DREAM[1] = 77;
  IF MACHINE == 'M1' : CLONE 'M2';
  IF MACHINE == 'M1' : SLEEP;
  OUTPUT = MACHINE;
  OUTPUT = VERSION;
  OUTPUT = DREAM[1];
  IF MACHINE == 'M2' : SLEEP;
})
[Test] = [VIDEO-TEXT]`);

async function checkPeers(port){
  const second=spawn(cli,["worker","0","M3"],{windowsHide:true,stdio:["ignore","pipe","inherit"]});
  try {
    const [line]=await once(second.stdout,"data",{signal:AbortSignal.timeout(6000)});
    const other=/:(\d+)/.exec(String(line))[1];
    const file=join(temp,"multiple.cell");
    writeFileSync(file,`[Test]({Kernel:
      IF MACHINE == 'M1' : CLONE 'M2';
      IF MACHINE == 'M1' : CLONE 'M3';
      IF MACHINE == 'M1' : SLEEP;
      OUTPUT = MACHINE;
      SLEEP;
    })
    [Test] = [VIDEO-TEXT]`);
    run("compile",file,file+"g",".");
    const got=run("distributed",file+"g","M1","M2",port,"M3",other).trim().split(/\r?\n/).sort();
    assert.deepEqual(got,["M2","M3"]);
    assert.throws(()=>execFileSync(cli,["distributed",file+"g","M1","M3",port],
      {windowsHide:true,timeout:6000,stdio:"pipe"}),e=>e.status===1 && /identity mismatch/.test(e.stderr));
    console.log("OK M2 + M3, identity mismatch");
  }finally{second.kill();}
}
async function test(cmd,args,label){
  const child=spawn(cmd,args,{windowsHide:true,stdio:["ignore","pipe","inherit"]});
  try {
    const [line]=await once(child.stdout,"data",{signal:AbortSignal.timeout(10000)});
    const port=/:(\d+)/.exec(String(line))[1];
    await checkPeers(port);
    for(const [name,events,want] of [...cases,["identity",[],["M2",MACHINE_VERSION,"77"]]]){
      const source=name==="identity"?identity:"examples/"+name+".cell";
      const file=join(temp,name+".cellg");
      run("compile",source,file,".");
      const got=run("distributed",file,"M1","M2",port,...events).trim().split(/\r?\n/);
      console.log("C ->",label,name,got);
      assert.deepEqual(got,want);
      const bridge=new Bridge(),session=bridge.session(),outputs=[];
      try{
        await bridge.connectNative("M2",{port:Number(port)});
        await runProgram(readFileSync(source,"utf8"),join(temp,name),undefined,{
          machine:{id:"M1",bridge:session},signal:AbortSignal.timeout(6000),
          events:events.length?[{type:"KEYBOARD",value:events[1]}]:[],
          output:(_cell,_line,value)=>outputs.push(value.text)
        });
        console.log("Node ->",label,name,outputs);
        // Independent processes may finish in either order.
        if(events.length){
          assert.equal(outputs[0],"M1");
          assert.equal(outputs.length,want.length);
          assert.deepEqual(new Set(outputs),new Set(want));
        }else assert.deepEqual(outputs,want);
      }finally{await session.close();await bridge.close();}
    }
  } finally {child.kill();}
}
try {
  for(const instruction of ["MACHINE = 1","VERSION = 1","CLONE ''","CLONE M2"]){
    const file=join(temp,"invalid.cell");
    writeFileSync(file,"[Invalid]({Kernel: "+instruction+"; SLEEP;})");
    assert.throws(()=>execFileSync(cli,["compile",file,file+"g","."],
      {windowsHide:true,timeout:6000,stdio:"pipe"}),e=>e.status===1 && /Compilation failed/.test(e.stderr));
  }
  await test(cli,["worker","0","M2"],"C");
  await test(process.execPath,["src/cellc/native-bridge.mjs","worker","0","M2"],"Node");
  for(const [name] of cases) console.log("CHECKED","examples/"+name+".cell");
} finally {rmSync(temp,{recursive:true,force:true});}
