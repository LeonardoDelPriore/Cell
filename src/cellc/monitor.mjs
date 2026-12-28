import fs from "node:fs";
import path from "node:path";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readState, writeState } from "./checkpoint.mjs";

const {machines,manifest,interval=5000,timeout=60000}=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const configs=machines.map(file=>JSON.parse(fs.readFileSync(file,"utf8")));
const files=configs.map(c=>path.resolve(c.state));
if (!files.length || new Set(files).size!==files.length || new Set(configs.map(c=>c.id)).size!==files.length ||
    files.includes(path.resolve(manifest)) || !Number.isSafeInteger(interval) || interval<50)
  throw Error("Gruppo di Machine non valido");
fs.mkdirSync(path.dirname(manifest),{recursive:true});
let children=[],epoch,previous,timer,deadline,stopping=false,restarting=false;
const stage=(file,token)=>file+"."+token+".stage";
function restoreGroup() {
  if (!fs.existsSync(manifest)) return;
  const state=readState(manifest);
  if (state.kind!=="group" || !/^[a-f0-9-]{36}$/.test(state.epoch) ||
      JSON.stringify(state.files)!==JSON.stringify(files)) throw Error("Gruppo incompatibile");
  previous=state.epoch;
  const images=files.map(file=>readState(stage(file,previous)));
  images.forEach((image,i)=>{
    if (image.machine!==configs[i].id) throw Error("Identità Machine diversa");
  });
  images.forEach((image,i)=>writeState(files[i],image));
}
let hold, release, expedite;
function resumeGroup() {
  clearTimeout(deadline);
  hold=null;
  for (const member of children) if (member.connected) member.send({action:"resume"});
  release=null;
  timer=setTimeout(expedite,interval);
}
if (process.send) {
  process.on("message",msg=>{
    if (msg.action==="stop") return shutdown();
    if (msg.action==="pin" && !hold && !restarting && expedite) {
      hold=msg.id;
      if (!epoch) {clearTimeout(timer);expedite();}
    }
    if (msg.action==="release" && hold===msg.id) {
      hold=null;
      release?.();
    }
  });
  process.once("disconnect",shutdown);
}
function start() {
  if (stopping) return;
  restoreGroup();
  restarting=false;
  const ready=new Set(),prepared=new Set();
  function prepare() {
    epoch=randomUUID();
    prepared.clear();
    deadline=setTimeout(restart,timeout);
    children.forEach((child,i)=>child.send({action:"prepare",epoch,file:stage(files[i],epoch)}));
  }
  children=machines.map((file,i)=>{
    const child=fork(new URL("./cli.mjs",import.meta.url),["serve",file],{
      env:{...process.env,CELL_MONITORED:"1"},windowsHide:true
    });
    child.on("message",msg=>{
      if (restarting || stopping) return;
      if (msg.action==="telemetry" && process.connected) process.send(msg);
      if (msg.started===configs[i].id) {
        ready.add(child);
        if (ready.size===machines.length) {clearTimeout(deadline);expedite=prepare;prepare();}
      } else if (epoch && msg.ready===epoch) {
        prepared.add(child);
        if (prepared.size!==machines.length) return;
        clearTimeout(deadline);
        writeState(manifest,{format:"cell-1",kind:"group",epoch,files});
        // Keep each standalone recovery path on the same committed cut.
        files.forEach(file=>writeState(file,readState(stage(file,epoch))));
        console.log("Checkpoint",epoch);
        process.send?.({action:"checkpoint",epoch,ids:configs.map(c=>c.id)});
        if (previous) for (const file of files) fs.rmSync(stage(file,previous),{force:true});
        previous=epoch;
        epoch=null;
        if (hold) {
          const pinned=files.map(file=>readState(stage(file,previous)));
          writeState(manifest+"."+hold+".pin",{format:"cell-1",kind:"pin",files,images:pinned});
          release=resumeGroup;
          deadline=setTimeout(resumeGroup,timeout);
          process.send({action:"pinned",id:hold});
        } else resumeGroup();
      }
    });
    child.on("error",restart);
    child.once("exit",restart);
    return child;
  });
  deadline=setTimeout(restart,timeout);
}
function restart() {
  if (restarting || stopping) return;
  restarting=true;
  expedite=null; hold=null; release=null; epoch=null;
  clearTimeout(timer);
  clearTimeout(deadline);
  console.error("Ripristino del gruppo",previous ?? "iniziale");
  Promise.all(children.map(child=>new Promise(resolve=>{
    if (child.exitCode!==null || child.signalCode!==null) return resolve();
    child.once("exit",resolve);
    child.kill("SIGKILL");
  }))).then(()=>setTimeout(start,500));
}
function shutdown() {
  if (stopping) return;
  stopping=true;
  if (process.connected) process.disconnect();
  clearTimeout(timer);
  clearTimeout(deadline);
  for (const child of children) if (child.connected) child.send({action:"stop"});
}
process.on("SIGTERM",shutdown);
process.on("SIGINT",shutdown);
start();
