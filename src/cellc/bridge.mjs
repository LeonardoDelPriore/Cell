import { MACHINE_VERSION } from "./version.mjs";
import { Worker } from "node:worker_threads";
import { streamPort } from "./transport.mjs";
import { codeValue } from "./cell1.mjs";
import { readDictionary, ordinal } from "./dictionary.mjs";
import { genomeOf } from "./genome.mjs";
import { nativePort } from "./native-link.mjs";
import { BridgeLink } from "./link.mjs";
import { once, EventEmitter } from "node:events";

// Link only the external references in this replica, including restored images.
// Project names travel outside the genetic dictionary.
function replicaNames(genome, bindings) {
  if (!bindings?.size) return [];
  const ids = new Set();
  function visit(node) {
    if (node.domain === 13) {
      const [op, args] = node.pairs[0];
      const ref = args.pairs?.[0]?.[1];
      if ([81,82,115].includes(ordinal(op)) && ref?.domain === 8)
        ids.add(ordinal(ref));
    }
    for (const [k,v] of node.pairs ?? []) { visit(k); visit(v); }
  }
  visit(readDictionary(Buffer.from(genome.bytes,"base64")));
  return Array.from(bindings, ([name,id])=>[id,name]).filter(([id])=>ids.has(id));
}

// A transport owns a MessagePort-compatible endpoint per machine. No code
// from the Cell source is evaluated as JavaScript.
export class Bridge extends EventEmitter {
  peers = new Map();
  pending = new Map();
  streams = new Map();
  sequence = 0;

  spawn(id, version = MACHINE_VERSION) {
    if (this.has(id)) throw new Error("Machine già collegata");
    const worker = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: { id, version } });
    this.connect(id, worker);
    return worker;
  }

  async connectNative(id,options,signal) {
    const peer=nativePort({host:"127.0.0.1",...options});
    this.connect(id,peer);
    try { return await this.describe(id,signal); }
    catch (error) { peer.close(); throw error; }
  }

  async exchange(id,stimulus,signal) {
    const result=await this.send(id,{type:"deliver",index:0,stimulus},signal);
    return result.outputs;
  }

  connectStream(id, stream, reconnect) {
    const current = this.peers.get(id);
    if (current && (!(current instanceof BridgeLink) || current.wire))
      throw new Error("Machine già collegata");
    const link = current ?? new BridgeLink(reconnect);
    link.attach(streamPort(stream));
    if (!current) this.connect(id,link);
    return link;
  }

  connect(id, port) {
    if (this.peers.has(id)) throw new Error("Machine già collegata");
    this.peers.set(id, port);
    port.on("message", ({ seq, error, result, event, replica, waiting }) => {
      if (replica) {
        const stream = this.streams.get(replica);
        if (stream?.port !== port) return;
        try { stream.receive(event); }
        catch (failure) { stream.receive({type:"failure",error:failure.message}); }
        return;
      }
      const job = this.pending.get(seq);
      if (job?.port !== port) return;
      if (waiting) return job.suspend?.();
      if (event) {
        try { job.trace?.(event); } catch (error) { job.reject(error); }
        return;
      }
      this.pending.delete(seq);
      if (error) job.reject(new Error(error));
      else job.resolve(result);
    });
    const disconnect = error => {
      if (this.peers.get(id) === port) this.peers.delete(id);
      for (const [address,stream] of this.streams) {
        if (stream.port !== port) continue;
        stream.detach();
        stream.receive({type:"failure",error:"Machine scollegata: " + id});
      }
      for (const [seq, job] of this.pending) {
        if (job.port !== port) continue;
        this.pending.delete(seq);
        job.reject(error instanceof Error ? error : new Error("Machine scollegata: " + id));
      }
    };
    port.once("error", disconnect);
    port.once("exit", disconnect);
    port.once("close", disconnect);
    this.emit("connected", id);
  }

  has(id) {
    const peer = this.peers.get(id);
    return Boolean(peer && (!peer.established || peer.online));
  }

  async describe(id, signal = AbortSignal.timeout(2500)) {
    const info = await this.send(id, {type:"describe"}, signal);
    if (info?.machine !== id || typeof info.version !== "string") throw new Error("Identità Cell Machine inattesa");
    return info;
  }

  // Each program owns only its replicas, even when several Studio tabs
  // share a connection. Replies use seq, autonomous events use address + peer.
  session(trace, observing = () => true) {
    const replicas = new Map();
    return {
      has: id => this.has(id),
      fitness:(...args)=>this.fitness(...args),
      fitnessCut:cell=>this.fitnessCut(cell),
      holdFitness:(cells,hold)=>this.holdFitness(cells,hold),
      recoverCut:(cell,cut,receive)=>{
        replicas.set(cell.runtime.address,cell.runtime.machine);
        return this.recoverCut(cell,cut,receive);
      },
      install: (id, cell, signal, receive, _trace, bindings) => {
        replicas.set(cell.runtime.address, id);
        return this.install(id, cell, signal, receive, trace && observing(id) && (event => {
          if (observing(id)) trace(cell,event);
        }), bindings);
      },
      deliver: (cell, index, stimulus, signal, _trace, suspend) => this.deliver(cell, index, stimulus, signal,
        trace && observing(cell.runtime.machine) && (event => trace(cell, event)), suspend),
      close: async () => {
        for (const address of replicas.keys()) this.streams.get(address)?.detach();
        await Promise.allSettled([...replicas].map(([address, id]) =>
          !this.held.has(address) && this.peers.has(id) && this.send(id, {type:"release", address}, AbortSignal.timeout(1500))));
        replicas.clear();
      },
    };
  }

  async send(id, data, signal, trace, suspend) {
    while (!this.peers.has(id)) await once(this, "connected", { signal });
    signal?.throwIfAborted();
    const port = this.peers.get(id);
    const seq = ++this.sequence;
    const cancel = () => this.pending.get(seq)?.reject(signal.reason);
    try {
      return await new Promise((resolve, reject) => {
        this.pending.set(seq, {resolve, reject, port, trace, suspend});
        signal?.addEventListener("abort", cancel, {once:true});
        port.postMessage({ ...data, seq });
      });
    } finally {
      this.pending.delete(seq);
      signal?.removeEventListener("abort", cancel);
    }
  }

  held=new Set();
  holdFitness(cells,hold) {
    for (const {runtime:{address}} of cells) {
      if (hold) this.held.add(address);
      else this.held.delete(address);
    }
  }
  async fitnessCut(cell) {
    const {machine:id,address}=cell.runtime, port=this.peers.get(id);
    if (port?.fitnessCut) return port.fitnessCut(address);
    if (!(port instanceof Worker)) throw Error("Checkpoint Fitness richiede un worker o CEL/3");
    return this.send(id,{type:"fitnessCut",address},AbortSignal.timeout(5000));
  }
  async recoverCut(cell,cut,receive) {
    const {machine:id,address}=cell.runtime, port=this.peers.get(id);
    if (port?.recoverCut && cut.native) port.recoverCut(address,cut);
    else if (port instanceof Worker && !cut.native)
      await this.send(id,{type:"recoverCut",cut},AbortSignal.timeout(5000));
    else throw Error("Replica diversa dal registro Fitness");
    this.streams.set(address,{port,receive,detach:()=>this.streams.delete(address)});
  }
  async fitness(cell,phase,tx,pc) {
    const {machine,address}=cell.runtime;
    return await this.send(machine,{type:"fitness",address,phase,tx,pc},AbortSignal.timeout(5000))===true;
  }

  async install(id, cell, signal, receive, trace, bindings) {
    const genome = codeValue(genomeOf(cell,true), bindings);
    const names = replicaNames(genome, bindings);
    const address = cell.runtime.address;
    if (receive) {
      while (!this.peers.has(id)) await once(this,"connected",{signal});
      signal?.throwIfAborted();
      const port = this.peers.get(id);
      const detach = () => {
        this.streams.delete(address);
        signal?.removeEventListener("abort",stop);
      };
      const stop = () => {
        detach();
        if (!this.held.has(address) && this.peers.get(id) === port)
          this.send(id,{type:"release",address},AbortSignal.timeout(1500)).catch(()=>{});
      };
      signal?.addEventListener("abort",stop,{once:true});
      this.streams.set(address,{port,detach,receive:event=>{
        if (event.type === "trace") trace?.(event.frame);
        else receive(event);
      }});
    }
    return this.send(id, {
      genome, names,
      streaming:Boolean(receive), debug:Boolean(trace),
      type: "install", address: cell.runtime.address, origin: cell.runtime.origin,
      cellIndex:cell.cellIndex, parentId:cell.parentId, kernelKeys:cell.kernelKeys,
      portKeys:Object.fromEntries(["input","output"].map(side =>
        [side,cell.runtime[side].map(port=>port.key)])),
      name: cell.name, dreamStats:cell.dreamStats,
      ports: Object.fromEntries(["input", "output"].map(side => [side,
        cell.entanglements[side].map(b => b[side === "input" ? "from" : "to"]?.runtime.address)])),
    }, signal).catch(error=>{this.streams.get(address)?.detach(); throw error;});
  }

  deliver(cell, index, stimulus, signal, trace, suspend) {
    const id = cell.runtime.machine;
    const minimal = Boolean(this.peers.get(id)?.transport) && !trace;
    return this.send(id, { type:"deliver", address:cell.runtime.address, index, stimulus, debug:Boolean(trace), minimal }, signal, trace, suspend);
  }

  async close() {
    await Promise.all([...this.peers.values()].map(peer => peer.terminate ? peer.terminate() : peer.close()));
    this.peers.clear();
  }
}
