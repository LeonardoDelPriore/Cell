import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { spawn } from "node:child_process";
import { Archive, seal, generateKeys, nodeServer, sync, digest } from "../src/cellc/chain.mjs";
import { Recovery, reconcile } from "../src/cellc/recovery.mjs";
import { readState } from "../src/cellc/checkpoint.mjs";
import { restoreExecution,prepareExecution } from "../src/cellc/run.mjs";
import { createCell } from "../src/cellc/cell.mjs";

function setup(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cell-recovery-"));
  t.children=[];
  t.after(async()=>{
    for (const child of t.children.reverse()) {
      if (child.exitCode!==null || child.signalCode!==null) continue;
      const exited=once(child,"exit");
      child.kill("SIGKILL");
      await exited;
    }
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:10});
  });
  const file=name=>path.join(dir,name);
  const key=generateKeys(file("key"));
  return {file,key,store:name=>new Archive(file(name),key.publicKey)};
}
async function listen(t,store) {
  const server=nodeServer(store);
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  return "http://127.0.0.1:"+server.address().port;
}

test("due nodi senza Machine replicano blocchi, delta e biforcazioni firmate",async t=>{
  const {store,key}=setup(t);
  const a=store("a"),b=store("b"),c=store("c");
  const url=await listen(t,b);
  let prev;
  for (let i=0;i<20;i++) {
    prev=seal(key,{dato:"dato riservato 🌏 "+i},prev);
    a.put(prev.id,prev.raw);
  }
  for (const n of [20,21]) {
    const fork=seal(key,{dato:n},prev);
    a.put(fork.id,fork.raw);
  }
  await sync(a,url);
  await sync(c,url);
  assert.deepEqual(c.heads(),a.heads());
  assert.deepEqual(c.heads().map(id=>c.read(id,key).record.dato).sort(),[20,21]);
  assert.equal(c.read(prev.id,key).record.dato,"dato riservato 🌏 19");
  assert.ok(!prev.raw.includes("riservato"));
  const changed=JSON.stringify({...prev.block,depth:5});
  assert.throws(()=>c.put(digest(changed),changed),/Firma/);
  assert.throws(()=>c.put(prev.id,changed),/Impronta/);
});

test("perdita del disco, ripristino su un altro host e standby della copia inattiva",async t=>{
  const {file,store}=setup(t);
  const url=await listen(t,store("node"));
  const config={id:"A",interval:1000,lease:60000,chain:{key:file("key"),nodes:[url]}};
  const source=new Recovery({...config,state:file("old")});
  const cell=createCell({name:"A",opcode:["ADD DREAM[1], INPUT","SLEEP"]});
  const ex=prepareExecution({cells:[cell]},undefined,{machine:{id:"A"}});
  await ex.deliver(cell,"A","18");
  source.save(await ex.freeze(),true);
  await source.pending;
  const next=new Recovery({...config,state:file("new")});
  const image=await next.load();
  const restored=restoreExecution(image);
  restored.thaw();
  await restored.deliver(restored.machine.names.get("A"),"A","24");
  next.save(await restored.freeze());
  await next.pending;
  const old=await new Recovery({...config,state:file("old")}).load();
  assert.equal(old.cells[0].dream[0].output,"42");
  assert.equal(old.cells[0].runtime.standby,true);
});

test("la Fitness conserva i due Dream e decide per singola cellula",async()=>{
  const ex=prepareExecution({cells:["A","B"].map(name=>createCell({name,opcode:["SLEEP"]}))});
  const base=await ex.freeze();
  const [a,b]=[structuredClone(base),structuredClone(base)];
  for (const side of [a,b]) side.cells.forEach((c,i)=>{
    c.dream=[{input:"0",output:side===a?"17":"25"}];
    c.runtime.work=2;
    c.runtime.elapsed=(side===a)===(i===0)?1:9;
  });
  const a0=structuredClone(a);
  reconcile(a,b,base,"a","b");
  reconcile(b,a0,base,"b","a");
  assert.deepEqual(a.cells.map(c=>c.runtime.standby),[false,true]);
  assert.deepEqual(b.cells.map(c=>c.runtime.standby),[true,false]);
  assert.equal(a.cells[1].dream[0].output,"17");
  assert.equal(b.cells[0].dream[0].output,"25");
});

async function until(check,log) {
  for (let i=0;i<400;i++) {
    if (check()) return;
    await sleep(50);
  }
  assert.fail(log());
}
function start(t,args) {
  const child=spawn(process.execPath,args,{windowsHide:true});
  let output="";
  for (const stream of [child.stdout,child.stderr]) stream.on("data",chunk=>output+=chunk);
  t.children.push(child);
  return {child,log:()=>output};
}
test("arresto improvviso e riavvio autonomo senza Monitor e blockchain",async t=>{
  const {file}=setup(t);
  const state=file("a.bin");
  const conf=file("a.json");
  fs.writeFileSync(conf,JSON.stringify({id:"A",source:"examples/recovery/contatore.cell",state,interval:100}));
  const args=["src/cellc/cli.mjs","serve",conf];
  const {child,log}=start(t,args);
  const counter=()=>Number(readState(state).cells[0].dream[0]?.output);
  await until(()=>fs.existsSync(state)&&counter()>=2,log);
  const done=once(child,"exit");
  child.kill("SIGKILL");
  await done;
  const value=counter(),id=readState(state).cells[0].runtime.address;
  const second=start(t,args);
  await until(()=>counter()>value,second.log);
  assert.equal(readState(state).cells[0].runtime.address,id);
});

test("il Monitor ripristina due processi dalla stessa generazione",async t=>{
  const {file}=setup(t);
  const machines=["A","B"].map(id=>{
    fs.writeFileSync(file(id+".json"),JSON.stringify({id,source:"examples/recovery/contatore.cell",state:file(id)}));
    return file(id+".json");
  });
  const manifest=file("epoch");
  fs.writeFileSync(file("group"),JSON.stringify({machines,interval:200,manifest}));
  const {log}=start(t,["src/cellc/monitor.mjs",file("group")]);
  await until(()=>fs.existsSync(manifest),log);
  const first=readState(manifest);
  const ids=g=>g.files.map(f=>readState(f+"."+g.epoch+".stage").cells[0].runtime.address);
  const initial=ids(first);
  const pid=Number(/Cell Machine A (\d+)/.exec(log())[1]);
  process.kill(pid,"SIGKILL");
  await until(()=>log().includes("Ripristino del gruppo") && log().split("Cell Machine B ").length>=3 &&
    readState(manifest).epoch!==first.epoch,log);
  assert.deepEqual(ids(readState(manifest)),initial);
});

test("solo il commit del Monitor rende visibile il blocco preparato",async t=>{
  const {file,store}=setup(t);
  const remote=store("replica");
  const url=await listen(t,remote);
  const config={id:"A",state:file("state"),chain:{key:file("key"),nodes:[url]}};
  const recovery=new Recovery(config);
  const ex=prepareExecution({cells:[createCell({name:"A",opcode:["SLEEP"]})]},undefined,{machine:{id:"A"}});
  const snapshot=await ex.freeze();
  recovery.save(snapshot,false,file("stage"));
  await recovery.replicate();
  assert.equal(remote.heads().length,0);
  recovery.commit();
  await recovery.pending;
  assert.equal(remote.heads().length,1);
  assert.equal(remote.heads()[0],readState(file("state")).hash);
});

test("dopo una partizione i due archivi mantengono le evoluzioni e scelgono la stessa vincitrice",async t=>{
  const {file,store}=setup(t);
  const remote=store("network");
  const node=await listen(t,remote);
  const chain={key:file("key"),nodes:[node]};
  const a=new Recovery({id:"A",state:file("left"),chain});
  const b=new Recovery({id:"A",state:file("right"),chain});
  const ex=prepareExecution({cells:[createCell({name:"A",opcode:["SLEEP"]})]},undefined,{machine:{id:"A"}});
  const left=await ex.freeze();
  a.save(left,true);
  await a.pending;
  const right=await b.load();
  for (const [image,value] of [[left,10],[right,40]]) {
    image.cells[0].dream=[{input:"0",output:String(value)}];
    image.cells[0].runtime.work=8;
    image.cells[0].runtime.elapsed=value;
  }
  a.nodes=[];
  b.nodes=[];
  a.save(left);
  b.save(right);
  await Promise.all([a.pending,b.pending]);
  a.nodes=b.nodes=[node];
  await a.replicate();
  await b.replicate();
  await a.replicate();
  a.resolve(left);
  b.resolve(right);
  assert.equal(left.cells[0].runtime.standby,false);
  assert.equal(right.cells[0].runtime.standby,true);
  assert.equal(right.cells[0].dream[0].output,"40");
  assert.equal(remote.heads().length,2);
});

test("CLI con due nodi indipendenti e destinazione priva di sorgente",async t=>{
  const {file,key}=setup(t);
  const launch=async(name,...nodes)=>{
    const instance=start(t,["src/cellc/blockchain.mjs",file(name),file("key.pub"),"0","127.0.0.1",...nodes]);
    await until(()=>/port: (\d+)/.test(instance.log()),instance.log);
    return "http://127.0.0.1:"+/port: (\d+)/.exec(instance.log())[1];
  };
  const n1=await launch("n1");
  const n2=await launch("n2",n1);
  function machine(name,url,source) {
    const state=file(name+".bin");
    const config={id:"C",state,source,interval:250,lease:10000,chain:{key:file("key"),nodes:[url]}};
    fs.writeFileSync(file(name),JSON.stringify(config));
    const instance=start(t,["src/cellc/cli.mjs","serve",file(name)]);
    let previous,cell,reader;
    function image() {
      if (!fs.existsSync(state)) return;
      const hash=readState(state).hash;
      if (hash!==previous) {
        reader ??= new Archive(state+".blocks",key.publicKey);
        cell=reader.read(hash,key).record.snapshot.cells[0];
        previous=hash;
      }
      return cell;
    }
    return {...instance,image};
  }
  const a=machine("first",n1,"examples/recovery/contatore.cell");
  await until(()=>Number(a.image()?.dream[0]?.output)>=2,a.log);
  await until(()=>fs.readdirSync(file("n2")).filter(s=>s.length===64).length>=2,a.log);
  const b=machine("second",n2);
  await until(()=>b.image()?.runtime.standby,b.log);
  assert.equal(b.image().runtime.address,a.image().runtime.address);
  assert.ok(Number(b.image().dream[0].output)>0);
  const done=once(a.child,"exit");
  a.child.kill("SIGKILL");
  await done;
  const last=Number(b.image().dream[0].output);
  await until(()=>!b.image().runtime.standby && Number(b.image().dream[0].output)>last,b.log);
});
