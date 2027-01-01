import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { createCell, openThreads } from "./cell.mjs";
import { CellError } from "./error.mjs";

const signature = Buffer.from("CELLSAVE1\n");
const pick = (obj,keys) => Object.fromEntries(keys.split(" ").filter(k=>obj[k]!==undefined).map(k=>[k,obj[k]]));
const sides = ["input","output"];

// JSON and the portable compressed representation share a versioned schema.
export function writeState(file,state) {
  const tmp = file+"."+randomUUID()+".tmp";
  const data = file.endsWith(".json") ? JSON.stringify(state,null,2)+"\n"
    : Buffer.concat([signature,deflateRawSync(JSON.stringify(state))]);
  try {
    fs.writeFileSync(tmp,data,{flag:"wx",mode:0o600,flush:true});
    // Windows readers can briefly hold the destination without delete sharing.
    // Retry the atomic replacement without unlinking the last good image.
    for (let attempt=0;;attempt++) {
      try { fs.renameSync(tmp,file); break; }
      catch (error) {
        if (process.platform!=="win32" || !["EPERM","EBUSY","EACCES"].includes(error.code) || attempt>=10) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,Math.min(100,5*2**attempt));
      }
    }
  } finally { fs.rmSync(tmp,{force:true}); }
}

export function readState(file) {
  const data = fs.readFileSync(file);
  const json = data.subarray(0,signature.length).equals(signature)
    ? inflateRawSync(data.subarray(signature.length),{maxOutputLength:512*1024*1024}) : data;
  const state = JSON.parse(json.toString("utf8"));
  if (state.format !== "cell-1") throw new CellError("Versione del salvataggio non supportata");
  return state;
}

export function selectGroup(machine,selection) {
  if (selection == null) return [...new Set([...machine.groups.values()].flat())];
  const selected = new Set();
  function visit(item) {
    const cell = typeof item === "string" ? machine.names.get(item) : item;
    if (!cell?.runtime) throw new CellError("Cellula o trama assente: "+item);
    if (selected.has(cell)) return;
    selected.add(cell);
    for (const child of cell.placeCells ?? []) visit(child);
  }
  for (const item of Array.isArray(selection) ? selection : [selection]) visit(item);
  return [...selected];
}

export function detachGroup(machine,cells) {
  const internal = new Set(cells);
  for (const cell of cells) for (const side of sides) {
    for (const [i,bond] of cell.entanglements[side].entries()) {
      const peer = side==="input" ? bond?.from : bond?.to;
      if (!peer || internal.has(peer)) continue;
      const key = machine.portAt(cell,side,i).key;
      const other = side==="input" ? "output" : "input";
      const j = peer.entanglements[other].indexOf(bond);
      (cell.reconnect ??= []).push({side,key,address:peer.runtime.address,
        peerKey:j<0 ? undefined : machine.portAt(peer,other,j).key});
      // Only a transfer that retires the external connectors discards their queues.
      machine.resetPort(cell,side,i);
      if (j>=0) machine.resetPort(peer,other,j);
      machine.rewire(cell,"ADDRESS("+side.toUpperCase()+"["+key+"])",null);
      // Detaching abandons any continuation bound to the old external link.
      for (const slot of cell.runtime.kernels) for (const job of slot.jobs ?? []) {
        if (side==="output") job.emissions = [];
      }
    }
  }
}

export function reconnectGroup(machine,cells,addresses={}) {
  for (const cell of cells) {
    if (!cell.reconnect) continue;
    cell.reconnect = cell.reconnect.filter(rule=>{
      const address = addresses[rule.address] ?? rule.address;
      if (!machine.addresses.has(address)) return true;
      machine.rewire(cell,"ADDRESS("+rule.side.toUpperCase()+"["+rule.key+"])",address,undefined,rule.peerKey);
      return false;
    });
  }
}

export function capture(machine,cells,idle=false) {
  const nodes = [], seen = new Map(), ids = new Map(cells.map((cell,i)=>[cell,i]));
  // Links share objects and can form cycles. Keep these references out of
  // user data: Dream and decoded FIFO entries remain ordinary dictionaries.
  function ref(value) {
    if (!value || typeof value !== "object") return value;
    if (ids.has(value)) return {cell:ids.get(value)};
    if (value.runtime) return {external:value.runtime.address};
    if (!seen.has(value)) {
      const id = nodes.length;
      seen.set(value,id);
      nodes.push(null);
      nodes[id] = Array.isArray(value) ? value.map(ref)
        : Object.fromEntries(Object.entries(value).map(([k,v])=>[k,ref(v)]));
    }
    return {node:seen.get(value)};
  }
  const records = cells.map(cell=>{
    const r = cell.runtime;
    if ((!r.frozen && (!idle || r.busy || r.settling || r.preparing)) || r.kernels.some(k=>k.cycle)) throw new CellError("Congelamento incompleto: "+cell.name);
    const ports = side=>r[side].map(p=>({key:p.key,last:p.last,fifo:machine.fifoData(p)}));
    return {
      ...pick(cell,"name buildName cellIndex tissueIndex parentId kernelKeys kernelImages originCell replicaOf device ordinatore places growth input output stream numericSequence exports transferInput dreamStats reconnect lastKey"),
      opcode:cell.genotype, dream:cell.areas.Dream, fitness:cell.areas.Fitness,
      emptyInputs:ref(cell.emptyInputs), members:cell.placeCells?.map(ref), links:ref(cell.entanglements),
      runtime:{...pick(r,"address origin placement machine state previous next retired ageMs pending disabled deliveries weight credit elapsed arrivals work standby diverged"),
        input:ports("input"),output:ports("output"),
        kernels:r.kernels.map(k=>pick(k,"state previous next suspended jobs repeat"))},
    };
  });
  return structuredClone({format:"cell-1",kind:"execution",machine:machine.id,version:machine.version,cells:records,nodes});
}

export function unpackExecution(state) {
  if (state.format!=="cell-1" || state.kind!=="execution") throw new CellError("Salvataggio Cell non valido");
  const checkpoint = structuredClone(state);
  const cells = checkpoint.cells.map(record=>{
    const cell = createCell({...record,meta:[]});
    Object.assign(cell,pick(record,"device kernelImages originCell replicaOf input output stream numericSequence exports transferInput dreamStats reconnect lastKey"));
    cell.areas.Dream = record.dream;
    cell.portKeys = Object.fromEntries(sides.map(side=>[side,record.runtime[side].map(p=>p.key)]));
    return cell;
  });
  const graph = checkpoint.nodes.map(node=>Array.isArray(node)?[]:{});
  function deref(value) {
    if (value==null || typeof value!=="object") return value;
    if (value.external) return {runtime:{address:value.external}};
    if (value.cell!=null) return cells[value.cell];
    return graph[value.node];
  }
  checkpoint.nodes.forEach((node,i)=>{
    for (const [key,value] of Object.entries(node)) Object.defineProperty(graph[i],key,
      {value:deref(value),enumerable:true,writable:true,configurable:true});
  });
  for (const [i,record] of checkpoint.cells.entries()) {
    cells[i].entanglements = deref(record.links);
    if (record.emptyInputs) cells[i].emptyInputs = deref(record.emptyInputs);
    if (record.members) cells[i].placeCells = record.members.map(deref);
  }
  return {cells:openThreads(cells),checkpoint};
}

export function hydrate({cells,checkpoint},machine) {
  machine.addresses.clear();
  machine.groups.clear();
  for (const [i,cell] of cells.entries()) {
    const old = checkpoint.cells[i].runtime, r = cell.runtime;
    Object.assign(r,pick(old,"address origin placement state previous next retired ageMs pending disabled deliveries weight credit elapsed arrivals work standby diverged"));
    r.frozen = true;
    if (old.machine !== checkpoint.machine) r.machine = old.machine;
    cell.thread.running = !r.retired;
    if (!r.retired) machine.addresses.set(r.address,cell);
    if (!machine.groups.has(r.origin)) machine.groups.set(r.origin,[]);
    machine.groups.get(r.origin).push(cell);
    for (const side of sides) old[side].forEach((port,j)=>{
      const channel = r[side][j];
      channel.last = port.last;
      for (const value of port.fifo) machine.enqueue(channel,value,cell,side.toUpperCase()+"["+port.key+"]");
    });
    if (!r.retired && r.state==="APOPTOSIS") machine.retireAfterDrain(cell);
    old.kernels.forEach((slot,k)=>Object.assign(r.kernels[k],slot));
  }
}
