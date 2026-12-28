import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { once } from "node:events";
import { createServer } from "node:net";
import { fork } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { directory } from "../public-monitor/relay.mjs";
import { generateKeys } from "../src/cellc/chain.mjs";
import { readState } from "../src/cellc/checkpoint.mjs";
import { createIdentity,hash,json,call,checked,signed,permit } from "../src/cellc/federation.mjs";

const limits={max:4,freeMB:1,diskMB:1,cores:1,cpu:100};
test("manuale, automatica e condizionata rispettano sempre le risorse minime",()=>{
  const usage={freeMB:256,diskMB:1024,cores:2,cpu:20};
  assert.ok(permit({mode:"MANUAL"},usage,0,limits));
  assert.equal(permit({mode:"MANUAL"},usage,0,limits,true),null);
  assert.ok(permit({mode:"AUTOMATIC"},usage,4,limits));
  assert.ok(permit({mode:"CONDITIONAL",...limits,freeMB:512},usage,0,limits));
  assert.equal(permit({mode:"AUTOMATIC"},usage,0,limits),null);
});
test("la directory inoltra solo annunci firmati e rifiuta il replay",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cell-dir-"));
  const file=path.join(dir,"key");
  createIdentity(file);
  const identity=json(file);
  const relay=directory();
  relay.listen(0,"127.0.0.1");
  await once(relay,"listening");
  t.after(()=>{relay.close();fs.rmSync(dir,{recursive:true,force:true});});
  const base="http://127.0.0.1:"+relay.address().port,route="/"+hash(identity.key);
  const packet=signed(identity,{type:"presence",time:Date.now(),grants:[]});
  await call(base,route,packet);
  assert.deepEqual(checked(await call(base,route),identity.key,"presence").grants,[]);
  await assert.rejects(call(base,route,packet),/409/);
  await assert.rejects(call(base,route,{...packet,payload:"{}"}),/403/);
  await assert.rejects(call(base,"/admin",packet),/400/);
});

async function ports(n) {
  const servers=Array.from({length:n},()=>createServer().listen(0,"127.0.0.1"));
  await Promise.all(servers.map(s=>once(s,"listening")));
  return servers.map(s=>{const port=s.address().port;s.close();return port;});
}
test("Studio gestisce due Monitor, una generazione comune e il subentro dopo il guasto",{timeout:85000},async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cell-fleet-"));
  const f=name=>path.join(dir,name);
  const put=(name,data)=>{fs.writeFileSync(f(name),JSON.stringify(data));return f(name);};
  const [a,b,node,studio]=await ports(4);
  const url=port=>"http://127.0.0.1:"+port;
  const children=[];
  let log="";
  function run(file,args,env={}) {
    const child=fork(file,args,{silent:true,windowsHide:true,env:{...process.env,...env}});
    children.push(child);
    for (const stream of [child.stdout,child.stderr]) stream.on("data",chunk=>log+=chunk);
    return child;
  }
  t.after(async()=>{
    for (const child of children) if (child.connected) child.disconnect();
    for (const child of children) if (child.exitCode===null && child.signalCode===null) {
      if (child===editor) child.kill();
      await once(child,"exit",{signal:AbortSignal.timeout(10000)}).catch(()=>child.kill());
    }
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});
  });
  async function until(fn) {
    for(let i=0;i<130;i++) {
      if(await fn()) return;
      await sleep(100);
    }
    assert.fail(log.slice(-2000));
  }
  const chain={key:f("chain"),nodes:[url(node)]};
  generateKeys(chain.key);
  createIdentity(f("A"));createIdentity(f("B"));
  function host(id,port,peer,other) {
    const machine=put(id+".json",{id,state:f(id+".bin"),source:"examples/recovery/contatore.cell",interval:500,...id==="A"?{chain}:{}});
    const group=put(id+".group",{machines:[machine],manifest:f(id+".manifest"),interval:500});
    const config={id,identity:f(id),state:f(id+".state"),group,port,heartbeat:500,limits,
      peers:[{id:peer,key:f(peer+".pub"),url:url(other)}]};
    if (id==="B") {
      config.nodes=[{id:"ledger",dir:f("ledger"),key:chain.key+".pub",port:node}];
      config.recover=[{from:"A",config:put("replica",{id:"A",chain,state:f("replica.bin"),interval:500})}];
    }
    return run("src/cellc/fleet.mjs",[put(id+".fleet",config)]);
  }
  const north=host("A",a,"B",b);
  host("B",b,"A",a);
  const editor=run("src/editor/server.mjs",[String(studio)],{CELL_STUDIO_MONITORS:put("studio",[
    {id:"A",credentials:f("A.admin"),url:url(a)},{id:"B",credentials:f("B.admin"),url:url(b)}
  ])});
  await until(()=>log.includes("Editor Cell") && log.includes("Cell Monitor A") && log.includes("Cell Monitor B"));
  async function send(id,action="status",details={}) {
    const response=await fetch(url(studio)+"/api/monitors",{method:"POST",headers:{origin:url(studio),"content-type":"application/json"},
      body:JSON.stringify({id,command:{action,...details}})});
    const result=await response.json();
    if (!response.ok) throw Error(result.error+" "+log.slice(-500));
    return result;
  }
  await assert.rejects(call(url(a),"/admin",{action:"status"},"wrong"),/403/);
  await assert.rejects(send("A","start",{name:"other"}),/Profilo/);
  await send("B","start",{name:"node/ledger"});
  await until(async()=> (await send("B")).services.some(s=>s.name==="node/ledger" && s.ready));
  for (const machine of ["A","B"]) await send(machine,"start",{name:"monitor"});
  for (const machine of ["A","B"]) await until(async()=> (await send(machine)).services[0].ready);
  await assert.rejects(send("A","pin",{members:["B"]}),/autorizzato/);
  await send("B","trust",{name:"A",delegate:[],accept:true,coordinate:true});
  await send("A","trust",{name:"B",delegate:["A"],accept:false,coordinate:false});
  const checkpoint=await send("A","pin",{members:["B"]});
  assert.deepEqual(checkpoint.shared.members,["A","B"]);
  for (const machine of ["A","B"]) assert.ok(fs.existsSync(f(machine+".manifest."+checkpoint.shared.epoch+".pin")));
  await send("A","restore");
  for (const machine of ["A","B"]) await until(async()=> (await send(machine)).services[0].ready);
  await until(async()=> (await send("B")).recover[0].reason==="Monitor di origine raggiungibile");
  await send("B","policy",{policy:{...limits,mode:"CONDITIONAL",freeMB:1000000000}});
  const exited=once(north,"exit");
  north.kill("SIGKILL");
  await exited;
  await until(async()=> (await send("B")).recover[0].reason==="Vincoli di recupero");
  assert.ok(!fs.existsSync(f("replica.bin")));
  await send("B","policy",{policy:{...limits,mode:"AUTOMATIC"}});
  await until(async()=> (await send("B")).services.some(s=>s.name==="machine/A" && s.ready) && fs.existsSync(f("replica.bin")));
  assert.equal(readState(f("replica.bin")).machine,"A");
  await send("B","stop",{name:"machine/A"});
  await send("B","stop",{name:"monitor"});
  await send("B","stop",{name:"node/ledger"});
});
