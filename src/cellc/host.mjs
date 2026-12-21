import { AsyncLocalStorage } from "node:async_hooks";
import { Machine } from "./machine.mjs";
import { setTimeout } from "node:timers/promises";
import { createCell, openThreads } from "./cell.mjs";
import { prepareExecution } from "./run.mjs";

import { streamPort } from "./transport.mjs";

// The caller supplies a trusted, connected peer. This runtime never opens
// a network listener or selects a network address from Cell source code.
export function hostStream(stream, options) {
  return hostMachine(streamPort(stream), options);
}

export function hostMachine(parentPort, workerData) {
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

  function install(request) {
    const { address, origin, ports, name, opcode, dream, fitness } = request;
    const cell = createCell({name, opcode, dream, fitness});
    cell.areas.Dream = dream;
    cell.dreamStats = request.dreamStats;
    openThreads([cell]);
    for (const side of ["input", "output"]) {
      cell.entanglements[side] = ports[side].map(peer => {
        const endpoint = peer ? { runtime: {address: peer} } : null;
        return side === "input" ? {from:endpoint, to:cell} : {from:cell, to:endpoint};
      });
    }
    const lifetime = new AbortController();
    const signal = AbortSignal.any([controller.signal, lifetime.signal]);
    const execution = prepareExecution({cells:[cell]}, undefined, {
      machine: workerData,
      signal,
      trace({kind, cell: current, stimulus, step}) {
        const request = delivery.getStore();
        if (!request?.debug || signal.aborted || !current) return;
        const {state, previous, next} = current.runtime;
        const ports = side => current.runtime[side].map(({last, fifo}) => ({last, depth:fifo.length}));
        parentPort.postMessage({seq:request.seq, event:{
          machine: identity.id, version: identity.version, kind, stimulus, step,
          state, previous, next, input:ports("input"), output:ports("output"), dream:current.areas.Dream,
        }});
      },
      instruction: step => step.function === "DELAY" ? setTimeout(Number(step.time), undefined, {signal}) : undefined,
    });
    const { machine } = execution;
    machine.addresses.delete(cell.runtime.address);
    machine.groups.delete(cell.runtime.origin);
    Object.assign(cell.runtime, {address, origin});
    machine.addresses.set(address, cell);
    machine.groups.set(origin, [cell]);
    replicas.set(address, {cell, execution, lifetime});
    return machine.version;
  }

  async function deliver({address, index, stimulus}) {
    const replica = replicas.get(address);
    if (!replica) throw new Error("Replica assente");
    const { cell, execution } = replica;
    const outcome = await execution.deliver(cell, cell.name, stimulus, [], cell.name, cell.entanglements.input[index]);
    const outputs = (outcome?.branches ?? [outcome]).flatMap(b => b?.output != null ? [b.output] : []);
    const {state, previous, retired} = cell.runtime;
    const ports = side => cell.runtime[side].map(({last, fifo}) => ({last, depth:fifo.length}));
    return {outputs, dream:cell.areas.Dream, dreamStats:cell.dreamStats, state, previous, retired, input:ports("input"), output:ports("output")};
  }

  parentPort.on("message", async request => {
    if (controller.signal.aborted) return;
    const {seq} = request;
    try {
      let result;
      switch (request.type) {
        case "describe":
          result = {machine:identity.id, version:identity.version, states:identity.states, cells:replicas.size};
          break;
        case "install": result = install(request); break;
        case "release":
          replicas.get(request.address)?.lifetime.abort();
          result = replicas.delete(request.address);
          break;
        case "deliver": result = await delivery.run(request, () => deliver(request)); break;
        default: throw new Error("Operazione del bridge sconosciuta");
      }
      parentPort.postMessage({seq, result});
    } catch (error) {
      if (!controller.signal.aborted) parentPort.postMessage({seq, error:error.message});
    }
  });
  return close;
}
