import {capture,unpackExecution} from "./checkpoint.mjs";
import {isDeepStrictEqual} from "node:util";
import {createCell, runLiving} from "./cell.mjs";
import {encodeValue} from "./cell1.mjs";

// A fresh, finite program, no external inputs, time sources or live services.
function closed(loaded,live) {
  return (live || !loaded.checkpoint) && loaded.cells.length<=128 &&
    loaded.cells.reduce((n,c)=>n+c.entanglements.output.filter(b=>b.to).length,0)<=256 &&
    loaded.cells.every(c=>
    !c.runtime && !c.growth && !c.areas.Fitness && !c.cycleModes.includes("cyclic") &&
    (!c.device || (live ? ["NATURAL","KEYBOARD","MOUSE","VIDEO","PRINTER"] : ["VIDEO","PRINTER"]).includes(c.device)) &&
    c.genotype.every(line=>(live || !/\bCLONE\b/.test(line)) && !/\b(?:ADDRESS|TIME|AGE|STATE|KERNEL\[|CELL|APOPTOSIS|FITNESS|DELAY|WAKE|SOUND|OBSERVE|BRIDGE)\b|^ADD DREAM$|(?:INPUT|OUTPUT)\(/.test(line)) &&
    c.entanglements.output.every(b=>!b.dynamic && !b.observed && !b.conversion && !b.operation));
}

function transparent(c) {
  const {input,output}=c.entanglements;
  const a=input[0], b=output[0];
  return !c.device && !c.areas.Dream.length && !c.replicaOf && !c.replicaGroup &&
    ["OUTPUT = INPUT;SLEEP","IF AVAILABLE(INPUT) == 0 : SLEEP;OUTPUT = INPUT;SLEEP"].includes(c.genotype.join(";")) &&
    input.length===1 && output.length===1 && a.from && b.to && a.from!==b.to &&
    !a.from.replicaGroup && !a.from.replicaOf && a.from!==c && b.to!==c && !a.branches && !b.branches && !a.feedback && !b.feedback &&
    a.from.entanglements.output.includes(a) && b.to.entanglements.input.includes(b);
}

function bypass(loaded,relay) {
  const a=relay.entanglements.input[0],b=relay.entanglements.output[0];
  const ports=b.to.entanglements.input;
  ports[ports.indexOf(b)]=a;
  a.to=b.to;
  a.continues=b.continues;
  // The upstream source determines how delivery is scheduled. A device
  // already dispatches this bond and must not also take a direct route.
  for (const clone of loaded.cells) if (clone.replicaOf===a.to.name) {
    const inlet=clone.entanglements.input[ports.indexOf(a)];
    if (inlet) inlet.from=a.from;
  }
  relay.entanglements.input=[];
  relay.entanglements.output=[];
  relay.thread.running=false;
  if (Array.isArray(loaded.entry) && loaded.entry.every(Array.isArray)) loaded.entry=loaded.entry.map(group=>group.filter(name=>name!==relay.name)).filter(g=>g.length);
}

function joinWaits(cells) {
  const match=/^WAIT DREAM\[\d+\] != NULL$/;
  for (const cell of cells) {
    if (cell.replicaOf || cell.replicaGroup || cell.kernelImages?.some(Boolean)) continue;
    const lines=cell.genotype;
    const i=lines.findIndex((line,i)=>i && match.test(line) && match.test(lines[i-1]));
    if (i<0) continue;
    const opcode=lines.slice();
    opcode.splice(i-1,2,lines[i-1]+" AND "+lines[i].slice(5));
    const updated=createCell({name:cell.name,opcode});
    cell.kernelAncestor=lines;
    cell.genotype=opcode;
    cell.kernels=updated.kernels;
    cell.cycleModes=updated.cycleModes;
    cell.areas.Kernel=updated.areas.Kernel;
    return true;
  }
  return false;
}

function shape(cells) {
  let links=0,waits=0,bytes=0;
  for (const c of cells) {
    if (c.ordinatore) continue;
    for (const b of c.entanglements.output) if (b.to) {
      links++;
      bytes+=encodeValue([String(cells.indexOf(c)+1),String(cells.indexOf(b.to)+1)]).length;
    }
    for (const code of c.genotype.join("\n").split("\nBEGIN KERNEL\n")) {
      if (!code) continue;
      const lines=code.split("\n");
      waits+=lines.filter(line=>line.startsWith("WAIT ")).length;
      bytes+=encodeValue({type:"cell-code",code:lines.join("; ")+";"}).length;
    }
  }
  return {links,waits,bytes};
}

// Only the unexecuted winning graph can escape this function. Simulations
// receive neither the application's callbacks nor its Bridge or file handles.
async function simulate(initial,prepare,budget,live) {
  const loaded=structuredClone(initial), cells=loaded.cells;
  const metrics=shape(cells), effects=[], controller=new AbortController();
  const flows=new Map();
  const timer=setTimeout(()=>controller.abort(new Error("network trial timeout")),1500);
  let steps=0,peak=0,work=0;
  const start=process.cpuUsage();
  try {
    let execution;
    const bridge=live && recordedBridge(live,(cell,event)=>execution.replayOutput(cell,event));
    execution=prepare(loaded,undefined,{
      signal:controller.signal,autonomous:true,networkFitness:false,
      events:live ? [live.event] : [],
      machine:{id:loaded.checkpoint?.machine,bridge,waitAlarmMs:0,idleApoptosisMs:0},
      output:(cell,line,value)=>effects.push([cell.name,structuredClone(value)]),
      trace:event=>{
        if (++work>budget*10 || effects.length>1024 || event.kind==="alarm") throw new Error("network trial budget");
        if (event.kind==="kernel" && ++steps>budget) throw new Error("network trial steps");
        if (event.kind==="fifo") {
          if (!flows.has(event.cell)) flows.set(event.cell,[]);
          flows.get(event.cell).push(structuredClone([event.port,event.stimulus]));
        }
        if (event.kind==="fifo" || event.kind==="kernel") {
          let pending=0;
          for (const c of cells) if (c.runtime)
            for (const port of [...c.runtime.input,...c.runtime.output]) pending+=port?.bytes??0;
          peak=Math.max(peak,pending);
        }
      }
    });
    const {deliver,drain,active}=execution;
    if (live) {
      for (const cell of cells) cell.runtime.frozen=false;
      await execution.receiveEvents();
    } else await runLiving(cells,null,deliver,loaded.entry);
    await drain();
    active.throwIfAborted();
    if (live && !bridge.complete()) return null;
    if (controller.signal.aborted || !effects.length || cells.length!==initial.cells.length) return null;
    const state=cells.map(c=>{
      const r=c.runtime;
      if (r.kernels.some(k=>k.state==="WAITING") ||
          [...r.input,...r.output].some(p=>p?.fifo.length)) throw new Error("unfinished trial");
      return {flows:flows.get(c),dream:c.areas.Dream.map(row=>[row.input,row.output]),
        input:r.input.map(p=>[p?.key,p?.last]),output:r.output.map(p=>[p?.key,p?.last])};
    });
    const cpu=process.cpuUsage(start);
    return {effects,state,metrics:{...metrics,steps,peak,cpu:cpu.user+cpu.system}};
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

function better(a,b) {
  return a.links<=b.links && a.waits<=b.waits && a.steps<=b.steps &&
    a.peak<=b.peak && a.bytes<=b.bytes && a.cpu<=b.cpu+b.cpu/4+32000 &&
    (a.links<b.links || a.waits<b.waits);
}

export async function selectNetwork(initial,prepare,budget=10000,live) {
  const report={plan:0,tested:0};
  let winner=initial;
  if (!closed(initial,live) || !Number.isInteger(budget) || budget<1 || budget>10000) return {winner,report};
  const relay=initial.cells.findIndex(transparent);
  if (relay<0 && !initial.cells.some(c=>c.kernels.some(k=>k.some((s,i)=>s.wait && k[i-1]?.wait))))
    return {winner,report};
  let base;
  try { base=await simulate(initial,prepare,budget,live); } catch { return {winner,report}; }
  if (!base || (live && !isDeepStrictEqual(base.effects,live.effects)) || (live && !isDeepStrictEqual(base.state.map(({flows,...s})=>s),live.actual))) return {winner,report};
  report.baseline=report.best=base.metrics;
  for (const mask of [1,2,3]) {
    if ((mask&1) && relay<0) continue;
    try {
      const candidate=structuredClone(initial);
      if (mask&1) bypass(candidate,candidate.cells[relay]);
      if ((mask&2) && !joinWaits(candidate.cells)) continue;
      report.tested++;
      const trial=await simulate(candidate,prepare,budget,live);
      if (!trial || !isDeepStrictEqual(trial.effects,base.effects) ||
          !base.state.every((state,i)=>(mask&1) && i===relay
            ? isDeepStrictEqual(state.dream,trial.state[i].dream)
            : isDeepStrictEqual(state,trial.state[i])) ||
          !better(trial.metrics,base.metrics) || !better(trial.metrics,report.best)) continue;
      report.best=trial.metrics;
      report.plan=mask;
      winner=candidate;
    } catch { /* Discard an incomplete replay. */ }
  }
  return {winner,report};
}


// A live trial never owns the application's sockets. Each remote request
// must match a completed delivery, including address, input slot and value.
function recordedBridge(window,emit) {
  let index=0;
  return {
    has:id=>window.peers.includes(id),
    complete:()=>index===window.requests.length,
    async deliver(cell,slot,stimulus) {
      const row=window.requests[index++];
      if (!row?.answer || row.address!==cell.runtime.address || row.machine!==cell.runtime.machine ||
          slot!==row.slot || !isDeepStrictEqual(row.stimulus,stimulus))
        throw new Error("Remote transcript mismatch");
      for (const event of row.events) emit(cell,structuredClone(event));
      return structuredClone(row.answer);
    }
  };
}

function quiescent(cells) {
  return cells.every(c=>{
    const r=c.runtime;
    return r && !r.frozen && !r.retired && !r.standby && !r.preparing && !r.busy &&
      !r.settling && !r.pending.length && !r.arrivals.length &&
      r.kernels.every(k=>!k.cycle && !k.queued && !k.scheduled && k.state!=="WAITING") &&
      [...r.input,...r.output].every(p=>!p || (!p.fifo.length && !p.tail && !p.remoteDepth));
  });
}

function observedState(c) {
  const r=c.runtime;
  return {dream:c.areas.Dream.map(row=>[row.input,row.output]),
    input:r.input.map(p=>[p?.key,p?.last]),output:r.output.map(p=>[p?.key,p?.last])};
}

export function liveFitness(loaded,machine,prepare,isQuiet,signal,trace) {
  const cells=loaded.cells;
  const stats={windows:0,remote:0,plan:0};
  loaded.liveFitness=stats;
  let previous,window,revision=0;
  const idle=()=>!signal.aborted && isQuiet() && quiescent(cells);
  const snapshot=()=>capture(machine,cells,true);
  function invalidate() { previous=window=undefined; revision++; }
  return {
    invalidate,
    begin(event) {
      if (!idle() || cells.length>128 || (!cells.some(transparent) &&
          !cells.some(c=>c.kernels.some(k=>k.some((s,i)=>s.wait && k[i-1]?.wait))))) {
        invalidate(); return;
      }
      try {
        const initial=unpackExecution(snapshot());
        for (const c of initial.cells) c.replicaGroup=initial.cells.some(other=>other.replicaOf===c.name);
        window={initial,event:structuredClone(event),requests:[],effects:[],
          peers:[...new Set(cells.map(c=>c.runtime.machine).filter(id=>id!==machine.id && machine.bridge?.has(id)))]};
      } catch { invalidate(); }
    },
    output(cell,value) {
      if (!window) return;
      if (window.effects.length>=1024) { invalidate(); return; }
      try { window.effects.push([cell.name,structuredClone(value)]); }
      catch { invalidate(); }
    },
    request(cell,slot,stimulus) {
      if (!window) return;
      if (window.requests.length>=128) { invalidate(); return; }
      const row={address:cell.runtime.address,machine:cell.runtime.machine,slot,
        stimulus:structuredClone(stimulus),events:[]};
      window.requests.push(row);
      return row;
    },
    receive(cell,event) {
      if (!window) { invalidate(); return; }
      const row=window.requests.findLast(r=>r.address===cell.runtime.address);
      if (event.type==="failure" || (event.type==="output" && (!row || row.events.length>=256))) {
        invalidate(); return;
      }
      if (event.type==="output") row.events.push(structuredClone(event));
    },
    awaitingPeer:()=>Boolean(window?.requests.length),
    async finish() {
      const sample=window;
      window=undefined;
      if (!sample || !idle() || sample.initial.cells.length!==cells.length ||
          sample.requests.some(r=>!r.answer)) { invalidate(); return; }
      const epoch=revision;
      try {
        const end=snapshot();
        sample.actual=structuredClone(cells.map(observedState));
        const {report,winner}=await selectNetwork(sample.initial,prepare,10000,sample);
        if (!idle() || epoch!==revision || !isDeepStrictEqual(end,snapshot())) { invalidate(); return; }
        stats.windows++;
        stats.remote+=sample.requests.length;
        stats.last=report;
        if (!report.plan) { previous=undefined; return; }
        const graph=cells.map(c=>[c.runtime.address,c.genotype,
          c.entanglements.output.map(b=>b.to?.runtime.address)]);
        if (!previous || previous.plan!==report.plan || !isDeepStrictEqual(previous.graph,graph) ||
            (sample.peers.length && !previous.remote && !sample.requests.length)) {
          previous={plan:report.plan,graph:structuredClone(graph),remote:sample.requests.length};
          return;
        }
        // No await below this point. Keep live identities, timers, FIFOs,
        // Dream and link sessions. Only install tested definitions/edges.
        const index=sample.initial.cells.findIndex(transparent);
        if ((report.plan&1) && (index<0 || !transparent(cells[index]))) return;
        if (report.plan&2) for (const [k,c] of cells.entries()) {
          const chosen=winner.cells[k];
          if (isDeepStrictEqual(c.genotype,chosen.genotype)) continue;
          c.kernelAncestor=c.genotype;
          c.genotype=chosen.genotype;
          c.kernels=chosen.kernels;
          c.cycleModes=chosen.cycleModes;
          c.areas.Kernel=chosen.areas.Kernel;
        }
        if (report.plan&1) bypass(loaded,cells[index]);
        stats.plan=report.plan;
        previous=undefined;
        trace?.({kind:"network-fitness",stimulus:structuredClone(stats)});
      } catch { invalidate(); }
    }
  };
}
