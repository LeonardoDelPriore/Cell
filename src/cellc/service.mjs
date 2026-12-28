import { MACHINE_VERSION } from "./version.mjs";
import fs from "node:fs";
import { Recovery } from "./recovery.mjs";
import { restoreExecution, runProgram } from "./run.mjs";

const monitored=()=>Boolean(process.send && process.env.CELL_MONITORED==="1");

export async function serve(config,devices={}) {
  const recovery=new Recovery(config);
  const image=await recovery.load();
  let execution;
  const options={...devices,machine:{id:config.id},onFailure:error=>{throw error;}};
  if (image) {
    execution=restoreExecution(image,options);
    if (!monitored()) execution.thaw();
  } else {
    if (!config.source) throw Error("Nessuna immagine disponibile per "+config.id);
    const source=fs.readFileSync(config.source,"utf8");
    runProgram(source,config.build ?? config.state+".build",undefined,{
      ...options,sourcePath:config.source,onExecution:ex=>{execution=ex;}
    }).catch(error=>{console.error(error);process.exit(1);});
    if (!execution) throw Error("Avvio del programma fallito");
  }
  return supervise(recovery,{
    pause:()=>execution.freeze(),
    apply(snapshot) {
      // Rebuild only when changing active copies. Existing continuations
      // otherwise stay attached to their own scheduler and local devices.
      execution=restoreExecution(snapshot,options);
    },
    resume:()=>execution.thaw()
  });
}

// Independent local checkpoints or a Monitor barrier over IPC. Never resume
// while another checkpoint is being serialized.
export async function supervise(recovery,adapter) {
  let paused=false, timer, queue=Promise.resolve(), stopping=false;
  function report(snapshot) {
    if (!process.connected) return;
    const cells=snapshot.kind==="execution" ? snapshot.cells :
      snapshot.sessions.flatMap(session=>session.replicas.flatMap(r=>r.snapshot.cells));
    process.send({action:"telemetry",machine:recovery.id,version:MACHINE_VERSION,
      monitor:process.env.CELL_MONITOR_ID,cells:cells.length,standby:cells.filter(c=>c.runtime.standby).length,
      blockchain:[...recovery.activeNodes].map(url=>new URL(url).origin),
      memoryMB:Math.ceil(process.memoryUsage().rss/1048576),time:Date.now()});
  }
  async function checkpoint(stopped=false,file) {
    const snapshot=await adapter.pause();
    paused=true;
    if (recovery.store && recovery.head) {
      const before=JSON.stringify(snapshot);
      recovery.resolve(snapshot);
      if (JSON.stringify(snapshot)!==before) adapter.apply(snapshot);
    }
    recovery.save(snapshot,stopped,file);
    report(snapshot);
    return snapshot;
  }
  function resume() {
    if (paused) adapter.resume();
    paused=false;
  }
  function schedule(action) {
    queue=queue.then(action).catch(error=>{console.error(error);process.exit(1);});
  }
  const stop=()=>schedule(async()=>{
    if (stopping) return;
    stopping=true;
    clearTimeout(timer);
    if (monitored()) process.exit(0);
    if (!paused) await checkpoint(true);
    await recovery.pending;
    if (recovery.store) await recovery.replicate();
    process.exit(0);
  });
  process.on("SIGINT",stop);
  process.on("SIGTERM",stop);
  if (monitored()) {
    process.on("message",message=>schedule(async()=>{
      if (message.action==="prepare" && !paused) {
        await checkpoint(false,message.file);
        process.send({ready:message.epoch});
      } else if (message.action==="resume") {
        recovery.commit();
        resume();
      }
      else if (message.action==="stop") process.exit(0);
    }));
    process.once("disconnect",()=>process.exit(1));
    process.send({started:recovery.id});
  } else {
    // Start the next interval after resuming. Slow disk or signature
    // verification must never queue successive freezes ahead of a DELAY.
    const tick=()=>schedule(async()=>{
      if (stopping) return;
      await checkpoint();
      resume();
      timer=setTimeout(tick,recovery.interval);
    });
    tick();
  }
  if (process.send && !monitored()) {
    process.on("message",msg=>{if (msg.action==="stop") stop();});
    process.once("disconnect",stop);
    process.send({action:"ready"});
  }
  console.log("Cell Machine",recovery.id,process.pid);
}
