import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import { fork } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { readState, writeState } from "./checkpoint.mjs";
import { hash, json, createIdentity, signed, checked, readBody, call, resources, permit, validatePolicy } from "./federation.mjs";

const [file,target]=process.argv.slice(2);
if (file==="keygen") {createIdentity(target);process.exit(0);}
const config=json(file);
const {id,group,state,address="127.0.0.1",port=5390,relay,heartbeat=5000,expiry=86400000}=config;
const identity=json(config.identity), self=hash(identity.key);
const dir=path.dirname(state);
fs.mkdirSync(dir,{recursive:true});
if (!id || !identity.token || heartbeat<250 || expiry<heartbeat*4) throw Error("Configurazione Monitor non valida");
const groupConfig=group && json(group);
const machines=group ? groupConfig.machines.map(json) : [];
const peers=new Map((config.peers ?? []).map(peer=>{
  const key=fs.readFileSync(peer.key,"utf8");
  return [peer.id,{...peer,key,fingerprint:hash(key)}];
}));
const nodeProfiles=new Map((config.nodes ?? []).map(n=>[n.id,n]));
const profiles=(config.recover ?? []).map(p=>{
  const machine=json(p.config);
  if (!peers.has(p.from) || !machine.chain || machine.source || !machine.state ||
      machines.some(m=>m.id===machine.id || path.resolve(m.state)===path.resolve(machine.state)))
    throw Error("Profilo di recupero non valido");
  return {...p,machine};
}).sort((a,b)=>(b.priority??0)-(a.priority??0));
const limits=validatePolicy({max:8,freeMB:128,diskMB:64,cores:1,cpu:100,...config.limits,mode:"CONDITIONAL"});
const db=fs.existsSync(state)?readState(state):{format:"cell-1",kind:"fleet",id,
  policy:{...limits,mode:"MANUAL"},rules:{},last:{},paused:[],pins:{}};
if (db.kind!=="fleet" || db.id!==id) throw Error("Stato Monitor incompatibile");
const persist=()=>writeState(state,db);
const rule=peer=>db.rules[peer.fingerprint] ?? {};
const services=new Map(),alarms=new Map(),pending=new Map(),used=new Map();
let shutting=false;
const serviceName=m=>"machine/"+m.id;
function launch(name,script,args,ids=[]) {
  if (shutting || services.has(name)) throw Error("Servizio già attivo o in chiusura");
  const env={...process.env,CELL_MONITOR_ID:id,CELL_MONITOR_URL:config.url ?? ""};
  delete env.CELL_MONITORED;
  const child=fork(new URL(script,import.meta.url),args,{env,windowsHide:true});
  const item={name,child,ready:false,ids,reports:new Map()};
  services.set(name,item);
  alarms.delete(name);
  child.on("message",msg=>{
    if (msg.action==="telemetry" && ids.includes(msg.machine)) item.reports.set(msg.machine,msg);
    if (msg.action==="checkpoint" || msg.action==="ready") {
      item.confirm?.();
      item.ready=true;
      item.time=Date.now();
      item.epoch=msg.epoch;
    }
    if (msg.action==="pinned") pending.get(msg.id)?.();
  });
  child.once("error",error=>alarms.set(name,error.message));
  child.once("exit",code=>{
    item.fail?.(Error("Processo terminato durante il ripristino"));
    services.delete(name);
    if (!item.stopping) alarms.set(name,"Uscita imprevista "+code);
  });
}
async function stop(name) {
  const item=services.get(name);
  if (!item || item.stopping) throw Error("Servizio non attivo");
  item.stopping=true;
  const exited=once(item.child,"exit",{signal:AbortSignal.timeout(20000)});
  item.child.send({action:"stop"});
  await exited;
}
function start(name) {
  if (name==="monitor" && group)
    return launch(name,"monitor.mjs",[group],machines.map(m=>m.id));
  const n=nodeProfiles.get(name.slice(5));
  if (name.startsWith("node/") && n)
    return launch(name,"blockchain.mjs",[n.dir,n.key,String(n.port),n.address??"127.0.0.1",...(n.nodes??[])]);
  throw Error("Profilo assente");
}
function presence() {
  const active=services.get("monitor")?.ready===true;
  const grants=[];
  if (active) for (const peer of peers.values()) {
    for (const machine of rule(peer).delegate ?? [])
      grants.push(hash(peer.fingerprint+"/"+machine));
  }
  return signed(identity,{type:"presence",time:Date.now(),active,grants});
}
function condition(profile,manual=false) {
  const peer=peers.get(profile.from), last=db.last[peer.fingerprint], m=profile.machine;
  if (!rule(peer).accept || !last?.grants.includes(hash(self+"/"+m.id))) return "Delega assente";
  const age=Date.now()-last.time;
  if (age<3*heartbeat) return "Monitor di origine raggiungibile";
  if (age>expiry) return "Delega scaduta";
  if (!manual && db.paused.includes(m.id)) return "Sospesa da Studio";
  const count=[...services.values()].reduce((s,v)=>s+v.ids.length,0);
  const targetDir=path.dirname(m.state);
  fs.mkdirSync(targetDir,{recursive:true});
  return permit(db.policy,resources(targetDir),count,limits,manual);
}
function takeover(profile,manual=false) {
  if (!profile) throw Error("Profilo non autorizzato");
  const error=condition(profile,manual);
  if (error) throw Error(error);
  const name=serviceName(profile.machine);
  if (manual) {
    db.paused=db.paused.filter(id=>id!==profile.machine.id);
    persist();
  }
  launch(name,"cli.mjs",["serve",profile.config],[profile.machine.id]);
}
async function poll() {
  if (shutting) return;
  if (relay) void call(relay,"/"+self,presence()).catch(e=>alarms.set("directory",e.message));
  await Promise.all([...peers.values()].map(async peer=>{
    const key=peer.fingerprint;
    const sources=[];
    if (peer.url) sources.push(call(peer.url,"/presence"));
    if (relay) sources.push(call(relay,"/"+key));
    const replies=await Promise.allSettled(sources);
    for (const result of replies) {
      if (result.status!=="fulfilled") continue;
      try {
        const data=checked(result.value,peer.key,"presence",Math.max(30000,3*heartbeat));
        if (data.time>(db.last[key]?.time??0) && Array.isArray(data.grants)) {
          db.last[key]=data;
          persist();
        }
      } catch (error) {alarms.set(peer.id,error.message);}
    }
  }));
  for (const profile of profiles) {
    const name=serviceName(profile.machine);
    if (services.has(name) || db.policy.mode==="MANUAL") continue;
    try { if (!condition(profile)) takeover(profile); }
    catch (error) {alarms.set(name,error.message);}
  }
  if (db.decision && !busy) await finishDecision().catch(error=>alarms.set("gruppo",error.message));
  setTimeout(poll,heartbeat).unref();
}

function pin(epoch) {
  const item=services.get("monitor");
  if (!item?.ready || item.stopping || pending.size) throw Error("Monitor occupato o inattivo");
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(epoch);reject(Error("Timeout salvataggio"));},15000);
    pending.set(epoch,()=>{clearTimeout(timer);pending.delete(epoch);resolve();});
    item.child.send({action:"pin",id:epoch});
  });
}
function pinFile(epoch) {
  if (!group || typeof epoch!=="string" || !/^[0-9a-f-]{36}$/.test(epoch)) throw Error("Generazione non valida");
  return groupConfig.manifest+"."+epoch+".pin";
}
async function local(action,epoch,owner) {
  const file=pinFile(epoch);
  if (action==="pin") {
    await pin(epoch);
    db.pins[epoch]=owner;
    persist();
    return;
  }
  if (action==="release") {
    if (db.pins[epoch]===owner) services.get("monitor")?.child.send({action:"release",id:epoch});
    return;
  }
  if (db.pins[epoch]!==owner) throw Error("Generazione non autorizzata");
  const saved=readState(file);
  const files=machines.map(m=>path.resolve(m.state));
  if (saved.kind!=="pin" || JSON.stringify(saved.files)!==JSON.stringify(files) ||
      saved.images.some((image,i)=>image.machine!==machines[i].id)) throw Error("Gruppo modificato");
  if (action==="verify") return;
  if (action!=="restore") throw Error("Operazione sconosciuta");
  if (services.has("monitor")) await stop("monitor");
  const token=randomUUID();
  saved.images.forEach((image,i)=>writeState(files[i]+"."+token+".stage",image));
  writeState(groupConfig.manifest,{format:"cell-1",kind:"group",epoch:token,files});
  start("monitor");
  const item=services.get("monitor");
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Timeout avvio del gruppo")),20000);
    item.confirm=()=>{clearTimeout(timer);resolve();};
    item.fail=error=>{clearTimeout(timer);reject(error);};
  });
}
async function remote(peer,action,epoch,tx) {
  if (!peer) return local(action,epoch,self);
  const nonce=randomUUID();
  const packet=signed(identity,{type:"coordinate",time:Date.now(),to:peer.fingerprint,nonce,action,epoch,tx});
  const reply=checked(await call(peer.url,"/coordinate",packet,null,30000),peer.key,"receipt",60000);
  if (reply.nonce!==nonce) throw Error("Conferma non valida");
}
async function incoming(body) {
  const peer=[...peers.values()].find(p=>p.key===body.key);
  if (!peer || !rule(peer).coordinate) throw Error("Coordinamento non autorizzato");
  const data=checked(body,peer.key,"coordinate");
  for (const [k,v] of used) if (Date.now()-v>60000) used.delete(k);
  if (data.to!==self || used.has(data.nonce)) throw Error("Richiesta ripetuta");
  used.set(data.nonce,Date.now());
  if (data.action!=="restore" || db.applied!==data.tx) {
    await local(data.action,data.epoch,peer.fingerprint);
    if (data.action==="restore") {db.applied=data.tx;persist();}
  }
  return signed(identity,{type:"receipt",time:Date.now(),nonce:data.nonce});
}
let busy=false;
async function finishDecision() {
  busy=true;
  try {
    const d=db.decision;
    for (const name of [...d.remaining]) {
      const peer=name===id?null:peers.get(name);
      if (name!==id && !peer) throw Error("Monitor rimosso dal gruppo");
      await remote(peer,"restore",d.epoch,d.tx);
      d.remaining=d.remaining.filter(x=>x!==name);
      persist();
    }
    delete db.decision;
    alarms.delete("gruppo");
    persist();
  } finally {busy=false;}
}
async function coordinate(action,names) {
  if (busy || db.decision) throw Error("Ripristino già in corso");
  if (action==="restore") {
    if (!db.shared) throw Error("Nessuna generazione comune");
    const {epoch,members}=db.shared;
    if (members.some(name=>name!==id && !peers.has(name))) throw Error("Monitor mancante");
    busy=true;
    try {
      await Promise.all(members.map(name=>remote(name===id?null:peers.get(name),"verify",epoch)));
    } finally {busy=false;}
    db.decision={tx:randomUUID(),epoch,remaining:members.slice()};
    persist();
    return finishDecision();
  }
  if (!Array.isArray(names) || !names.length || !names.every(name=>peers.get(name)?.url))
    throw Error("Selezionare i Monitor remoti");
  const members=[null,...new Set(names.map(name=>peers.get(name)))];
  const epoch=randomUUID();
  busy=true;
  try {
    const results=await Promise.allSettled(members.map(peer=>remote(peer,"pin",epoch)));
    const failed=results.find(r=>r.status==="rejected");
    if (failed) throw failed.reason;
    db.shared={epoch,members:[id,...new Set(names)]};
    persist();
  } finally {
    await Promise.allSettled(members.map(peer=>remote(peer,"release",epoch)));
    busy=false;
  }
}
function status() {
  return {id,fingerprint:self,policy:db.policy,usage:resources(dir),limits,
    shared:db.shared,decision:db.decision,alarms:[...alarms],
    services:[...(group?["monitor"]:[]),...[...nodeProfiles.keys()].map(n=>"node/"+n),
      ...new Set(profiles.map(p=>serviceName(p.machine)))].map(name=>{
      const item=services.get(name);
      return {name,pid:item?.child.pid,ready:item?.ready,ids:item?.ids,time:item?.time,epoch:item?.epoch};
    }),
    reports:[...services.values()].flatMap(s=>[...s.reports.values()]),
    machines:machines.map(m=>({machine:m.id,nodes:(m.chain?.nodes??[]).map(u=>new URL(u).origin)})),
    peers:[...peers.values()].map(p=>({id:p.id,fingerprint:p.fingerprint,direct:Boolean(p.url),
      time:db.last[p.fingerprint]?.time,active:db.last[p.fingerprint]?.active,...rule(p)})),
    recover:profiles.map(p=>({id:p.machine.id,from:p.from,reason:condition(p,true)}))};
}
async function admin(msg) {
  const {action,name}=msg;
  if (action==="policy") {db.policy=validatePolicy(msg.policy);persist();}
  else if (action==="trust") {
    const peer=peers.get(name);
    if (!peer || !Array.isArray(msg.delegate) || !msg.delegate.every(x=>machines.some(m=>m.id===x))) throw Error("Delega non valida");
    db.rules[peer.fingerprint]={delegate:msg.delegate,accept:msg.accept===true,coordinate:msg.coordinate===true};
    persist();
  } else if (action==="start") start(name);
  else if (action==="stop") {
    if (name.startsWith("machine/")) {db.paused.push(name.slice(8));persist();}
    await stop(name);
  } else if (action==="recover") takeover(profiles.find(p=>p.machine.id===name && p.from===msg.from),true);
  else if (action==="pin" || action==="restore") await coordinate(action,msg.members);
  else if (action!=="status") throw Error("Comando non previsto");
  return status();
}
const handler=async(req,res)=>{
  res.setHeader("Content-Type","application/json");
  res.setHeader("Cache-Control","no-store");
  try {
    if (req.method==="GET" && req.url==="/presence") return res.end(JSON.stringify(presence()));
    if (req.method!=="POST" || req.headers["content-type"]!=="application/json") return res.writeHead(403).end();
    if (req.url==="/coordinate") return res.end(JSON.stringify(await incoming(await readBody(req))));
    const expected=Buffer.from("Bearer "+identity.token), supplied=Buffer.from(req.headers.authorization??"");
    if (req.url!=="/admin" || supplied.length!==expected.length || !timingSafeEqual(supplied,expected)) return res.writeHead(403).end();
    res.end(JSON.stringify(await admin(await readBody(req))));
  } catch (error) {res.end(JSON.stringify({error:error.message}));}
};
const server=address==="127.0.0.1"?http.createServer(handler):https.createServer({
  key:fs.readFileSync(config.tls.key),cert:fs.readFileSync(config.tls.cert),minVersion:"TLSv1.3"
},handler);
for (const name of config.autostart??[]) start(name);
server.listen(port,address,()=>{
  console.log("Cell Monitor",id,server.address().port);
  poll();
});
async function shutdown() {
  shutting=true;
  server.close();
  await Promise.allSettled([...services.keys()].map(stop));
  process.exit();
}
if (process.send) process.once("disconnect",shutdown);
process.on("SIGINT",shutdown);
process.on("SIGTERM",shutdown);
