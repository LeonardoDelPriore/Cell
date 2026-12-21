import { randomUUID } from "node:crypto";
import { dreamPolicy } from "./dream.mjs";
import { CellError } from "./compile.mjs";
import { portOf } from "./expressions.mjs";

// The numeric mapping belongs to this version of the machine.
export const STATES = Object.freeze({ BIRTH: 1, RUNNING: 2, SLEEP: 3, CLONING: 4, MIGRATION: 5, FITNESS: 6, APOPTOSIS: 7 });

function connector() {
  return { fifo: [], last: null };
}

export class Machine {
  constructor(cells, { id = "local", version = "0.2", states = STATES, trace, bridge, chooseDestination, policy, tolerance = Number(process.env.CELL_DREAM_TOLERANCE ?? 0) } = {}) {
    this.dream = dreamPolicy(tolerance);
    this.id = id;
    this.version = version;
    this.states = states;
    this.trace = trace;
    this.bridge = bridge;
    this.chooseDestination = chooseDestination;
    this.policy = policy;
    this.names = new Map(cells.map(cell => [cell.name, cell]));
    this.addresses = new Map();
    this.groups = new Map();
    for (const cell of cells) this.open(cell);
  }

  open(cell, origin = randomUUID()) {
    cell.dreamStats ??= { correct: 0, checks: 0, anticipated: 0, accuracy: null };
    const address = randomUUID();
    this.addresses.set(address, cell);
    this.names.set(cell.name, cell);
    const group = this.groups.get(origin) ?? [];
    this.groups.set(origin, group);
    group.push(cell);
    cell.runtime = {
      address, origin, machine: this.id, version: this.version,
      previous: null, state: "BIRTH", next: null, pending: [], retired: false,
      input: cell.entanglements.input.map(connector),
      output: cell.entanglements.output.map(connector),
      cycles: [], busy: 0, weight: 1, credit: 0, elapsed: 0,
    };
    return cell.runtime;
  }

  select(cell) {
    const members = this.groups.get(cell.runtime.origin);
    const candidates = members.filter(c => !c.runtime.retired && c.runtime.weight > 0 && !c.runtime.preparing);
    const available = candidates.filter(c => c.runtime.machine === this.id || this.bridge?.has(c.runtime.machine));
    const ready = available.length ? available : candidates;
    if (!ready.length) return null;
    // Smooth weighted round-robin. Existing FIFO entries never move.
    let total = 0, best;
    for (const candidate of ready) {
      const r = candidate.runtime;
      const weight = r.weight / (1 + r.busy);
      total += weight;
      r.credit += weight;
      if (!best || r.credit > best.runtime.credit) best = candidate;
    }
    best.runtime.credit -= total;
    return best;
  }

  finish(cell, started) {
    const r = cell.runtime;
    r.busy--;
    const elapsed = Math.max(1, performance.now() - started);
    r.elapsed = r.elapsed ? r.elapsed * .8 + elapsed * .2 : elapsed;
    if (r.weight > 0) r.weight = 1 / r.elapsed;
  }

  port(cell, text) {
    const { side, name, index } = portOf(text);
    const owner = name ? this.names.get(name) : cell;
    if (!owner || !Number.isSafeInteger(index) || index > 65535) throw new CellError("Connettore non disponibile: " + text);
    const channel = owner.runtime[side][index] ??= connector();
    return { owner, side, index, channel, bond: owner.entanglements[side][index] };
  }

  // Reads and writes are synchronous critical sections. No await between
  // removing an entry and updating its shared SIGNAL cache.
  read(cell, text) {
    const r = cell.runtime;
    switch (text) {
      case "NULL": return null;
      case "BACKSPACE": return "\b";
      case "VERSION": return r.version;
      case "MACHINE": return r.machine;
      case "ADDRESS": return r.address;
      case "STATE": return this.states[r.state] ?? null;
      case "NEXT STATE": return this.states[r.next] ?? null;
      case "PREVIOUS STATE": return this.states[r.previous] ?? null;
    }
    if (text.startsWith("DREAM[")) {
      const key = text.slice(6, -1);
      return cell.areas.Dream.find(row => row.input === key)?.output ?? null;
    }
    if (text.startsWith("ADDRESS(")) {
      const { side, bond } = this.port(cell, text.slice(8, -1));
      return (side === "input" ? bond?.from : bond?.to)?.runtime.address ?? null;
    }
    if (/^(INPUT|OUTPUT|SIGNAL)(?:$|[[(])/.test(text)) {
      const { channel } = this.port(cell, text);
      if (text.startsWith("INPUT")) {
        channel.last = channel.fifo.shift() ?? null;
        if (channel.arrivals) channel.lastArrival = channel.arrivals.shift();
      }
      return channel.last;
    }
    if (text.startsWith("'")) return text.slice(1, -1);
    if (/^-?\d/.test(text) || text === "OFF") return text;
    return Object.hasOwn(this.states, text) ? this.states[text] : null;
  }

  writeMemory(cell, target, value) {
    const input = target.slice(6, -1);
    let row = cell.areas.Dream.find(item => item.input === input);
    if (!row) {
      row = { input, frequenza:0, tempo:null };
      cell.areas.Dream.push(row);
    }
    Object.assign(row, {output:value, memoria:true, fissato:false});
    row.frequenza++;
  }

  matches(cell, guard) {
    if (!guard) return true;
    const left = this.read(cell, guard.left);
    const right = this.read(cell, guard.right);
    const equal = left === right || (left != null && right != null && String(left) === String(right));
    return equal === (guard.operator === "==");
  }

  rewire(cell, target, address) {
    const { owner, side, index, bond } = this.port(cell, target.slice(8, -1));
    const remote = address == null ? null : this.addresses.get(address);
    if (address != null && !remote) throw new CellError("Indirizzo sconosciuto");
    const input = side === "input";
    const opposite = input ? "output" : "input";
    const old = input ? bond?.from : bond?.to;
    if (old === remote) return;
    if (old) {
      const ports = old.entanglements[opposite];
      const i = ports.indexOf(bond);
      if (i >= 0) {
        const open = { ...bond, [input ? "to" : "from"]: null, open: opposite };
        if (input) open.continues = null;
        ports[i] = open;
        for (const incoming of old.entanglements.input) {
          if (incoming.continues === bond) incoming.continues = open;
        }
      }
    }
    const link = bond ?? { tissue: owner.name, synapse: "ADDRESS", waiting: true };
    owner.entanglements[side][index] = link;
    link.from = input ? remote : owner;
    link.to = input ? owner : remote;
    link.open = remote ? undefined : side;
    link.dynamic = true;
    if (!input) link.continues = remote?.entanglements.output[0] ?? null;
    if (input && !bond) link.continues = owner.entanglements.output[0] ?? null;
    if (remote) {
      const ports = remote.entanglements[opposite];
      const free = ports.findIndex(p => p?.open === opposite);
      if (free < 0) ports.push(link);
      else {
        const previous = ports[free];
        if (!input) link.continues = previous.continues;
        ports[free] = link;
        for (const incoming of remote.entanglements.input) {
          if (incoming.continues === previous) incoming.continues = link;
        }
      }
    }
    this.trace?.({ kind: "rewire", cell: owner, bond: link, stimulus: address });
  }

  transition(cell, next) {
    const r = cell.runtime;
    if (r.state === next || !Object.hasOwn(this.states, next)) return false;
    r.previous = r.state;
    r.state = next;
    this.trace?.({ kind: "state", cell, stimulus: next });
    return true;
  }

  request(cell, step) {
    if (!Object.hasOwn(this.states, step.transition)) return;
    const pending = cell.runtime.pending;
    if (!pending.some(p => p.transition === step.transition && p.destination === step.destination)) pending.push(step);
  }

  assess(cell, stimulus, arrival) {
    const { Clone = [], Clean = [] } = cell.areas.Fitness ?? {};
    if (!Clone.length && !Clean.length || !/^\d+$/.test(String(stimulus))) return;
    const group = this.groups.get(cell.runtime.origin);
    const previous = group.lastSample;
    const value = Number(stimulus);
    group.lastSample = { value, arrival };
    if (!previous) return;
    const live = group.filter(c => !c.runtime.retired && !c.runtime.preparing && c.runtime.weight > 0);
    const threshold = Clone.find(line => line.startsWith("numeri grandi "))?.split(" ")[2];
    if (live.length === 1 && Clone.includes("stimoli veloci") && arrival - previous.arrival <= 1000 &&
        value >= Number(threshold) && previous.value >= Number(threshold)) {
      this.request(cell, { transition: "CLONING" });
    } else if (Clean.includes("stimoli in diminuzione") && value < previous.value &&
               (!Clean.includes("verifica tessuto") || live.length > 1)) {
      this.request(cell, { transition: "APOPTOSIS" });
    }
  }

  async settle(cell, onClone, onFitness, observe) {
    const r = cell.runtime;
    if (r.settling || r.busy || r.retired) return;
    r.settling = true;
    try {
      const enter = async state => {
        if (this.transition(cell, state)) await observe?.(cell, "STATE");
      };
      if (r.state === "BIRTH") await enter("RUNNING");
      const automatic = this.policy?.({cell, elapsed:r.elapsed, weight:r.weight, replicas:this.groups.get(r.origin).length});
      if (automatic) this.request(cell, automatic);
      const visited = new Set();
      while (r.pending.length && !r.retired) {
        const step = r.pending.shift();
        const key = step.transition + "/" + (step.destination ?? "");
        if (visited.has(key)) continue;
        visited.add(key);
        r.next = step.transition;
        this.trace?.({ kind: "state", cell, stimulus: "NEXT " + r.next });
        await observe?.(cell, "NEXT STATE");
        const veto = cell.areas.Kernel.some(s => s.veto && this.matches(cell, s.guard));
        r.next = null;
        if (veto) continue;
        const destination = step.transition === "CLONING" ? step.destination ?? this.chooseDestination?.(cell) ?? this.id : null;
        r.next = destination && destination !== this.id ? "MIGRATION" : r.pending[0]?.transition ?? null;
        await enter(step.transition);
        if (step.transition === "APOPTOSIS") {
          r.weight = 0;
          await Promise.all(r.output.map(p => p.tail));
          r.retired = r.output.every(p => !p.fifo.length);
          if (r.retired) {
            cell.thread.running = false;
            this.addresses.delete(r.address);
          }
          break;
        }
        if (step.transition === "CLONING") {
          await onClone(cell, destination);
          r.next = null;
        }
        if (step.transition === "FITNESS") await onFitness(cell);
        r.next = null;
        await enter("RUNNING");
      }
    } finally {
      r.settling = false;
    }
  }
}
