import { MACHINE_VERSION } from "./version.mjs";
import { ticks, timeAt } from "./time.mjs";
import { lookup, mergeTrees, replaceBranch, sizeOf } from "./structure.mjs";
import { spelling, numericExpression, compare, display, domains } from "./numbers.mjs";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { dreamPolicy } from "./dream.mjs";
import { CellError } from "./compile.mjs";
import { portOf } from "./expressions.mjs";
import { QueueCodec } from "./packets.mjs";

// The numeric mapping belongs to this version of the machine.
export const STATES = Object.freeze({ BIRTH: 1, RUNNING: 2, SLEEP: 3, CLONING: 4, MIGRATION: 5, FITNESS: 6, APOPTOSIS: 7, WAITING: 8 });

export function kernelRuntime() {
  return {state:"BIRTH", previous:null, next:"RUNNING", controller:new AbortController()};
}

function connector(key) {
  return { key, fifo: [], last: null, bytes:0, pressure:false };
}

// Payload plus an estimate for the queue slot and per-entry metadata.
function packetBytes(value) {
  return 16 + (value?.byteLength ?? Buffer.byteLength(String(value)));
}

function memoryKey(key,read) {
  if (/^\d+$/.test(key)) return key.replace(/^0+(?=\d)/,"");
  if (/^\w+$/.test(key) && !/^(?:KERNELID|CELLID|PARENTID|INPUT|OUTPUT|SIGNAL|NULL|TRUE|FALSE)$/.test(key))
    return key;
  const value = read(key);
  return value == null ? "NULL" : String(spelling(value));
}

export class Machine {
  #packets = new QueueCodec();
  #retiring = new WeakMap();

  enqueue(channel, value, cell, port) {
    const packet = this.#packets.seal(value);
    channel.fifo.push(packet);
    channel.bytes = (channel.bytes ?? 0) + packetBytes(packet);
    this.notify(channel, "DEPTH");
    if (cell && !channel.pressure && channel.bytes >= this.fifoLimitBytes) {
      channel.pressure = true;
      this.pressure.set(channel,{cell,port});
      this.trace?.({kind:"fifo-pressure",cell,stimulus:channel.bytes,detail:port + " · soglia FIFO raggiunta"});
    }
  }

  dequeue(channel) {
    if (!channel.fifo.length) return null;
    const packet = channel.fifo.shift();
    channel.bytes = Math.max(0,(channel.bytes ?? 0) - packetBytes(packet));
    this.notify(channel, "DEPTH");
    if (channel.pressure && channel.bytes <= this.fifoLimitBytes / 2) {
      const {cell,port} = this.pressure.get(channel);
      this.pressure.delete(channel);
      channel.pressure = false;
      this.trace?.({kind:"fifo-recovery",cell,stimulus:channel.bytes,detail:port + " · FIFO rientrata"});
      for (const resume of channel.drains ?? []) resume();
    }
    const value = this.#packets.open(packet);
    if (!channel.fifo.length && this.#retiring.has(channel)) {
      const owner = this.#retiring.get(channel);
      this.#retiring.delete(channel);
      this.retireAfterDrain(owner);
    }
    return value;
  }

  retireAfterDrain(cell) {
    const pending = cell.runtime.output.filter(channel => channel?.fifo.length);
    if (pending.length) {
      for (const channel of pending) this.#retiring.set(channel,cell);
      return;
    }
    cell.runtime.retired = true;
    cell.thread.running = false;
    this.addresses.delete(cell.runtime.address);
  }

  waitForDrain(channel,signal) {
    signal.throwIfAborted();
    if (!channel.pressure) return;
    return new Promise((resolve,reject) => {
      const finish = () => {
        signal.removeEventListener("abort",finish);
        channel.drains.delete(finish);
        if (signal.aborted) reject(signal.reason);
        else resolve();
      };
      (channel.drains ??= new Set()).add(finish);
      signal.addEventListener("abort",finish,{once:true});
    });
  }

  constructor(cells, { id = "local", version = MACHINE_VERSION, states = STATES, trace, bridge, chooseDestination, policy,
    now = Date.now, waitAlarmMs = Number(process.env.CELL_WAIT_ALARM_MS ?? 30000),
    fifoLimitBytes = Number(process.env.CELL_FIFO_LIMIT_BYTES ?? 65536), tolerance = Number(process.env.CELL_DREAM_TOLERANCE ?? 0) } = {}) {
    if (!Number.isSafeInteger(fifoLimitBytes) || fifoLimitBytes <= 0) throw new CellError("Soglia FIFO non valida");
    if (!Number.isSafeInteger(waitAlarmMs) || waitAlarmMs < 0 || waitAlarmMs > 2147483647) throw new CellError("Soglia WAIT non valida");
    this.now = now;
    this.waitAlarmMs = waitAlarmMs;
    this.fifoLimitBytes = fifoLimitBytes;
    this.pressure = new WeakMap();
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
    this.listeners = new WeakMap();
    this.cellKeys = new Set(cells.filter(c => c.cellIndex != null).map(c => String(spelling(c.cellIndex))));
    this.nextCellKey = 0n;
    for (const cell of cells) this.open(cell);
    // A template can be replaced by its own default tissue, e.g. Audio.
    const roots = new Map(cells.filter(c => !c.ordinatore && !c.originCell).map(c => [c.name,c.cellIndex]));
    for (const cell of cells) if (cell.originCell) {
      if (!roots.has(cell.originCell)) roots.set(cell.originCell,cell.cellIndex);
      cell.parentId = roots.get(cell.originCell);
    }
  }

  open(cell, origin = randomUUID()) {
    cell.dreamStats ??= { correct: 0, checks: 0, anticipated: 0, accuracy: null };
    const address = randomUUID();
    this.addresses.set(address, cell);
    this.names.set(cell.name, cell);
    const group = this.groups.get(origin) ?? [];
    if (cell.cellIndex == null) {
      while (this.cellKeys.has(String(this.nextCellKey))) this.nextCellKey++;
      cell.cellIndex = String(this.nextCellKey++);
    }
    this.cellKeys.add(String(spelling(cell.cellIndex)));
    cell.parentId ??= group[0]?.parentId ?? cell.cellIndex;
    this.groups.set(origin, group);
    group.push(cell);
    cell.runtime = {
      address, origin, machine: this.id, version: this.version,
      previous: null, state: "BIRTH", next: null, pending: [], retired: false,
      input: [], output: [], portSlots:{input:new Map(),output:new Map()},
      kernels: (cell.kernels ?? []).map(kernelRuntime),
      cycles: [], busy: 0, deliveries:0, weight: 1, credit: 0, elapsed: 0,
    };
    for (const side of ["input","output"]) {
      const keys = cell.portKeys?.[side] ?? [];
      const count = Math.max(keys.length,cell.entanglements[side].length);
      for (let i=0;i<count;i++) this.slot(cell,side,keys[i] ?? String(i+1));
    }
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

  // Physical slots are dense. Only the logical key travels with a channel.
  slot(owner,side,key) {
    const channels = owner.runtime[side], slots = owner.runtime.portSlots[side];
    if (slots.has(key)) return slots.get(key);
    const index = channels.length;
    slots.set(key,index);
    channels.push(connector(key));
    return index;
  }

  portAt(owner,side,index) {
    const channels = owner.runtime[side];
    while (channels.length <= index) {
      let n = channels.length + 1;
      while (owner.runtime.portSlots[side].has(String(n))) n++;
      this.slot(owner,side,String(n));
    }
    return channels[index];
  }

  port(cell, text, read = arg => this.read(cell,arg)) {
    const { side, name, key } = portOf(text);
    const owner = name ? this.names.get(name) : cell;
    if (!owner) throw new CellError("Connettore non disponibile: " + text);
    const logical = memoryKey(key,read);
    this.portAt(owner,side,Math.max(0,owner.entanglements[side].length-1));
    const index = this.slot(owner,side,logical);
    const channel = owner.runtime[side][index];
    return { owner, side, index, channel, bond: owner.entanglements[side][index] };
  }

  notify(owner, key) {
    const listeners = this.listeners.get(owner)?.get(key);
    if (listeners) for (const resume of [...listeners]) resume();
  }

  kernelKey(cell,text) {
    const key = text.slice(7,-1);
    return /^\d+$/.test(key) ? key.replace(/^0+(?=\d)/,"") : this.read(cell,key);
  }

  kernelIndex(cell, text) {
    const key = spelling(this.kernelKey(cell,text));
    return cell.kernelKeys.findIndex(item => spelling(item) === key);
  }

  kernelState(cell, index, state) {
    const slot = cell.runtime.kernels[index];
    if (slot.state === state) return;
    slot.previous = slot.state;
    slot.state = state;
    slot.next = state === "RUNNING" ? "SLEEP" : "RUNNING";
    this.notify(cell, "KERNEL[" + spelling(cell.kernelKeys[index]) + "]");
    if (cell.kernels.length > 1 || slot.previous === "WAITING" || state === "WAITING" || cell.areas.Kernel.some(s => s.control))
      this.trace?.({kind:"kernel-state", cell, stimulus:state, detail:"KERNEL[" + spelling(cell.kernelKeys[index]) + "] " + state});
  }

  wait(cell, guard, signal, read) {
    signal.throwIfAborted();
    if (this.matches(cell, guard, read)) return null;
    return new Promise((resolve, reject) => {
      const sets = new Set();
      const clear = () => {
        signal.removeEventListener("abort", cancel);
        for (const set of sets) set.delete(check);
      };
      const cancel = () => { clear(); reject(signal.reason); };
      let reading = false;
      const check = () => {
        if (reading) return;
        reading = true;
        try {
          if (this.matches(cell, guard, read)) { clear(); resolve(); }
        } catch (error) { clear(); reject(error); }
        finally { reading = false; }
      };
      for (const expr of [guard.left, guard.right].flatMap(arg => {
        const cast = /^([A-Z0-9]+)\((.*)\)$/.exec(arg);
        return cast && (domains.includes(cast[1]) || cast[1] === "DOMAIN" || ["ANOMALY","SIZE","EXISTS"].includes(cast[1])) ? cast[2].split(/,\s*/) : [arg];
      })) {
        let owner = cell, key;
        const depth = expr.startsWith("AVAILABLE(");
        const port = /^(INPUT|OUTPUT|SIGNAL)(?:\([^)]+\))?(?:\[(?:[^\[\]]|\[[^\]]+\])+\])?/.exec(depth ? expr.slice(10,-1) : expr);
        if (port) {
          owner = this.port(cell, port[0],read).channel;
          key = depth ? "DEPTH" : port[1];
        } else if (expr.startsWith("FOR VALUE")) key = "DREAM";
        else if (expr.startsWith("DREAM[")) key = /^DREAM\[\d+\]/.exec(expr)?.[0] ?? "DREAM";
        else if (expr.includes("STATE")) {
          const target = expr.match(/KERNEL\[[^\]]+\]/)?.[0];
          key = target ? "KERNEL[" + spelling(this.kernelKey(cell,target)) + "]" : "STATE";
        }
        else continue;
        if (!this.listeners.has(owner)) this.listeners.set(owner, new Map());
        const map = this.listeners.get(owner);
        if (!map.has(key)) map.set(key, new Set());
        map.get(key).add(check);
        sets.add(map.get(key));
      }
      signal.addEventListener("abort", cancel, {once:true});
    });
  }

  // Reads and writes are synchronous critical sections. No await between
  // removing an entry and updating its shared SIGNAL cache.
  read(cell, text, read = arg => this.read(cell,arg), origin, pathOf = target => this.memoryTarget(target,read)) {
    if (text === "TIME" || text.startsWith("TIME[")) {
      const current = timeAt(ticks(this.now()));
      return text === "TIME" ? current : current[text.slice(5,-1)];
    }
    if (text === "MACHINE[TIME][RESOLUTION]") return String(ticks(1));
    if (text === "MACHINE[TIME][ACCURACY]") return null;
    if (text === "MACHINE[TIME][SOURCE]") return "Date.now";
    if (text.startsWith("AVAILABLE(")) return String(this.port(cell,text.slice(10,-1),read).channel.fifo.length);
    if (text.startsWith("EXISTS(") || text.startsWith("SIZE(")) {
      const arg = text.slice(text.indexOf("(")+1,-1);
      const location = arg.startsWith("DREAM[") || arg.startsWith("FOR VALUE");
      const path = location && pathOf(arg);
      const value = location ? (path ? this.lookupMemory(cell,path) : undefined) : read(arg);
      if (text.startsWith("SIZE(")) return sizeOf(value);
      return numericExpression(value === undefined ? "FALSE" : "TRUE",read,origin);
    }
    if (domains.includes(text)) return text;
    const number = numericExpression(text,read,origin);
    if (number !== undefined) return number;
    const r = cell.runtime;
    switch (text) {
      case "NULL": return null;
      case "KERNELID": return cell.kernelKeys?.[(origin?.kernel ?? 1)-1] ?? null;
      case "CELLID": return cell.cellIndex;
      case "PARENTID": return cell.parentId;
      case "RNA": return "RNA";
      case "CELL_CODE": return "CELL_CODE";
      case "BACKSPACE": return "\b";
      case "VERSION": return r.version;
      case "MACHINE": return r.machine;
      case "ADDRESS": return r.address;
      case "STATE": return this.states[r.state] ?? null;
      case "NEXT STATE": return this.states[r.next] ?? null;
      case "PREVIOUS STATE": return this.states[r.previous] ?? null;
    }
    if (text.startsWith("JSON@")) return JSON.parse(Buffer.from(text.slice(5),"base64url").toString());
    const status = /^(?:(NEXT|PREVIOUS) )?STATE\((KERNEL\[[^\]]+\])\)$/.exec(text);
    if (status) {
      const slot = r.kernels[this.kernelIndex(cell,status[2])];
      return this.states[slot?.[status[1]?.toLowerCase() ?? "state"]] ?? null;
    }
    if (text.startsWith("RNA(")) {
      const code = this.read(cell, text.slice(4,-1));
      return code == null ? null : {type:"RNA",code:code.code};
    }
    if (text.startsWith("KERNEL[")) {
      const index = this.kernelIndex(cell,text);
      if (!cell.kernels[index]) return null;
      const code = cell.genotype.join("\n").split(/(?:^|\n)BEGIN KERNEL\n/)[index].split("\n").join("; ") + ";";
      return {type:"cell-code",code};
    }
    if (text.startsWith("DREAM[")) return this.readMemory(cell,this.memoryTarget(text,read));
    if (text.includes("][") && !text.startsWith("'")) {
      const [base,...keys] = text.slice(0,-1).split("][");
      // Consume the whole stimulus exactly once before projecting any field.
      const data = read(base + "]");
      return lookup(data,keys.map(key => memoryKey(key,read))) ?? null;
    }
    if (text.startsWith("ADDRESS(")) {
      const { side, bond } = this.port(cell, text.slice(8, -1),read);
      return (side === "input" ? bond?.from : bond?.to)?.runtime.address ?? null;
    }
    if (/^(INPUT|OUTPUT|SIGNAL)(?:$|[[(])/.test(text)) {
      const { channel } = this.port(cell, text,read);
      if (text.startsWith("INPUT")) {
        channel.last = this.dequeue(channel);
        if (channel.arrivals) channel.lastArrival = channel.arrivals.shift();
        this.notify(channel, "SIGNAL");
      }
      return channel.last;
    }
    if (text.startsWith("'")) return text.slice(1, -1);
    if (/^-?\d/.test(text) || text === "OFF") return text;
    return Object.hasOwn(this.states, text) ? this.states[text] : null;
  }

  memoryTarget(target, read) {
    return target.slice(6,-1).split("][").map(key => memoryKey(key,read));
  }

  lookupMemory(cell,[input,...keys]) {
    const row = cell.areas.Dream.find(item => item.input === input);
    return lookup(row?.output,keys);
  }

  readMemory(cell,path) {
    return this.lookupMemory(cell,path) ?? null;
  }

  mutateMemory(cell,operation,target,source,changes,origin) {
    const left = this.lookupMemory(cell,target);
    if (operation === "CLEAR") return this.writeMemory(cell,target,null,changes);
    if (operation === "DELETE") {
      if (left !== undefined) this.writeMemory(cell,target,undefined,changes);
      return;
    }
    const right = this.lookupMemory(cell,source);
    if (operation === "MERGE") {
      if (right === undefined) return;
      const merged = mergeTrees(left,right,origin);
      if (merged !== left) this.writeMemory(cell,target,merged,changes);
      return;
    }
    // A parent cannot exchange places with its own descendant.
    const prefix = (a,b) => a.every((key,i) => key === b[i]);
    if (prefix(target,source) || prefix(source,target) || left === right) return;
    this.commitMemory(cell,[[target,right],[source,left]],changes);
  }

  writeMemory(cell,target,value,changes) {
    const path = typeof target === "string" ? [target.slice(6,-1)] : target;
    this.commitMemory(cell,[[path,value]],changes);
  }

  // Synchronous critical section. Publish notifications only after every
  // root of an exchange has been committed, including same-root edits.
  commitMemory(cell,edits,changes) {
    const rows = cell.areas.Dream;
    const pending = new Map();
    for (const [[input,...keys],value] of edits) {
      const root = pending.has(input) ? pending.get(input) : this.lookupMemory(cell,[input]);
      pending.set(input,replaceBranch(root,keys,value));
    }
    for (const [input,output] of pending) {
      let row = rows.find(item => item.input === input);
      if (changes && !changes.has(input)) changes.set(input,{rows,before:row?.output});
      if (output === undefined) {
        if (row) rows.splice(rows.indexOf(row),1);
        continue;
      }
      if (!row) {
        row = {input,frequenza:0,tempo:null};
        rows.push(row);
      }
      Object.assign(row,{output,memoria:true,fissato:false});
      row.frequenza++;
    }
    for (const input of pending.keys()) this.notify(cell,"DREAM[" + input + "]");
    this.notify(cell,"DREAM");
  }

  changed(changes) {
    for (const [input,{rows,before}] of changes) {
      if (!isDeepStrictEqual(before,rows.find(row=>row.input === input)?.output)) return true;
    }
    return false;
  }

  // A self-driven Kernel can start before its first delivery. Leave consumers
  // and handlers with an unconditional final SLEEP parked until stimulated.
  startsAutonomously(kernel) {
    if (kernel.some(step => step.control === "SLEEP" && !step.target && !step.guard)) return false;
    if (kernel.some(step => step.function === "READ INPUT" || step.function === "WAIT OUTPUT" ||
      /\b(?:INPUT|SIGNAL)\b/.test(step.text ?? step.output ?? ""))) return false;
    return kernel.some(step => step.function === "DELAY" || step.target?.startsWith("DREAM["));
  }

  continuesAutonomously(kernel,changes) {
    return this.changed(changes) || kernel.some(step=>step.function === "DELAY");
  }

  matches(cell, guard, read = arg => this.read(cell,arg)) {
    if (!guard) return true;
    const left = read(guard.left);
    const right = read(guard.right);
    return compare(guard.operator,left,right) === true;
  }

  rewire(cell, target, address, read) {
    const { owner, side, index, bond } = this.port(cell, target.slice(8, -1),read);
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
    while (owner.entanglements[side].length < index) {
      owner.entanglements[side].push({tissue:owner.name, open:side, waiting:true,
        from:input ? null : owner, to:input ? owner : null});
    }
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
      this.portAt(remote,opposite,free < 0 ? ports.length : free);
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
    if (link.from && link.to) this.onConnected?.(link);
  }

  transition(cell, next) {
    const r = cell.runtime;
    if (r.state === next || !Object.hasOwn(this.states, next)) return false;
    r.previous = r.state;
    r.state = next;
    this.notify(cell, "STATE");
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
    if (!Clone.length && !Clean.length || !/^\d+$/.test(String(display(stimulus)))) return;
    const group = this.groups.get(cell.runtime.origin);
    const previous = group.lastSample;
    const value = Number(display(stimulus));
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
    if (r.settling || r.busy || r.retired || r.state === "SLEEP") return;
    r.settling = true;
    try {
      const enter = async state => {
        if (this.transition(cell, state)) await observe?.(cell, "STATE");
      };
      if (r.state === "BIRTH") await enter("RUNNING");
      const idle = () => !r.busy && !r.pending.length &&
        r.kernels.every(k => k.state === "SLEEP") &&
        !r.input.some(p => p?.fifo.length) && !r.output.some(p => p?.tail);
      const automatic = this.policy
        ? this.policy({cell, elapsed:r.elapsed, weight:r.weight, replicas:this.groups.get(r.origin).length,
            fifoPressure:[...r.input,...r.output].some(p=>p?.pressure)})
        : idle() && r.kernels.length && r.kernels.every(k => k.suspended) && {transition:"SLEEP"};
      if (automatic) this.request(cell, automatic);
      const visited = new Set();
      while (r.pending.length && !r.retired) {
        const step = r.pending.shift();
        const deliveries = r.deliveries;
        const key = step.transition + "/" + (step.destination ?? "");
        if (visited.has(key)) continue;
        visited.add(key);
        r.next = step.transition;
        this.notify(cell, "STATE");
        this.trace?.({ kind: "state", cell, stimulus: "NEXT " + r.next });
        await observe?.(cell, "NEXT STATE");
        const veto = cell.areas.Kernel.some(s => s.veto && this.matches(cell, s.guard));
        r.next = null;
        if (veto) continue;
        if (step.transition === "SLEEP") {
          // A stimulus or a runnable cycle takes priority over an idle policy.
          if (r.deliveries !== deliveries || !idle()) continue;
          await enter("SLEEP");
          break;
        }
        const destination = step.transition === "CLONING" ? step.destination ?? this.chooseDestination?.(cell) ?? this.id : null;
        r.next = destination && destination !== this.id ? "MIGRATION" : r.pending[0]?.transition ?? null;
        await enter(step.transition);
        if (step.transition === "APOPTOSIS") {
          r.weight = 0;
          await Promise.all(r.output.map(p => p.tail));
          this.retireAfterDrain(cell);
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
