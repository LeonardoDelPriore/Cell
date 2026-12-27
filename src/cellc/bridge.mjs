import { MACHINE_VERSION } from "./version.mjs";
import { Worker } from "node:worker_threads";
import { streamPort } from "./transport.mjs";
import { once, EventEmitter } from "node:events";

// A transport owns a MessagePort-compatible endpoint per machine. No code
// from the Cell source is evaluated as JavaScript.
export class Bridge extends EventEmitter {
  peers = new Map();
  pending = new Map();
  sequence = 0;

  spawn(id, version = MACHINE_VERSION) {
    if (this.has(id)) throw new Error("Machine già collegata");
    const worker = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: { id, version } });
    this.connect(id, worker);
    return worker;
  }

  connectStream(id, stream) {
    this.connect(id, streamPort(stream));
  }

  connect(id, port) {
    if (this.has(id)) throw new Error("Machine già collegata");
    this.peers.set(id, port);
    port.on("message", ({ seq, error, result, event }) => {
      const job = this.pending.get(seq);
      if (job?.port !== port) return;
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

  has(id) { return this.peers.has(id); }

  async describe(id, signal = AbortSignal.timeout(2500)) {
    const info = await this.send(id, {type:"describe"}, signal);
    if (info?.machine !== id || typeof info.version !== "string") throw new Error("Identità Cell Machine inattesa");
    return info;
  }

  // Each program owns only its replicas, even when several Studio tabs
  // share a connection. Trace frames are correlated by the delivery seq.
  session(trace, observing = () => true) {
    const replicas = new Map();
    return {
      has: id => this.has(id),
      install: (id, cell, signal) => {
        replicas.set(cell.runtime.address, id);
        return this.install(id, cell, signal);
      },
      deliver: (cell, index, stimulus, signal) => this.deliver(cell, index, stimulus, signal,
        trace && observing(cell.runtime.machine) && (event => trace(cell, event))),
      close: async () => {
        await Promise.allSettled([...replicas].map(([address, id]) =>
          this.has(id) && this.send(id, {type:"release", address}, AbortSignal.timeout(1500))));
        replicas.clear();
      },
    };
  }

  async send(id, data, signal, trace) {
    while (!this.has(id)) await once(this, "connected", { signal });
    signal?.throwIfAborted();
    const port = this.peers.get(id);
    const seq = ++this.sequence;
    const cancel = () => this.pending.get(seq)?.reject(signal.reason);
    try {
      return await new Promise((resolve, reject) => {
        this.pending.set(seq, {resolve, reject, port, trace});
        signal?.addEventListener("abort", cancel, {once:true});
        port.postMessage({ ...data, seq });
      });
    } finally {
      this.pending.delete(seq);
      signal?.removeEventListener("abort", cancel);
    }
  }

  install(id, cell, signal) {
    return this.send(id, {
      type: "install", address: cell.runtime.address, origin: cell.runtime.origin,
      cellIndex:cell.cellIndex, parentId:cell.parentId, kernelKeys:cell.kernelKeys,
      portKeys:Object.fromEntries(["input","output"].map(side =>
        [side,cell.runtime[side].map(port=>port.key)])),
      name: cell.name, opcode: cell.genotype, dream: cell.areas.Dream, dreamStats:cell.dreamStats, fitness: cell.areas.Fitness,
      ports: Object.fromEntries(["input", "output"].map(side => [side,
        cell.entanglements[side].map(b => b[side === "input" ? "from" : "to"]?.runtime.address)])),
    }, signal);
  }

  deliver(cell, index, stimulus, signal, trace) {
    const id = cell.runtime.machine;
    const minimal = Boolean(this.peers.get(id)?.transport) && !trace;
    return this.send(id, { type:"deliver", address:cell.runtime.address, index, stimulus, debug:Boolean(trace), minimal }, signal, trace);
  }

  async close() {
    await Promise.all([...this.peers.values()].map(peer => peer.terminate ? peer.terminate() : peer.close()));
    this.peers.clear();
  }
}
