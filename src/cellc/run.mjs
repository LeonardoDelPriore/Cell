import { lookupTable } from "../../library/tables.mjs";
import { Book } from "./book.mjs";
import { anomalous, clearAnomaly, arithmetic, comparisons, display, spelling, isCellCode } from "./numbers.mjs";
import { Machine, kernelRuntime } from "./machine.mjs";
import { learn, predict } from "./dream.mjs";
import { EventEmitter, once } from "node:events";
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { appendSymbol, begin, connect, createCell, noteDream, openDream, openThreads, releaseFixed, releaseFixedRow, releaseOutput, removeLastSymbol, runInputDevice, runLiving, runStimulatedCell, stimulate, SUPPRESS_OUTPUT, writeDream } from "./cell.mjs";
import { bindDreamLabels, CellError, compileKernelCode, compileSource, dreamFromBackup, filesFor, fitnessFromBackup, holderName, isFitnessRule } from "./compile.mjs";
import { addValues, kernelSteps, readRegister } from "./kernel.mjs";
import { encodePixels } from "./video.mjs";
import { INPUT_DEVICES, OUTPUT_DEVICES, parseOpcode } from "./opcode.mjs";

function referencedCells(cellText) {
  const names = [];
  for (const line of cellText.split(/\r?\n/)) {
    const match = /^(input|output) (\S+)$/.exec(line.trim());
    if (match) names.push(match[2]);
  }
  return names;
}

function limitOf(token, streams) {
  const constant = /^\((-?\d+)\)$/.exec(token);
  if (constant) return Number(constant[1]);
  if (/^-?\d+$/.test(token)) return Number(token);
  const raw = streams[token];
  if (!/^-?\d+$/.test(String(raw))) throw new CellError(`situazione non gestibile: ${token}`);
  return Number(raw);
}

function indexAfterNext(code, forAt, name) {
  for (let i = forAt + 1; i < code.length; i += 1) {
    if (code[i].op === "next" && code[i].name === name) return i + 1;
  }
  throw new CellError(`FOR senza NEXT: ${name}`);
}

function indexOfFor(code, nextAt, name) {
  for (let i = nextAt - 1; i >= 0; i -= 1) {
    if (code[i].op === "for" && code[i].name === name) return i;
  }
  throw new CellError(`NEXT senza FOR corrispondente`);
}

export function runCell(cellText, cexText, inputValues = [], known = []) {
  return execute(cellText, cexText, inputValues, known).output;
}

function execute(cellText, cexText, inputValues, known = []) {
  const present = new Set(known);
  const missing = referencedCells(cellText).filter((name) => !present.has(name));
  if (missing.length) throw new CellError(`cellula non trovata: ${missing[0]}`);

  const code = cexText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const op = parseOpcode(line);
      if (!op) throw new CellError(`istruzione non ammessa: ${line}`);
      return op;
    });

  const streams = {};
  const output = [];
  const chars = [];
  let ordering = false;
  let channelOpen = true;
  let inputAt = 0;
  let pc = 0;
  let steps = 0;

  while (pc < code.length) {
    steps += 1;
    if (steps > 100000) throw new CellError("esecuzione troppo lunga");
    const op = code[pc];
    if (op.op === "sound") {
      if (op.hz !== "0") output.push(op.hz);
      pc += 1;
    } else if (op.op === "close") {
      pc += 1;
    } else if (op.op === "delay") {
      pc += 1;
    } else if (op.op === "send") {
      pc += 1;
    } else if (op.op === "release") {
      output.push(op.value);
      pc += 1;
    } else if (op.op === "ordering") {
      ordering = true;
      pc += 1;
    } else if (op.op === "char") {
      if (!ordering) throw new CellError("senza (1..n) i segnali del tessuto non hanno un ordinamento");
      chars.push(op.value);
      pc += 1;
    } else if (op.op === "add-stream") {
      streams[op.name] = 0;
      pc += 1;
    } else if (op.op === "line-input") {
      if (!channelOpen) throw new CellError("canale chiuso");
      if (inputAt >= inputValues.length) throw new CellError("input assente");
      streams[op.name] = String(inputValues[inputAt]);
      inputAt += 1;
      pc += 1;
    } else if (op.op === "close") {
      channelOpen = false;
      pc += 1;
    } else if (op.op === "print") {
      output.push(String(streams[op.name]));
      pc += 1;
    } else if (op.op === "for") {
      const start = op.start === undefined ? 0 : limitOf(op.start, streams);
      const limit = limitOf(op.limit, streams);
      streams[op.name] = start;
      pc = start > limit ? indexAfterNext(code, pc, op.name) : pc + 1;
    } else if (op.op === "next") {
      const forAt = indexOfFor(code, pc, op.name);
      const limit = limitOf(code[forAt].limit, streams);
      streams[op.name] = Number(streams[op.name]) + 1;
      pc = streams[op.name] <= limit ? forAt + 1 : pc + 1;
    } else if (op.op === "assign") {
      streams[op.name] = limitOf(op.source, streams);
      pc += 1;
    } else if (op.op === "mul") {
      streams[op.name] = limitOf(op.name, streams) * limitOf(op.source, streams);
      pc += 1;
    } else if (op.op === "write" || op.op === "write-dream") {
      pc += 1;
    } else if (op.op === "add-dream") {
      pc += 1;
    }
  }

  if (ordering) output.push(chars.join(""));
  return { output, steps };
}

function cloneCell(cell, dream) {
  const tipo = cell.tipo ?? cell.name;
  const used = new Set((cell.tissue ?? []).map((item) => item.name));
  let name = `${cell.name}Copia`;
  let n = 2;
  while (used.has(name) || name === cell.name) {
    name = `${cell.name}Copia${n}`;
    n += 1;
  }
  return {
    name,
    tipo,
    opcode: cell.opcode.slice(),
    dream: dream.map((item) => ({ ...item })),
    fitness: cell.fitness,
  };
}

function fitnessLines(fitness, phase) {
  return fitness?.[phase] ?? [];
}

export function runSession(cell, inputValues) {
  const dream = openDream((cell.dream ?? []).map((item) => ({ ...item })));
  const host = { areas: { Dream: dream } };
  const tipo = cell.tipo ?? cell.name;
  const tissue = [{ name: cell.name, tipo, opcode: cell.opcode.slice(), dream, fitness: cell.fitness }];
  const traces = [];
  const history = [];
  const duplication = fitnessLines(cell.fitness, "Clone");
  const shutdown = fitnessLines(cell.fitness, "Clean");
  const largeLine = duplication.find((line) => line.startsWith("numeri grandi "));
  const largeAt = largeLine ? Number(largeLine.split(" ")[2]) : null;
  const fast = duplication.includes("stimoli veloci");
  const diminishing = shutdown.includes("stimoli in diminuzione");
  const checkTissue = shutdown.includes("verifica tessuto");
  let alive = true;
  let duplicated = false;
  let previous = null;

  for (const input of inputValues) {
    if (!alive) {
      traces.push({ stimolo: String(input), scelta: "spenta", output: "", passi: 0, decisione: "spenta", tessuto: tissue.map((item) => item.name) });
      history.push(dream.map((item) => ({ ...item })));
      continue;
    }
    const knownItem = dream.find((item) => item.input === String(input) && !item.memoria);
    const wasEmpty = Boolean(knownItem && knownItem.output === null);
    let trace;
    const fixed = releaseFixed(host, input);
    if (fixed !== null) {
      trace = { stimolo: String(input), scelta: "dream", output: fixed, passi: 1 };
    } else {
      const mark = performance.now();
      const ran = execute("", `${cell.opcode.join("\n")}\n`, [input]);
      const output = ran.output.at(-1);
      if (output === undefined) throw new CellError("output assente");
      const tempo = Number((performance.now() - mark).toFixed(3));
      const row = noteDream(host, input, output, tempo);
      row.passi = ran.steps;
      trace = { stimolo: String(input), scelta: wasEmpty ? "peso" : "genotipo", output, passi: ran.steps };
    }

    const value = Number(input);
    const previousValue = previous === null ? null : Number(previous);
    const large = largeAt !== null && value >= largeAt;
    const previousLarge = previousValue !== null && previousValue >= largeAt;
    if (fast && large && previousLarge && !duplicated) {
      const copia = cloneCell({ ...cell, tipo, tissue }, dream);
      tissue.push(copia);
      duplicated = true;
      trace.decisione = "Clone";
      trace.copia = copia.name;
    } else if (diminishing && previousValue !== null && value < previousValue) {
      const others = tissue.filter((item) => item.tipo === tipo && item.name !== cell.name);
      if (checkTissue && others.length === 0) {
        trace.decisione = "resta";
      } else {
        const remaining = tissue.filter((item) => item.name !== cell.name);
        tissue.splice(0, tissue.length, ...remaining);
        alive = false;
        trace.decisione = "Clean";
      }
    } else {
      trace.decisione = "resta";
    }
    trace.tessuto = tissue.map((item) => item.name);
    traces.push(trace);
    history.push(dream.map((item) => ({ ...item })));
    previous = String(input);
  }
  return { traces, history, tissue };
}

export function runPhase(cell, phase) {
  if (!cell.fitness) throw new CellError("fitness assente");
  const body = cell.fitness[phase];
  if (!body) throw new CellError(`fase non ammessa: ${phase}`);
  const code = body.filter((line) => !isFitnessRule(line));
  const ran = code.length ? execute("", `${code.join("\n")}\n`, []) : { output: [], steps: 0 };
  if (phase === "Clean") return { fase: phase, output: ran.output, spento: true };
  if (phase === "Clone") {
    const copia = cloneCell(cell, cell.dream ?? []);
    return { fase: phase, output: ran.output, copia };
  }
  if (phase === "Mutation") {
    return { fase: phase, output: ran.output, opcode: cell.opcode.slice(), mutazione: "nessuna" };
  }
  throw new CellError(`fase non ammessa: ${phase}`);
}

export function loadProgram(source, dir, sourcePath, localFiles) {
  const compiled = compileSource(source, { sourcePath, localFiles });
  // Track the compiled inputs, not the live CEX or the mutable Dream backup.
  const manifest = path.join(dir, ".cell-build.json");
  const signatures = Object.fromEntries(compiled.map(cell => [cell.name, JSON.stringify(filesFor(cell))]));
  const previous = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")) : {};
  const changed = compiled.filter(cell => (Object.hasOwn(previous, cell.name) && previous[cell.name] !== signatures[cell.name])
    || Object.keys(filesFor(cell)).some(name => !fs.existsSync(path.join(dir, name))));
  const exists = changed.length === 0;
  if (!exists) {
    fs.mkdirSync(dir, { recursive: true });
    for (const cell of changed) {
      for (const [name, text] of Object.entries(filesFor(cell))) {
        fs.writeFileSync(path.join(dir, name), text);
      }
    }
  }
  if (!exists || !fs.existsSync(manifest)) fs.writeFileSync(manifest, JSON.stringify({...previous, ...signatures}));
  const cells = openThreads(connect(
    compiled.map((cell) => {
      const stem = cell.buildName ?? cell.name;
      const backup = fs.readFileSync(path.join(dir, `${stem}.CBK`), "utf8");
      return createCell({
        name: cell.name,
        buildName: stem,
        meta: fs.readFileSync(path.join(dir, `${stem}.CELL`), "utf8").split(/\r?\n/).filter(Boolean),
        opcode: fs.readFileSync(path.join(dir, `${stem}.CEX`), "utf8").split(/\r?\n/).filter(Boolean),
        dream: dreamFromBackup(backup),
        fitness: fitnessFromBackup(backup),
      });
    }),
    compiled.entry ?? null,
    compiled.routes ?? [],
  ));
  return {
    exists,
    created: changed.map((cell) => cell.name),
    cells,
    entry: compiled.entry ?? null,
  };
}

function persistCount(cells, dir) {
  for (const cell of cells) {
    if (!cell.areas?.Kernel?.some((instruction) => instruction.function === "SCRIVI DREAM")) continue;
    const record = {
      name: cell.name,
      meta: [],
      opcode: cell.genotype ?? [],
      dream: cell.areas.Dream,
      fitness: cell.areas.Fitness ?? null,
    };
    fs.writeFileSync(path.join(dir, `${cell.buildName ?? cell.name}.CBK`), filesFor(record)[`${cell.name}.CBK`]);
  }
}

function togetherOf(cells) {
  return cells.some((cell) => cell.order?.length && (cell.placeCells ?? []).some((place) => place.entanglements.input.some((bond) => bond.open === "input" && bond.tissue === cell.name && bond.together)));
}

export function activateProgram(source, dir) {
  const loaded = loadProgram(source, dir);
  const chain = stimulate(loaded.cells, null, loaded.entry);
  persistCount(loaded.cells, dir);
  return {
    ...loaded,
    chain,
    order: loaded.cells.flatMap((cell) => cell.order ?? []),
    together: togetherOf(loaded.cells),
  };
}

export function prepareExecution(loaded, execute, { events = [], instruction, output, trace, onLoad, onFailure, signal, machine: options, autonomous = false } = {}) {
  const lifetime = new AbortController();
  const active = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
  active.throwIfAborted();
  const byName = new Map(loaded.cells.map((cell) => [cell.name, cell]));
  const machine = new Machine(loaded.cells, { ...options, trace });
  loaded.machine = machine;
  onLoad?.(loaded);
  const traceBond = trace && ((bond, stimulus) => trace({ kind: 'bond', bond, stimulus }));

  const subscriptions = new Map();
  const background = new Set();
  // A device must be able to supply a later stimulus to a suspended cycle.
  const deviceDelivery = new AsyncLocalStorage();
  function schedule(task) {
    const job = task.catch(error => {
      lifetime.abort(error);
      onFailure?.(error);
    }).finally(() => background.delete(job));
    background.add(job);
  }
  async function drain() {
    while (background.size) {
      active.throwIfAborted();
      await Promise.all([...background]);
    }
    active.throwIfAborted();
  }
  for (const cell of loaded.cells) {
    for (const bond of cell.entanglements.output) {
      if (!bond.observed) continue;
      const channels = subscriptions.get(cell) ?? new Map();
      subscriptions.set(cell, channels);
      const key = bond.tissue + "/" + bond.observed;
      if (!channels.has(key)) channels.set(key, { values: [], signal: new EventEmitter() });
    }
  }

  async function waitForOutput(cell, scope, step, signal) {
    const bond = cell.entanglements.input.find((link) => link.observed === step.source && link.tissue === scope);
    if (!bond) throw new CellError("legame di ascolto assente: " + step.source);
    const channel = subscriptions.get(bond.from).get(scope + "/" + step.source);
    while (true) {
      signal.throwIfAborted();
      if (!channel.values.length) {
        await once(channel.signal, "output", { signal });
        continue;
      }
      const value = channel.values.shift();
      transit(bond, value);
      if (value === step.value || Number(value) === Number(step.value)) return;
    }
  }

  async function clone(parent, destination) {
    if (destination !== machine.id && !machine.bridge?.has(destination)) {
      trace?.({ kind: "unreachable", cell: parent, stimulus: destination });
      return;
    }
    const group = machine.groups.get(parent.runtime.origin);
    const copy = createCell({ name: parent.name + "#" + group.length, opcode: parent.genotype });
    copy.areas.Dream = structuredClone(parent.areas.Dream);
    copy.dreamStats = structuredClone(parent.dreamStats);
    copy.areas.Fitness = structuredClone(parent.areas.Fitness);
    copy.device = parent.device;
    copy.replicaOf = parent.replicaOf ?? parent.name;
    copy.parentId = parent.parentId;
    copy.kernelKeys = structuredClone(parent.kernelKeys);
    copy.portKeys = Object.fromEntries(["input","output"].map(side =>
      [side,parent.runtime[side].map(port => port.key)]));
    for (const side of ["input", "output"]) {
      copy.entanglements[side] = parent.entanglements[side].map(bond => ({
        ...bond, [side === "input" ? "to" : "from"]: copy, stimulus: undefined, waiting: true,
      }));
    }
    const outgoing = new Map(parent.entanglements.output.map((b, i) => [b, copy.entanglements.output[i]]));
    for (const link of copy.entanglements.input) {
      link.continues = outgoing.get(link.continues) ?? link.continues;
      if (link.branches) link.branches = link.branches.map(b => outgoing.get(b) ?? b);
    }
    openThreads([copy]);
    const r = machine.open(copy, parent.runtime.origin);
    r.preparing = true;
    r.machine = destination;
    loaded.cells.push(copy);
    trace?.({ kind: "clone", cell: copy, tissue: parent.name, stimulus: destination });
    if (destination !== machine.id) {
      try {
        r.version = await machine.bridge.install(destination, copy, active);
      } catch (error) {
        active.throwIfAborted();
        r.retired = true;
        copy.thread.running = false;
        machine.addresses.delete(r.address);
        trace?.({ kind: "unreachable", cell: parent, stimulus: destination });
        return;
      }
    }
    r.preparing = false;
  }

  async function fitness(cell) {
    if (cell.areas.Fitness) {
      const result = runPhase({ fitness: cell.areas.Fitness, opcode: cell.genotype, dream: cell.areas.Dream }, "Mutation");
      trace?.({ kind: "fitness", cell, stimulus: result.output });
    }
  }

  async function observe(cell, field) {
    // Re-evaluate only guards that depend on the transition, never replay a
    // consumer or a DELAY just because the state changed.
    for (const [k,kernel] of cell.kernels.entries()) {
      const guards = kernel.filter(step => !step.veto && !step.wait && !step.install && !step.control && step.guard &&
        (step.guard.left === field || (field === "STATE" && step.guard.left === "PREVIOUS STATE")));
      if (guards.length) await executeKernel(cell, guards, cell.name, null, [], cell.name, undefined, true, {k});
    }
  }

  deliver.learnSequence = (name, sample, output, emittedAt = performance.now()) => {
    const cell = byName.get(name);
    if (!cell?.numericSequence || output == null || anomalous(sample.input)) return;
    const prediction = predict(cell, sample.input, machine.dream);
    if (prediction) prediction.anticipate = false;
    learn(cell, sample.input, output, emittedAt - sample.start, prediction);
    trace?.({kind:"learning", cell, tissue:name, stimulus:output, detail:"Dream della trama"});
  };

  deliver.schedule = schedule;
  deliver.resolveInput = bond => {
    const source = bond.to;
    if (!source.runtime || machine.groups.get(source.runtime.origin).length === 1) {
      return source.runtime?.retired ? null : bond;
    }
    const selected = machine.select(source);
    if (!selected) return null;
    if (selected === source) return bond;
    return selected.entanglements.input[source.entanglements.input.indexOf(bond)] ?? bond;
  };

  async function deliver(source, line, stimulus, senders = [], scope = line, incoming, selected = false, advance) {
    active.throwIfAborted();
    if (!source.runtime) machine.open(source);
    const cell = selected ? source : machine.select(source);
    if (!cell) return SUPPRESS_OUTPUT;
    const r = cell.runtime;
    const index = Math.max(0, source.entanglements.input.indexOf(incoming));
    const started = performance.now();
    r.busy++;
    try {
      if (cell !== source) {
        begin(cell, stimulus, false);
        incoming = cell.entanglements.input[index];
      }
      if (r.machine !== machine.id) {
        const response = await machine.bridge.deliver(cell, index, stimulus, active);
        if (response.dream) cell.areas.Dream = response.dream;
        if (response.dreamStats) cell.dreamStats = response.dreamStats;
        Object.assign(r, { state:response.state, previous:response.previous, retired:response.retired });
        for (const side of ["input", "output"]) {
          for (const [i, info] of (response[side] ?? []).entries()) {
            if (!info) continue;
            const port = r[side][machine.slot(cell,side,info.key ?? String(i+1))];
            port.last = info.last;
            port.remoteDepth = info.depth;
            port.remoteBytes = info.bytes;
            port.remotePressure = info.pressure;
          }
        }
        trace?.({kind:"cell", cell, tissue:line, stimulus});
        const route = cell.entanglements.output.find(b => b?.outputRoute && (!b.scope || b.scope === scope));
        if (route) {
          for (const value of response.outputs) {
            machine.port(cell, "OUTPUT").channel.last = value;
            await releaseOutput(route, value, deliver, traceBond, line);
          }
        }
        return response.outputs.length ? { branches: response.outputs.map(output => ({ output })) } : SUPPRESS_OUTPUT;
      }
      r.deliveries++;
      if (r.state === "SLEEP") machine.transition(cell, "RUNNING");
      for (const slot of r.kernels) slot.suspended = false;
      const waiting = new Set(r.kernels.filter(slot => slot.state === "WAITING"));
      const input = machine.portAt(cell,"input",index);
      if (stimulus !== undefined) {
        machine.enqueue(input, stimulus,cell,"INPUT[" + input.key + "]");
        if (cell.memoizable) (input.arrivals ??= []).push(started);
        machine.notify(input, "INPUT");
      }
      trace?.({ kind: 'cell', cell, tissue: line, stimulus });
      await execute?.(cell, line, stimulus);
      const soundKernel = cell.device === "AUDIO" && cell.areas.Kernel.some((step) => step.function === "SOUND" && step.hz === undefined);
      if (OUTPUT_DEVICES.has(cell.device) && !soundKernel) {
        await output?.(cell, line, machine.read(cell, "INPUT[" + input.key + "]"));
      }
      // A kernel never re-enters itself. Other kernels of this cell have
      // independent cycles, registers and waits.
      const branches = await runCycles(cell, line, stimulus, senders, scope, incoming,
        r.kernels.flatMap((slot,k) => waiting.has(slot) ? [] : [k]), advance, input);
      if (!machine.policy) machine.assess(cell, stimulus, started);
      return !branches.length ? SUPPRESS_OUTPUT : branches.length === 1 ? branches[0] : { branches: branches.flatMap(b => b?.branches ?? [b]) };
    } finally {
      machine.finish(cell, started);
      if (!active.aborted && r.machine === machine.id) await machine.settle(cell, clone, fitness, observe);
    }
  }

  async function runCycles(cell, line, stimulus, senders, scope, incoming, indices, advance, input) {
    const r = cell.runtime;
    const jobs = new Set();
    const results = [];
    let failed;
    function control(k, action) {
      const slot = r.kernels[k];
      if (!slot) throw new CellError("Kernel assente: KERNEL[" + (k+1) + "]");
      if (action === "SLEEP") {
        slot.suspended = true;
        // End this invocation only. A subsequent WAKE must never revive its continuation.
        slot.cycle?.abort();
        machine.kernelState(cell, k, "SLEEP");
      } else {
        slot.suspended = false;
        if (slot.state === "WAITING") slot.cycle?.abort();
        if ((slot.state === "SLEEP" || slot.state === "WAITING") && !slot.queued) launch(k, null, true);
      }
    }
    function launch(k, value, deferred = false) {
      const slot = r.kernels[k];
      const queuedDelivery = !deferred && r.cycles[k] && stimulus !== undefined;
      slot.queued = (slot.queued ?? 0) + 1;
      const cycle = async () => {
        if (deferred) await setImmediate();
        slot.queued--;
        if (slot !== r.kernels[k]) return SUPPRESS_OUTPUT;
        // A previous cycle can enter SLEEP after the next delivery was queued.
        // Wake only if that input is still pending, including a queued NULL.
        if (slot.suspended && queuedDelivery && input?.fifo.length) slot.suspended = false;
        if (slot.suspended) return SUPPRESS_OUTPUT;
        active.throwIfAborted();
        const invocation = slot.cycle = new AbortController();
        const signal = AbortSignal.any([active, slot.controller.signal, invocation.signal]);
        const emissions = [];
        const changes = new Map();
        machine.kernelState(cell, k, "RUNNING");
        try {
          const result = await executeKernel(cell, cell.kernels[k], line, value, senders, scope, incoming, false,
            {k, signal, install, control, slot, changes, emissions});
          if (autonomous &&
              !slot.suspended && !slot.queued && !slot.scheduled && !signal.aborted &&
              machine.continuesAutonomously(cell.kernels[k],changes)) {
            slot.scheduled = true;
            schedule(repeat(cell,k,slot,line,scope,incoming));
          }
          return result;
        } catch (error) {
          if (slot.controller.signal.aborted && !active.aborted) return SUPPRESS_OUTPUT;
          if (invocation.signal.aborted && !active.aborted && error.name === "AbortError")
            return emissions.length ? {branches:emissions} : SUPPRESS_OUTPUT;
          throw error;
        } finally {
          delete slot.cycle;
          if (slot === r.kernels[k]) machine.kernelState(cell, k, "SLEEP");
        }
      };
      const work = (r.cycles[k] ?? Promise.resolve()).then(cycle);
      r.cycles[k] = work;
      const job = work.then(result => advance ? advance(result) : results.push(result)).catch(error => {
        failed ??= error;
        lifetime.abort(error);
      }).finally(() => {
        if (r.cycles[k] === work) r.cycles[k] = null;
        jobs.delete(job);
      });
      jobs.add(job);
    }
    function install(target, code) {
      const key = machine.kernelKey(cell,target);
      const existing = machine.kernelIndex(cell,target);
      const k = existing < 0 ? cell.kernels.length : existing;
      const body = isCellCode(code) ? code.code : code;
      const opcode = bindDreamLabels(compileKernelCode(body), new Map(), cell.areas.Dream.map(row => row.input));
      const replacement = createCell({name:cell.name, opcode}).kernels[0];
      // Validate before interrupting the old cycle. Only the code is inherited.
      const parts = [[]];
      for (const item of cell.genotype) {
        if (item === "BEGIN KERNEL") parts.push([]);
        else parts.at(-1).push(item);
      }
      parts[k] = opcode;
      r.kernels[k]?.controller.abort();
      r.kernels[k] = kernelRuntime();
      r.cycles[k] = null;
      cell.kernels[k] = replacement;
      cell.kernelKeys[k] ??= key;
      cell.genotype = parts.flatMap((part,i) => i ? ["BEGIN KERNEL", ...part] : part);
      cell.areas.Kernel = cell.kernels.flat();
      cell.memoizable = false;
      machine.notify(cell, "KERNEL[" + spelling(key) + "]");
      trace?.({kind:"rna", cell, stimulus:key, detail:"RNA → KERNEL[" + spelling(key) + "]"});
      launch(k, null, true);
    }
    for (const k of indices) launch(k, stimulus);
    while (jobs.size) await Promise.all(jobs);
    if (failed) throw failed;
    return results;
  }

  // A newly attached output may already hold frozen stimuli. Serialize the
  // backlog with subsequent writes and leave the rest queued on disconnect.
  machine.onConnected = link => {
    const source = link.from;
    const index = source.entanglements.output.indexOf(link);
    const channel = source.runtime.output[index];
    if (!channel?.fifo.length) return;
    const count = channel.fifo.length;
    const transmit = async () => {
      for (let i=0;i<count && channel.fifo.length && link.to;i++) {
        active.throwIfAborted();
        const value = machine.dequeue(channel);
        trace?.({kind:"dequeue",cell:source,tissue:link.tissue,stimulus:value});
        schedule(setImmediate().then(()=>releaseOutput(link,value,deliver,traceBond,link.tissue)));
      }
    };
    const job = (channel.tail ?? Promise.resolve()).then(transmit);
    channel.tail = job;
    schedule(job.finally(()=>{ if (channel.tail === job) channel.tail = null; }));
  };

  async function executeKernel(cell, kernel, line, stimulus, senders, scope, incoming, observing = false, context) {
    const signal = context?.signal ?? active;
    const soundKernel = cell.device === "AUDIO";
    const slot = context?.slot;
    const memory = new Map();
    let book;
    const constant = cell.genotype.find((opcode) => opcode.startsWith("RILASCIO "));
    const emissions = context?.emissions ?? [];
    const onStep = trace && ((step) => trace({ kind: "kernel", cell, tissue: line, step }));
    const origin = {cell:cell.name, kernel:(context?.k ?? 0) + 1};
    const identity = {CELLID:cell.cellIndex,PARENTID:cell.parentId,KERNELID:cell.kernelKeys[origin.kernel-1]};
    const read = text => {
      if (text.startsWith("@")) return readRegister(memory,text.slice(1));
      if (text === "FOR" || text.startsWith("FOR ")) return (book ??= new Book(machine,cell)).read(text,read);
      return machine.read(cell, text, read, origin, pathOf);
    };
    const pathOf = target => target.startsWith("FOR VALUE") ? book?.path(target,read) : machine.memoryTarget(target,read);
    const inlet = "INPUT[" + machine.portAt(cell,"input",Math.max(0,cell.entanglements.input.indexOf(incoming))).key + "]";
    async function emit(target, value, onEnqueued) {
      const { channel, bond, index } = machine.port(cell, target, read);
      if (value === undefined) return;
      channel.last = value;
      machine.notify(channel, "OUTPUT");
      machine.enqueue(channel, value,cell,"OUTPUT[" + channel.key + "]");
      onEnqueued?.(performance.now());
      trace?.({ kind: "fifo", cell, tissue: line, stimulus: value });
      const direct = cell.entanglements.output.filter(link => link?.outputRoute && (!link.scope || link.scope === scope));
      const explicit = index !== 0 || bond?.dynamic || (observing && !direct.length);
      const links = explicit ? [bond] : direct.slice(0, 1);
      // Preserve the sequencing edge (including DELAY and feedback) separately
      // from immediate outputs to device routes.
      if (!explicit) emissions.push({output: value});
      const connected = link => link?.to || link?.passages?.length || link?.inlet !== undefined;
      if (!links.some(connected) && (explicit || (!connected(incoming?.continues) &&
          !incoming?.branches?.some(connected) && !connected(bond)))) return;
      const path = [...senders, cell.name];
      const transmission = async () => {
        const current = machine.dequeue(channel);
        trace?.({kind:"dequeue", cell, tissue:line, stimulus:current});
        for (const link of links.filter(Boolean)) {
          if (path.includes(link.to?.name) && !link.feedback && !link.dynamic && link.outputRoute) {
            throw new CellError("ciclo OUTPUT: " + [...path, link.to.name].join(" -> "));
          }
          const transmit = () => releaseOutput(link, current, (reached, name, input, _, context, next) =>
            deliver(reached, name, input, link.dynamic ? [] : path, context, next), traceBond, line);
          if (link.dynamic || path.includes(link.to?.name)) schedule(setImmediate().then(transmit));
          else await transmit();
        }
      };
      const job = channel.tail ? channel.tail.then(transmission) : transmission();
      channel.tail = job;
      try { await job; } finally { if (channel.tail === job) channel.tail = null; }
    }

    function calculate(step) {
      const register = step.target.startsWith("@");
      const target = register ? step.target : pathOf(step.target);
      if (!target) return;
      const left = !register && step.inPlace ? machine.readMemory(cell,target) : read(step.operand);
      const right = step.addend && read(step.addend);
      const comparison = Object.hasOwn(comparisons,step.function);
      if (!comparison && step.addend && right == null) return;
      const value = arithmetic(step.function,comparison ? left : left ?? "0",right,origin);
      if (step.target.startsWith("@")) memory.set(step.target.slice(1),value);
      else machine.writeMemory(cell,target,value,context?.changes);
    }

    if (cell.memoizable && !observing) {
      const input = read(inlet);
      if (input == null) return SUPPRESS_OUTPUT;
      const arrival = machine.port(cell, inlet).channel.lastArrival ?? performance.now();
      let emittedAt;
      const steps = trace ? [] : null;
      let count = 0;
      const record = step => { count++; steps?.push(step); };
      const start = performance.now();
      const fixed = anomalous(input) ? null : releaseFixedRow(cell, input);
      const prediction = fixed || anomalous(input) ? null : predict(cell, input, machine.dream);
      const anticipated = prediction?.anticipate;
      if (anticipated) {
        await emit("OUTPUT", prediction.output, time => {
          emittedAt = time;
          trace?.({kind:"prediction", cell, tissue:line, stimulus:prediction.output,
            detail:"Dream · anticipo · " + (time - arrival).toFixed(5) + " ms"});
        });
      }
      const computeStart = anticipated ? performance.now() : start;
      let result = fixed?.output;
      cell.cache = fixed !== null;
      if (!cell.cache) {
        for (const step of kernelSteps(kernel.slice(1), memory, input, record, undefined, identity)) {
          record(step);
          if (step.arithmetic) calculate(step);
          else result = readRegister(memory, step.output.slice(1));
        }
      }
      if (result == null) return SUPPRESS_OUTPUT;
      const elapsed = performance.now() - computeStart;
      const row = anomalous(input) ? {} : fixed ?? learn(cell, input, result, elapsed, prediction);
      if (cell.cache) {
        row.tempoDream = elapsed;
        row.riusi = (row.riusi ?? 0) + 1;
      } else row.passi = count;
      if (steps) for (const step of steps) onStep(step);
      const detail = (cell.cache ? "Dream" : "Kernel") + " · " + elapsed.toFixed(5) + " ms · " +
        count + " passi Kernel" + (cell.cache && row.passi ? " · " + row.passi + " evitati" : "");
      function recordResponse(time) {
        emittedAt = time;
        row.tempoRisposta = time - arrival;
        trace?.({kind:anticipated ? "verification" : "response", cell, tissue:line, stimulus:result,
          detail:detail + " · risposta " + row.tempoRisposta.toFixed(5) + " ms"});
      }
      if (anticipated) recordResponse(emittedAt);
      else await emit("OUTPUT", result, recordResponse);
      return emissions.length ? { ...emissions[0], anticipated, emittedAt } : SUPPRESS_OUTPUT;
    }

    const steps = kernelSteps(kernel, memory, stimulus, onStep, () => read(inlet), identity);
    while (true) {
      signal.throwIfAborted();
      if (slot?.suspended) {
        return emissions.length ? {branches:emissions} : SUPPRESS_OUTPUT;
      }
      const {done, value:step} = steps.next();
      if (done) break;
      if (step.arithmetic) {
        onStep?.(step);
        if (!machine.matches(cell,step.guard,read)) continue;
        calculate(step);
        continue;
      }
      if (step.function === "ADD INPUT") {
        onStep?.(step);
        const value = read(inlet);
        if (value == null) return SUPPRESS_OUTPUT;
        const row = cell.areas.Dream.find(item => item.input === "0");
        if (!row) throw new CellError("ADD INPUT richiede memoria 0 e uno stimolo numerico");
        machine.writeMemory(cell, "DREAM[0]", addValues(row.output,value),context?.changes);
        await emit("OUTPUT", row.output);
        continue;
      }
      if (step.function === "ACTION") {
        onStep?.(step);
        if (step.veto) continue;
        if (step.wait) {
          const pending = machine.wait(cell, step.guard, signal, read);
          if (!pending) continue;
          if (cell.runtime.state === "BIRTH") machine.transition(cell, "RUNNING");
          machine.kernelState(cell, context.k, "WAITING");
          deviceDelivery.getStore()?.();
          const alarm = machine.waitAlarmMs && trace && setTimeout(() => {
            if (signal.aborted) return;
            trace({kind:"wait-alarm",cell,tissue:line,stimulus:machine.waitAlarmMs,
              detail:"KERNEL[" + identity.KERNELID + "] WAIT > " + machine.waitAlarmMs + " ms"});
          },machine.waitAlarmMs);
          try {
            await pending;
          } finally {
            clearTimeout(alarm);
          }
          signal.throwIfAborted();
          machine.kernelState(cell, context.k, "RUNNING");
          continue;
        }
        if (!machine.matches(cell, step.guard, read)) continue;
        if (step.table) {
          const path = pathOf(step.target);
          if (path) machine.writeMemory(cell,path,lookupTable(step.table,read(step.operand)),context?.changes);
        } else if (step.mutation) {
          const target = pathOf(step.target);
          const source = step.operand && pathOf(step.operand);
          if (target && (!step.operand || source)) machine.mutateMemory(cell,step.mutation,target,source,context?.changes,origin);
        } else if (step.book) {
          (book ??= new Book(machine,cell)).open(step,read);
        } else if (step.move) book?.move(step.move);
        else if (step.control) {
          const target = step.target ? machine.kernelIndex(cell,step.target) : context.k;
          context.control(target, step.control);
          if (slot.suspended) {
            return emissions.length ? {branches:emissions} : SUPPRESS_OUTPUT;
          }
        }
        else if (step.clear) {
          if (step.target.startsWith("@")) memory.set(step.target.slice(1),clearAnomaly(read(step.target)));
          else {
            const target = pathOf(step.target);
            if (!target) continue;
            const value = machine.readMemory(cell,target);
            if (anomalous(value)) machine.writeMemory(cell,target,clearAnomaly(value),context?.changes);
          }
        }
        else if (step.consume) read(step.operand);
        else if (step.install) {
          if (!context) throw new CellError("Innesto RNA fuori ciclo");
          context.install(step.target, read(step.operand));
          if (signal.aborted) return SUPPRESS_OUTPUT;
        }
        else if (step.transition) machine.request(cell, step);
        else if (step.target.startsWith("DREAM[") || step.target.startsWith("FOR VALUE")) {
          const path = pathOf(step.target);
          if (path) machine.writeMemory(cell,path,read(step.operand),context?.changes);
        }
        else if (step.target.startsWith("ADDRESS")) machine.rewire(cell, step.target, read(step.operand), read);
        else await emit(step.target, read(step.operand));
        continue;
      }
      if (step.function === "SCRIVI DREAM" && cell.kernels.length === 1 && !incoming) {
        read("INPUT");
        continue;
      }
      if (step.function === "SCRIVI DREAM") {
        onStep?.(step);
        writeDream(cell, step);
        continue;
      }
      if (step.function === "OUTPUT" || step.function === "CONDITION" || step.function === "WAIT OUTPUT") {
        onStep?.(step);
        if (step.function === "WAIT OUTPUT") await waitForOutput(cell, scope, step, signal);
        if (step.function === "CONDITION" && (read(step.source) === step.value) !== (step.operator === "==")) continue;
        const operand = step.output;
        const value = operand.startsWith("@") ? readRegister(memory, operand.slice(1)) : read(operand);
        await emit("OUTPUT", value?.type === "pixel-buffer" ? encodePixels(value.tiles) : value);
        continue;
      }
      if (soundKernel && step.function === "SOUND" && step.hz === undefined) {
        onStep?.(step);
        const note = read(inlet);
        await output?.(cell, line, display(note));
        if (step.emit) {
          const outputPort = machine.port(cell, "OUTPUT").channel;
          outputPort.last = note;
          machine.notify(outputPort, "OUTPUT");
          for (const subscription of subscriptions.get(cell)?.values() ?? []) {
            subscription.values.push(note);
            subscription.signal.emit("output");
          }
        }
        continue;
      }
      if (step.function !== "SEND") {
        if (step.function === "DELAY" && !instruction) await sleep(Number(step.time), undefined, {signal});
        else await instruction?.(step, line, stimulus, signal);
        continue;
      }
      const named = byName.get(step.target);
      const target = named?.placeCells?.length === 1 && OUTPUT_DEVICES.has(named.placeCells[0].device) ? named.placeCells[0] : named;
      if (!target || INPUT_DEVICES.has(target.device) || OUTPUT_DEVICES.has(cell.device)) {
        throw new CellError("destinazione SEND non valida: " + step.target);
      }
      const stored = step.value?.startsWith("@") ? readRegister(memory, step.value.slice(1)) : step.value ?? stimulus;
      const value = stored?.type === "pixel-buffer" ? encodePixels(stored.tiles) : stored;
      trace?.({ kind: 'send', cell, target, tissue: line, stimulus: value });
      const sendPath = [...senders, cell.name];
      if (sendPath.includes(target.name)) throw new CellError("ciclo SEND: " + [...sendPath, target.name].join(" -> "));
      if (OUTPUT_DEVICES.has(target.device)) {
        begin(target, value, false);
        await deliver(target, line, value, sendPath);
      } else {
        await runStimulatedCell(target, value, (reached, channel, input, _senders, context) => deliver(reached, channel, input, sendPath, context), traceBond);
      }
    }
    if (emissions.length) return emissions.length === 1 ? emissions[0] : { branches: emissions };
    // Passive links and symbol composition have no programmable output instruction.
    if (signal.aborted) return SUPPRESS_OUTPUT;
    if (constant !== undefined) return { output: constant.slice("RILASCIO ".length) };
    if (!kernel.length || kernel[0].function === "CARATTERE") return { output: stimulus };
    return SUPPRESS_OUTPUT;
  }

  const inputs = loaded.cells.filter((cell) => INPUT_DEVICES.has(cell.device));
  function devicesFor(type) {
    const devices = inputs.filter((cell) => cell.device === type);
    if (!devices.length) throw new CellError("dispositivo di ingresso sconosciuto: " + type);
    return devices;
  }

  if (Array.isArray(events)) {
    for (const { type } of events) devicesFor(type);
  }

  function transit(bond, stimulus) {
    bond.stimulus = stimulus;
    bond.waiting = false;
    traceBond?.(bond, stimulus);
  }

  async function filterMutation(input, stimulus) {
    const bond = input.mutation;
    if (input === bond) return { bond, stimulus };
    transit(input, stimulus);
    const start = begin(input.to, stimulus, false);
    start.input = input;
    const output = await deliver(input.to, bond.tissue, stimulus, [], bond.tissue, input);
    return output === SUPPRESS_OUTPUT ? null : { bond, stimulus: output.output };
  }

  async function mutateTissue({ bond, stimulus }) {
    transit(bond, stimulus);
    let symbolCreated;
    let changes;
    if (bond.operation === "-") {
      changes = removeLastSymbol(bond.to);
      if (!changes) return;
    } else {
      if (typeof stimulus !== "string" || [...stimulus].length !== 1) throw new CellError("=>+ richiede uno stimolo simbolo");
      const name = holderName("char", stimulus);
      let symbol = byName.get(name);
      if (!symbol) {
        symbol = createCell({ name, symbol: stimulus, opcode: ["('" + stimulus + "')"] });
        openThreads([symbol]);
        machine.open(symbol);
        byName.set(name, symbol);
        loaded.cells.push(symbol);
        symbolCreated = symbol;
      }
      changes = appendSymbol(bond.to, symbol, stimulus);
    }
    trace?.({ kind: "growth", operation: bond.operation, cell: bond.to, symbol: symbolCreated, stimulus, ...changes });
    await runStimulatedCell(bond.to, null, deliver, traceBond);
  }

  async function receiveEvents() {
    if (Array.isArray(events) && !events.length) return;
    await setImmediate();
    for await (const { type, value } of events) {
      const devices = devicesFor(type);
      if (type === "NATURAL" && (!/^\d+$/.test(String(value)) || Number(value) > 1000)) {
        throw new CellError("Inserisci un intero naturale da 0 a 1000.");
      }
      const stimuli = type === "KEYBOARD" ? String(value ?? "") : [type === "NATURAL" ? String(Number(value)) : value];
      for (const stimulus of stimuli) {
        for (const cell of devices) {
          if (type === "KEYBOARD") cell.lastKey = stimulus;
          const outputPort = machine.port(cell, "OUTPUT").channel;
          outputPort.last = stimulus;
          machine.notify(outputPort, "OUTPUT");
          trace?.({ kind: "input", cell, stimulus });
          let suspend;
          const waiting = new Promise(resolve => { suspend = resolve; });
          const delivery = deviceDelivery.run(suspend, () => runInputDevice(cell, stimulus, deliver, traceBond));
          if (await Promise.race([delivery.then(() => false), waiting.then(() => true)])) schedule(delivery);
          const branches = cell.entanglements.output.filter((bond) => bond.mutation);
          const mutations = await Promise.all(branches.map((bond) => filterMutation(bond, stimulus)));
          for (const mutation of mutations) {
            if (mutation) await mutateTissue(mutation);
          }
        }
      }
    }
  }

  function reportFailure(error) {
    lifetime.abort(error);
    onFailure?.(error);
    throw error;
  }
  // Yield between autonomous cycles, including when there is no DELAY.
  // Keep the original route without injecting another stimulus into its FIFO.
  async function repeat(cell,k,slot,line,scope,incoming,initial = false) {
    const r = cell.runtime;
    await setImmediate();
    // The usual startup path may already have activated this Kernel.
    if (initial && slot.state !== "BIRTH") return;
    const runnable = () => !r.retired && !["SLEEP","APOPTOSIS"].includes(r.state) &&
      r.kernels[k] === slot && !slot.suspended && !slot.queued && !r.cycles[k];
    try {
      if (!runnable()) return;
      for (const port of r.output) if (port?.pressure) await machine.waitForDrain(port,active);
      for (const link of cell.entanglements.output) {
        const to = link?.to;
        if (!to?.runtime || !to.entanglements) continue;
        const port = to.runtime.input[to.entanglements.input.indexOf(link)];
        if (port?.pressure) await machine.waitForDrain(port,active);
      }
      active.throwIfAborted();
      if (!runnable()) return;
    } finally { slot.scheduled = false; }
    if (r.state === "BIRTH") machine.transition(cell,"RUNNING");
    const results = await runCycles(cell,line,undefined,[],scope,incoming,[k]);
    for (const result of results) {
      for (const part of result?.branches ?? [result]) {
        if (part === SUPPRESS_OUTPUT || part?.output === undefined) continue;
        for (const link of incoming?.branches ?? [incoming?.continues]) {
          if (link) schedule(releaseOutput(link,part.output,deliver,traceBond,line));
        }
      }
    }
    await machine.settle(cell,clone,fitness,observe);
  }
  if (autonomous) {
    for (const cell of loaded.cells) {
      for (const [k,kernel] of cell.kernels.entries()) {
        if (!machine.startsAutonomously(kernel)) continue;
        const inlet = cell.entanglements.input[0];
        const scope = inlet?.tissue ?? cell.name;
        schedule(repeat(cell,k,cell.runtime.kernels[k],scope,scope,inlet,true));
      }
    }
  }
  return {machine, deliver, receiveEvents, active, reportFailure, drain};
}

export async function runProgram(source, dir, execute, options = {}) {
  const loaded = loadProgram(source, dir, options.sourcePath, options.localFiles);
  const {deliver, receiveEvents, active, reportFailure, drain} = prepareExecution(loaded, execute, {...options,autonomous:true});
  const traceBond = options.trace && ((bond, stimulus) => options.trace({kind:"bond", bond, stimulus}));
  const [startup, input] = await Promise.allSettled([
    runLiving(loaded.cells, null, deliver, loaded.entry, traceBond).catch(reportFailure),
    receiveEvents().catch(reportFailure),
  ]);
  if (active.aborted) throw active.reason;
  if (startup.status === "rejected") throw startup.reason;
  if (input.status === "rejected") throw input.reason;
  await drain();
  const chain = startup.value;
  persistCount(loaded.cells, dir);
  return {
    ...loaded,
    chain,
    order: loaded.cells.flatMap((cell) => cell.order ?? []),
    together: togetherOf(loaded.cells),
  };
}

export function formatLiving(result) {
  const lines = result.exists ? ["NULL"] : result.created.map((name) => `cellula ${name}`);
  const sounds = result.chain.map((step) => (typeof step === "string" ? step : step.hz));
  const dreamLines = [];
  for (const cell of result.cells ?? []) {
    for (const row of cell.areas?.Dream ?? []) {
      if (row.tempo == null && !row.memoria) continue;
      const tempo = row.tempo == null ? "" : ` tempo ${row.tempo}`;
      const fisso = row.fissato ? " fissato" : "";
      const output = spelling(row.output) ?? "";
      const shown = typeof output === "object" ? JSON.stringify(output) : output;
      dreamLines.push(`dream ${row.input} -> ${shown}${tempo} frequenza ${row.frequenza ?? 0}${fisso}`);
    }
  }
  return [...lines, ...sounds, ...dreamLines].join("\n");
}

export function formatPhase(result) {
  const lines = [`fase ${result.fase}`];
  for (const line of result.output) lines.push(line);
  if (result.spento) lines.push("spento");
  if (result.copia) lines.push(`copia ${result.copia.name}`);
  if (result.mutazione) lines.push(`mutazione ${result.mutazione}`);
  return lines.join("\n");
}

export function formatSession(session) {
  return session.traces
    .map((trace, index) => {
      const lines = [
        `stimolo ${trace.stimolo}`,
        `scelta ${trace.scelta}`,
        `output ${trace.output}`,
        `passi ${trace.passi}`,
      ];
      for (const item of session.history[index]) {
        if (item.output === null) continue;
        const time = item.passi === null ? "iniziale" : `passi ${item.passi}`;
        lines.push(`dream ${item.input} -> ${spelling(item.output)} ${time}`);
      }
      for (const item of session.history[index]) {
        lines.push(`rete ${item.input} peso ${item.peso}`);
      }
      if (trace.decisione) lines.push(`decisione ${trace.decisione}`);
      if (trace.copia) {
        lines.push(`copia ${trace.copia}`);
        lines.push("dream copiato");
        lines.push("codice copiato");
      }
      if (trace.decisione === "Clean") lines.push("spento");
      if (trace.tessuto) lines.push(`tessuto ${trace.tessuto.join(" ")}`);
      return lines.join("\n");
    })
    .join("\n\n");
}
