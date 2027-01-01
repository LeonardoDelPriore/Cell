import { parentPort as workerPort } from "node:worker_threads";
import { AsyncLocalStorage } from "node:async_hooks";
import { executableCode } from "./cell1.mjs";
import { Machine } from "./machine.mjs";
import { setTimeout } from "node:timers/promises";
import { createCell, debugDream, openThreads } from "./cell.mjs";
import { fitnessVote } from "./network-fitness.mjs";
import { prepareExecution } from "./run.mjs";

import { capture,unpackExecution } from "./checkpoint.mjs";
import { acceptLink, BridgeLink } from "./link.mjs";

// Only an operator can configure the network listener and its trust roots.
export function hostStream(stream, options) {
  return acceptLink(stream, options, hostMachine);
}

export function hostMachine(parentPort, workerData, saved = []) {
  let freezing = false;
  const identity = new Machine([], workerData);
  const delivery = new AsyncLocalStorage();
  const replicas = new Map();
  const controller = new AbortController();
  const close = () => {
    controller.abort();
    replicas.clear();
  };
  parentPort.once("close", close);
  parentPort.once("error", close);

  function install(request, snapshot) {
    const { address, origin, ports, name } = request;
    const packet=request.genome && executableCode(request.genome,new Map(request.names)).genome;
    if (request.genome && (packet?.members?.length!==1 || !packet.members[0].opcode))
      throw Error("Genome replica non valido");
    const {opcode,dream,fitness,kernelImages}=packet?.members[0]??request;
    const loaded = snapshot && unpackExecution(snapshot);
    const cell = loaded?.cells[0] ?? createCell({name, opcode, dream, fitness, cellIndex:request.cellIndex,
      parentId:request.parentId, kernelKeys:request.kernelKeys});
    if (!loaded) {
      cell.kernelImages=kernelImages;
      cell.areas.Dream = dream;
      cell.portKeys = request.portKeys;
      cell.dreamStats = request.dreamStats ?? packet?.members[0]?.stats;
      openThreads([cell]);
      for (const side of ["input", "output"]) {
        cell.entanglements[side] = ports[side].map(peer => {
          const endpoint = peer ? { runtime: {address: peer} } : null;
          return side === "input" ? {from:endpoint, to:cell} : {from:cell, to:endpoint};
        });
      }
    }
    const lifetime = new AbortController();
    const signal = AbortSignal.any([controller.signal, lifetime.signal]);
    const push = event => {
      if (!signal.aborted) parentPort.postMessage({seq:request.seq, replica:address, event});
    };
    const remote = request.streaming ? {
      initialTurn:workerData.initialTurn,
      capacity: (limit,signal) => parentPort.waitForCapacity?.(limit,signal),
      waiting() {
        const job = delivery.getStore();
        if (job && !job.completed) parentPort.postMessage({seq:job.seq,waiting:true});
      },
      activity(busy) {
        if (freezing) return;
        if (busy) return push({type:"busy"});
        const {state,previous,next,retired} = cell.runtime;
        push({type:"idle",status:{state,previous,next,retired},
          dream:request.debug || !parentPort.transport ? cell.areas.Dream : undefined});
      },
      emit(output,value,incoming) {
        push({type:"output",index:Math.max(0,cell.entanglements.input.indexOf(incoming)),output,value});
      },
    } : undefined;
    const execution = prepareExecution(loaded ?? {cells:[cell]}, undefined, {
      machine: workerData,
      autonomous:Boolean(remote), remote,
      onFailure:error => push({type:"failure",error:error.message}),
      signal,
      trace({kind, cell: current, stimulus, step, detail}) {
        const job = delivery.getStore();
        const attached = job && !job.completed;
        if (!(attached ? job.debug : remote && request.debug) || signal.aborted || !current) return;
        const {state, previous, next} = current.runtime;
        const ports = side => current.runtime[side].map(({key, last, fifo, bytes, pressure}) => ({key,last, depth:fifo.length, bytes, pressure}));
        const frame = {
          machine: identity.id, version: identity.version, kind, stimulus, step, detail,
          kernels: current.runtime.kernels.map(({state,previous,next},i) => ({index:current.kernelKeys[i],state,previous,next})),
          genotype: current.genotype,
          state, previous, next, input:ports("input"), output:ports("output"), dream:debugDream(current.areas.Dream),
        };
        if (attached) parentPort.postMessage({seq:job.seq,event:frame});
        else push({type:"trace",frame});
      },
      instruction: (step, line, stimulus, cycle) => step.function === "DELAY" ? setTimeout(Number(step.time), undefined, {signal:cycle ?? signal}) : undefined,
    });
    const { machine } = execution;
    machine.addresses.delete(cell.runtime.address);
    machine.groups.delete(cell.runtime.origin);
    Object.assign(cell.runtime, {address, origin});
    machine.addresses.set(address, cell);
    machine.groups.set(origin, [cell]);
    replicas.set(address, {cell, execution, lifetime,remote,request});
    if (loaded && !freezing) execution.thaw();
    return machine.version;
  }

  function fitnessCut(address) {
    const r=replicas.get(address);
    if (!r || freezing) throw Error("Replica non disponibile per il recupero");
    const {origin,debug,streaming}=r.request;
    return {request:{address,origin,debug,streaming},
      snapshot:capture(r.execution.machine,[r.cell],true),done:r.done,
      vote:r.vote && {tx:r.vote.tx,pc:r.vote.pc}};
  }
  function recoverCut(cut) {
    const {request,snapshot,done,vote}=cut;
    if (snapshot.machine!==identity.id) throw Error("Machine Fitness diversa");
    if (replicas.has(request.address)) return true;
    install(request,snapshot);
    const r=replicas.get(request.address);
    r.done=done;
    if (vote && !fitnessVote(r,{...vote,phase:5})) throw Error("Impossibile ripristinare il voto");
    return true;
  }
  parentPort.fitnessCut=fitnessCut;
  parentPort.recoverCut=recoverCut;

  async function deliver({address, index, stimulus, minimal}) {
    const replica = replicas.get(address);
    if (!replica) throw new Error("Replica assente");
    const { cell, execution, remote } = replica;
    const inlet = cell.entanglements.input[index];
    const advance = remote && cell.kernels.length > 1 ? result => {
      for (const part of result?.branches ?? [result])
        if (part?.output !== undefined) remote.emit(0,part.output,inlet);
    } : undefined;
    const outcome = await execution.deliver(cell, cell.name, stimulus, [], cell.name, inlet, false, advance);
    const outputs = (outcome?.branches ?? [outcome]).flatMap(b => b?.output !== undefined ? [b.output] : []);
    const {state, previous, retired} = cell.runtime;
    if (minimal) return {outputs, state, previous, retired};
    const ports = side => cell.runtime[side].map(({key, last, fifo, bytes, pressure}) => ({key,last, depth:fifo.length, bytes, pressure}));
    return {outputs, dream:cell.areas.Dream, dreamStats:cell.dreamStats, state, previous, retired, input:ports("input"), output:ports("output")};
  }

  parentPort.on("message", async request => {
    if (controller.signal.aborted) return;
    const {seq} = request;
    try {
      let result;
      switch (request.type) {
        case "describe":
          result = {machine:identity.id, version:identity.version, states:identity.states, cells:replicas.size, ...workerData.services?.()};
          break;
        case "install": result = install(request); break;
        case "fitnessCut":
        case "recoverCut":
          if (parentPort!==workerPort) throw Error("Checkpoint riservato ai worker locali");
          result=request.type==="fitnessCut"?fitnessCut(request.address):recoverCut(request.cut);
          break;
        case "fitness":
          result=!freezing && fitnessVote(replicas.get(request.address),request);
          break;
        case "release":
          replicas.get(request.address)?.lifetime.abort();
          result = replicas.delete(request.address);
          break;
        case "deliver":
          if (replicas.get(request.address)?.vote) throw Error("Replica in votazione");
          try { result = await delivery.run(request, () => deliver(request)); }
          finally { request.completed = true; }
          break;
        default: throw new Error("Operazione del bridge sconosciuta");
      }
      parentPort.postMessage({seq, result, source:request.type==="deliver" ? request.address : undefined});
    } catch (error) {
      if (!controller.signal.aborted) parentPort.postMessage({seq, error:error.message});
    }
  });
  parentPort.applyReplicas = saved => {
    for (const {request,snapshot} of saved) {
      replicas.get(request.address)?.lifetime.abort();
      install(request,snapshot);
    }
  };
  parentPort.resumeReplicas = () => {
    freezing = false;
    for (const {execution} of replicas.values()) execution.thaw();
  };
  parentPort.freezeReplicas = async () => {
    if ([...replicas.values()].some(r=>r.vote)) throw Error("Fitness in corso");
    freezing = true;
    return Promise.all([...replicas.values()].map(async ({request,execution})=>({
      request:{address:request.address,origin:request.origin,seq:request.seq,
        debug:request.debug,streaming:request.streaming},
      snapshot:await execution.freeze(),
    })));
  };
  for (const replica of saved) install(replica.request,replica.snapshot);
  return close;
}

// Stop accepting frames before the cut. Unacknowledged packets are replayed
// against the restored per-channel cursors, including a lost last ACK.
export async function freezeHost(options) {
  options.freezing = true;
  const links = [...options.sessions.values()];
  for (const link of links) {
    const wire = link.wire;
    link.wire = null;
    link.online = false;
    wire?.close();
  }
  await Promise.resolve();
  const sessions = await Promise.all(links.map(async link=>{
    const replicas = await link.freezeReplicas();
    return {replicas,link:link.snapshot()};
  }));
  return {format:"cell-1",kind:"host",machine:options.id,sessions};
}

export function restoreHost(options,state) {
  if (state.format!=="cell-1" || state.kind!=="host" || options.id!==state.machine || options.sessions.size)
    throw new Error("Sessioni incompatibili con la Machine");
  for (const {link,replicas} of state.sessions)
    hostMachine(BridgeLink.restore(options,link),options,replicas);
}

// Defer both data and acknowledgements until all local replicas reach the cut.
export async function pauseHost(options) {
  options.freezing = true;
  const links = [...options.sessions.values()];
  for (const link of links) link.paused = [];
  await Promise.resolve();
  const sessions = await Promise.all(links.map(async link=>{
    const replicas = await link.freezeReplicas();
    return {replicas,link:link.snapshot()};
  }));
  return {format:"cell-1",kind:"host",machine:options.id,sessions};
}

export function resumeHost(options) {
  options.freezing = false;
  for (const link of options.sessions.values()) {
    const frames = link.paused ?? [];
    delete link.paused;
    link.resumeReplicas();
    for (const frame of frames) link.receive(frame);
  }
}
