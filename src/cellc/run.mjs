import { lookupTable } from "../../library/tables.mjs";
import { Book } from "./book.mjs";
import { isStream, anomalous, clearAnomaly, arithmetic, compare, comparisons, display, spelling, isCellCode } from "./numbers.mjs";
import { compileCycle } from "./opcode.mjs";
import { Machine, kernelRuntime } from "./machine.mjs";
import {readRecord} from "./fitness-journal.mjs";
import {createHash} from "node:crypto";
import { selectNetwork, liveFitness, recoverFitness } from "./network-fitness.mjs";
import { evolveKernel } from "./evolution.mjs";
import { learn, predict } from "./dream.mjs";
import { EventEmitter, once } from "node:events";
import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import { setImmediate, setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import {executableCode,codeValue} from "./cell1.mjs";
import { genomeOf, materialize } from "./genome.mjs";
import { changeGrowth, appendMember, detachMember, appendSymbol, begin, connect, createCell, noteDream, openDream, openThreads, releaseFixed, releaseFixedRow, releaseOutput, removeLastSymbol, runInputDevice, runLiving, runStimulatedCell, stimulate, SUPPRESS_OUTPUT, writeDream } from "./cell.mjs";
import { bindDreamLabels, CellError, compileKernelCode, compileSource, dreamFromBackup, filesFor, fitnessFromBackup, holderName, isFitnessRule } from "./compile.mjs";
import {deviceText} from "./device-text.mjs";
import { addValues, kernelSteps, readRegister } from "./kernel.mjs";
import { encodePixels } from "./video.mjs";
import { INPUT_DEVICES, OUTPUT_DEVICES, parseOpcode } from "./opcode.mjs";
import { capture, hydrate, selectGroup, detachGroup, reconnectGroup, unpackExecution } from "./checkpoint.mjs";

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

export function prepareExecution(loaded, execute, { events = [], instruction, output, trace, onLoad, onFailure, signal, machine: options, autonomous = false, remote, networkFitness } = {}) {
  const lifetime = new AbortController();
  const active = signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal;
  active.throwIfAborted();
  const byName = new Map(loaded.cells.map((cell) => [cell.name, cell]));
  const machine = new Machine(loaded.cells, { ...options, trace });
  if (loaded.checkpoint) hydrate(loaded,machine);
  loaded.machine = machine;
  onLoad?.(loaded);
  const traceBond = trace && ((bond, stimulus) => trace({ kind: 'bond', bond, stimulus }));

  const subscriptions = new Map();
  const background = new Set();
  const idleObservers = new Set();
  let live;
  const deviceOutput=output;
  function setNetworkFitness(enabled) {
    if (!enabled) {
      live?.invalidate();
      live=null;
      output=deviceOutput;
    } else if (!live && !remote && !options?.policy && !options?.mutateKernel &&
               loaded.cells.some(c=>INPUT_DEVICES.has(c.device))) {
      live=liveFitness(loaded,machine,prepareExecution,()=>background.size===0,active,trace);
      output=(cell,line,value)=>{
        live?.output(cell,value);
        return deviceOutput?.(cell,line,value);
      };
    }
    return Boolean(live);
  }
  setNetworkFitness(networkFitness ?? options?.networkFitness ?? (process.env.CELL_NETWORK_FITNESS==="1"));
  // A device must be able to supply a later stimulus to a suspended cycle.
  const deviceDelivery = new AsyncLocalStorage();
  function schedule(task) {
    if (!background.size) remote?.activity(true);
    const job = task.catch(error => {
      lifetime.abort(error);
      onFailure?.(error);
    }).finally(() => {
      background.delete(job);
      if (!background.size) {
        remote?.activity(false);
        for (const resolve of idleObservers) resolve();
      }
    });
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
      bond.stimulus=value;
      bond.waiting=false;
      traceBond?.(bond,value);
      if (compare("==",value,step.value)) return;
    }
  }

  // Keep the program alive between remote cycles, independently of debug clients.
  const activePeers=new Set();
  function replicaReceiver(cell) {
    let finish;
    return event => {
      if (active.aborted) return;
      live?.receive(cell,event);
      if (event.type === "busy") {
        activePeers.add(cell);
        if (!finish) schedule(new Promise(resolve=>{
          finish = resolve;
          active.addEventListener("abort",resolve,{once:true});
        }));
        return;
      }
      if (event.type === "idle" || event.type === "failure") {
        activePeers.delete(cell);
        if (finish) {
          active.removeEventListener("abort",finish);
          finish();
          finish = undefined;
        }
        if (event.type === "failure") {
          if (!cell.runtime.preparing) schedule(Promise.reject(new CellError(event.error)));
        } else {
          const {state,previous,next,retired} = event.status;
          Object.assign(cell.runtime,{state,previous,next,retired});
          if (event.dream) cell.areas.Dream = event.dream;
        }
        return;
      }
      if (event.type !== "output") return;
      const {index,output,value} = event;
      if (!Number.isSafeInteger(index) || index < 0 || index >= Math.max(1,cell.entanglements.input.length) ||
          !Number.isSafeInteger(output) || output < 0 || output >= Math.max(1,cell.entanglements.output.length))
        throw new CellError("Connettore della replica non valido");
      const inlet = cell.entanglements.input[index];
      const scope = inlet?.tissue ?? cell.name;
      const channel = machine.portAt(cell,"output",output);
      channel.last = value;
      machine.notify(channel,"OUTPUT");
      const route = cell.entanglements.output.find(link=>link?.outputRoute && (!link.scope || link.scope === scope));
      const links = output ? [cell.entanglements.output[output]]
        : [route,...(inlet?.branches ?? [inlet?.continues])];
      for (const link of new Set(links)) {
        if (link) schedule(releaseOutput(link,value,deliver,traceBond,scope));
      }
    };
  }

  // A dormant cell can be collected only after a full quiet interval. These
  // timers never hold open a command-line run or wake a suspended Kernel.
  const idleTimers=new WeakMap();
  machine.reviewIdle=cell=>{
    clearTimeout(idleTimers.get(cell));
    if (!cell.runtime || !machine.idleApoptosisMs || active.aborted || !machine.unused(cell)) return;
    idleTimers.set(cell,setTimeout(()=>{
      if (!active.aborted && machine.unused(cell))
        schedule(machine.settle(cell,clone,fitness,observe,true));
    },machine.idleApoptosisMs).unref());
  };

  async function clone(parent, destination, opcode=parent.genotype, automatic=false, selected) {
    if (destination !== machine.id && !machine.bridge?.has(destination)) {
      trace?.({ kind: "unreachable", cell: parent, stimulus: destination });
      return;
    }
    const group = machine.groups.get(parent.runtime.origin);
    const trial=selected ?? (automatic && destination===machine.id && evolveKernel(parent));
    if (trial) {
      parent.dreamStats.evolution=trial.report;
      if (trial.opcode) opcode=trial.opcode;
      trace?.({kind:"fitness",cell:parent,stimulus:structuredClone(trial.report),
        detail:trial.report.kernels
          ? "Fitness · "+trial.report.kernels+" Kernel · "+trial.report.barriers+" barriere"
          : "Fitness · "+trial.report.tested+" campioni · "+trial.report.before+" → "+trial.report.after+" passi"});
    }
    const copy = createCell({ name: parent.name + "#" + group.length, opcode });
    if(opcode===parent.genotype) copy.kernelImages=structuredClone(parent.kernelImages);
    if (trial?.changed && trial.opcode && parent.kernelImages)
      copy.kernelImages=parent.kernelImages.map((image,i)=>trial.changed[i] ? undefined : structuredClone(image));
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
    r.placement=parent.runtime.placement;
    r.preparing = true;
    r.machine = destination;
    loaded.cells.push(copy);
    trace?.({ kind: "clone", cell: copy, tissue: parent.name, stimulus: destination });
    if (destination !== machine.id) {
      try {
        r.version = await machine.bridge.install(destination, copy, active, replicaReceiver(copy), undefined, machine.bindings);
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
    if (autonomous && destination===machine.id) startKernels([copy]);
  }

  async function fitness(cell) {
    if (options?.mutateKernel) {
      // The host may propose a replacement for a child. Validate it through
      // the RNA compiler before creating any cell or changing its parent.
      const parts=cell.genotype.join("\n").split(/(?:^|\n)BEGIN KERNEL\n/);
      let changed=false;
      const labels=new Map();
      const opcode=parts.flatMap((part,k)=>{
        const proposed=options.mutateKernel({name:cell.name,key:structuredClone(cell.kernelKeys[k]),code:part.split("\n").join("; ")+";"});
        const original=part.split("\n");
        const lines=proposed==null ? original : bindDreamLabels(compileKernelCode(proposed),labels,cell.areas.Dream.map(row=>row.input));
        if (lines.join("\n")!==part) changed=true;
        return k ? ["BEGIN KERNEL",...lines] : lines;
      });
      if (changed) await clone(cell,machine.id,opcode);
    } else if (!cell.memoizable) {
      const trial=evolveKernel(cell,true);
      if (trial?.opcode) await clone(cell,machine.id,trial.opcode,false,trial);
      else if (trial) cell.dreamStats.evolution=trial.report;
    }
    if (cell.areas.Fitness) {
      const result = runPhase({ fitness: cell.areas.Fitness, opcode: cell.genotype, dream: cell.areas.Dream }, "Mutation");
      trace?.({ kind: "fitness", cell, stimulus: result.output });
    }
  }

  async function observe(cell, field) {
    // Re-evaluate only guards that depend on the transition, never replay a
    // consumer or a DELAY just because the state changed.
    for (const [k,kernel] of cell.kernels.entries()) {
      const guards = kernel.filter(step => !step.wait && !step.install && !step.control && step.guard &&
        (step.guard.left === field || (field === "STATE" && step.guard.left === "PREVIOUS STATE")));
      if (guards.length) await executeKernel(cell, guards, cell.name, null, [], cell.name, undefined, true, {k});
    }
  }

  deliver.learnSequence = (name, sample, output, emittedAt = performance.now()) => {
    const cell = byName.get(name);
    if (!cell?.numericSequence || output == null || anomalous(output) || anomalous(sample.input)) return;
    const prediction = predict(cell, sample.input, machine.dream);
    if (prediction) prediction.anticipate = false;
    learn(cell, sample.input, output, emittedAt - sample.start, prediction);
    cell.dreamStats.computed=(cell.dreamStats.computed??0)+1;
    trace?.({kind:"learning", cell, tissue:name, stimulus:output, detail:"Dream della trama"});
  };

  deliver.schedule = schedule;
  deliver.resolveInput = bond => {
    const source = bond.to;
    if (!source.runtime || machine.groups.get(source.runtime.origin).length === 1) {
      return source.runtime?.retired || source.runtime?.state==="APOPTOSIS" ? null : bond;
    }
    const selected = machine.select(source);
    if (!selected) return null;
    if (selected === source) return bond;
    return selected.entanglements.input[source.entanglements.input.indexOf(bond)] ?? bond;
  };

  async function deliver(source, line, stimulus, senders = [], scope = line, incoming, selected = false, advance, enqueued = false) {
    active.throwIfAborted();
    if (!source.runtime) machine.open(source);
    const cell = selected ? source : machine.select(source);
    if (!cell || cell.runtime.retired || cell.runtime.state==="APOPTOSIS") return SUPPRESS_OUTPUT;
    const r = cell.runtime;
    const index = Math.max(0, source.entanglements.input.indexOf(incoming));
    if (incoming?.conversion) {
      const port=machine.portAt(cell,"input",index);
      machine.enqueue(port,stimulus,cell,"INPUT["+port.key+"]");
      const value=machine.dequeue(port);
      port.last=value;
      if (value==null) return SUPPRESS_OUTPUT;
      // Serialize collection changes, without serializing unrelated tissues.
      const job=(edits.get(cell) ?? Promise.resolve()).then(()=>mutateTissue(incoming,value));
      edits.set(cell,job);
      try { await job; } finally { if (edits.get(cell)===job) edits.delete(cell); }
      return SUPPRESS_OUTPUT;
    }
    const started = performance.now();
    r.busy++;
    try {
      if (cell !== source) {
        begin(cell, stimulus, false);
        incoming = cell.entanglements.input[index];
      }
      if (r.machine !== machine.id) {
        const receipt=live?.request(cell,index,stimulus);
        const response = await machine.bridge.deliver(cell, index, stimulus, active, undefined, deviceDelivery.getStore());
        if (receipt) receipt.answer=structuredClone(response);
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
      const input = machine.portAt(cell,"input",index);
      if (r.frozen) {
        if (!enqueued && stimulus !== undefined) machine.enqueue(input,stimulus,cell,"INPUT["+input.key+"]");
        r.arrivals.push({index,line,scope,senders,stimulus});
        return SUPPRESS_OUTPUT;
      }
      r.deliveries++;
      if (r.state === "SLEEP") machine.transition(cell, "RUNNING");
      for (const slot of r.kernels) slot.suspended = false;
      const waiting = new Set(r.kernels.filter(slot => slot.state === "WAITING"));
      if (!enqueued && stimulus !== undefined) {
        machine.enqueue(input, stimulus,cell,"INPUT[" + input.key + "]");
        if (cell.memoizable) (input.arrivals ??= []).push(started);
        machine.notify(input, "INPUT");
      }
      trace?.({ kind: 'cell', cell, tissue: line, stimulus });
      await execute?.(cell, line, stimulus);
      if (OUTPUT_DEVICES.has(cell.device) && !cell.areas.Kernel.length) {
        await output?.(cell, line, deviceText(machine.read(cell, "INPUT[" + input.key + "]")));
      }
      // A kernel never re-enters itself. Other kernels of this cell have
      // independent cycles, registers and waits.
      const branches = await runCycles(cell, line, stimulus, senders, scope, incoming,
        r.kernels.flatMap((slot,k) => waiting.has(slot) ? [] : [k]), advance, input);
      if (!r.frozen && !machine.policy) machine.assess(cell, stimulus, started);
      return !branches.length ? SUPPRESS_OUTPUT : branches.length === 1 ? branches[0] : { branches: branches.flatMap(b => b?.branches ?? [b]) };
    } finally {
      machine.finish(cell, started);
      if (!active.aborted && r.machine === machine.id) await machine.settle(cell, clone, fitness, observe);
    }
  }

  async function runCycles(cell, line, stimulus, senders, scope, incoming, indices, advance, input, resume) {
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
        slot.capacityWait?.abort();
        machine.kernelState(cell, k, "SLEEP");
      } else {
        slot.suspended = false;
        if (slot.state === "WAITING") slot.cycle?.abort();
        if ((slot.state === "SLEEP" || slot.state === "WAITING") && !slot.queued) launch(k, null, true);
      }
    }
    function launch(k, value, deferred = false, saved) {
      const slot = r.kernels[k];
      const frame = saved ?? {line,scope,senders,value,inlet:cell.entanglements.input.indexOf(incoming)};
      (slot.jobs ??= []).push(frame);
      const queuedDelivery = !deferred && r.cycles[k] && stimulus !== undefined;
      slot.queued = (slot.queued ?? 0) + 1;
      const cycle = async () => {
        if (deferred) await setImmediate();
        slot.queued--;
        if (slot !== r.kernels[k]) return SUPPRESS_OUTPUT;
        if (r.frozen) return SUPPRESS_OUTPUT;
        // A previous cycle can enter SLEEP after the next delivery was queued.
        // Wake only if that input is still pending, including a queued NULL.
        if (slot.suspended && queuedDelivery && input?.fifo.length) slot.suspended = false;
        if (slot.suspended && !saved) {
          slot.jobs.splice(slot.jobs.indexOf(frame),1);
          return SUPPRESS_OUTPUT;
        }
        active.throwIfAborted();
        const invocation = slot.cycle = new AbortController();
        const signal = AbortSignal.any([active, slot.controller.signal, invocation.signal]);
        slot.frame = frame;
        const emissions = frame.emissions ??= [];
        const changes = new Map((frame.before ?? []).map(([key,before])=>[key,{before,rows:cell.areas.Dream}]));
        machine.kernelState(cell, k, "RUNNING");
        try {
          const result = await executeKernel(cell, cell.kernels[k], line, value, senders, scope, incoming, false,
            {k, signal, install, control, slot, changes, emissions, frame});
          if (r.frozen) return SUPPRESS_OUTPUT;
          if (autonomous &&
              !slot.suspended && !slot.queued && !slot.scheduled && !signal.aborted &&
              machine.cyclic(cell,k)) {
            slot.delay=machine.cycleDelay(slot,changes,emissions);
            slot.scheduled = true;
            slot.repeat = {line,scope,inlet:frame.inlet};
            schedule(repeat(cell,k,slot,line,scope,incoming));
          }
          return result;
        } catch (error) {
          if (r.frozen && invocation.signal.aborted && !active.aborted) return SUPPRESS_OUTPUT;
          if (slot.controller.signal.aborted && !active.aborted) return SUPPRESS_OUTPUT;
          if (invocation.signal.aborted && !active.aborted && error.name === "AbortError")
            return emissions.length ? {branches:emissions} : SUPPRESS_OUTPUT;
          throw error;
        } finally {
          delete slot.cycle;
          delete slot.saveLocals;
          delete slot.frame;
          if (r.frozen) {
            frame.before = [...changes].map(([key,item])=>[key,item.before]);
          } else {
            slot.jobs.splice(slot.jobs.indexOf(frame),1);
            // Yielding the CPU between cycles is invisible to WAIT STATE.
            if (slot===r.kernels[k] && (slot.suspended || (!slot.scheduled && !slot.queued)))
              machine.kernelState(cell,k,"SLEEP");
          }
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
    function install(target, code, read) {
      const key = machine.kernelKey(cell,target,read);
      const existing = cell.kernelKeys.findIndex(item=>spelling(item)===spelling(key));
      const k = existing < 0 ? cell.kernels.length : existing;
      const image=code?.type==="cell1-wire" && code.domain===6 ? structuredClone(code) : undefined;
      code=executableCode(code,machine.bindingNames);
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
      (cell.kernelImages??=[])[k]=image;
      cell.cycleModes[k]=compileCycle(replacement);
      cell.kernelKeys[k] ??= key;
      cell.genotype = parts.flatMap((part,i) => i ? ["BEGIN KERNEL", ...part] : part);
      cell.areas.Kernel = cell.kernels.flat();
      cell.memoizable = false;
      machine.notify(cell, "KERNEL[" + spelling(key) + "]");
      trace?.({kind:"rna", cell, stimulus:key, detail:"RNA → KERNEL[" + spelling(key) + "]"});
      launch(k, null, true);
    }
    for (const k of indices) launch(k, stimulus,false,resume);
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
      // Recheck the live route before consuming a packet, including fan-out.
      await setImmediate();
      for (let i=0;i<count && channel.fifo.length;i++) {
        if (source.entanglements.output[index]!==link || !(link.to || link.passages?.length)) break;
        active.throwIfAborted();
        const value = machine.dequeue(channel);
        trace?.({kind:"dequeue",cell:source,tissue:link.tissue,stimulus:value});
        schedule(releaseOutput(link,value,deliver,traceBond,link.tissue));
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
    const frame = context?.frame ?? {};
    const memory = new Map(frame.registers);
    let book;
    if (slot) slot.saveLocals = () => {
      frame.registers = [...memory];
      frame.levels = book?.levels;
    };
    if (frame.levels) {
      book = new Book(machine,cell);
      book.levels = frame.levels;
    }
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
      if (target.startsWith("OUTPUT ")) return machine.localAccess(cell,target,read,value,context?.changes);
      const { channel, bond, index } = machine.port(cell, target, read);
      if (value === undefined) return;
      channel.last = value;
      machine.notify(channel, "OUTPUT");
      if (index===0) for (const subscription of subscriptions.get(cell)?.values() ?? []) {
        subscription.values.push(structuredClone(value));
        subscription.signal.emit("output");
      }
      machine.enqueue(channel, value,cell,"OUTPUT[" + channel.key + "]");
      onEnqueued?.(performance.now());
      trace?.({ kind: "fifo", cell, tissue: line, port:channel.key, stimulus: value });
      if (remote) {
        // Peer addresses are descriptors, never local executable cells.
        if (bond?.to) machine.dequeue(channel);
        if (index === 0) emissions.push({output:value});
        else if (bond?.to) remote.emit(index,value,incoming);
        return;
      }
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

    if (!kernel.length && cell.entanglements.output.some(b=>b.conversion)) {
      await emit("OUTPUT",read(inlet));
      return SUPPRESS_OUTPUT;
    }
    // A name alone provides storage. Only an explicit conversion above
    // or an installed Kernel can consume and forward its input.
    if (!kernel.length && cell.implicit) return SUPPRESS_OUTPUT;
    if (!incoming && kernel[0]?.function==="CARATTERE" && cell.areas.Dream.some(row=>row.input==="0")) {
      await emit("OUTPUT",read("DREAM[0]"));
      return emissions[0] ?? SUPPRESS_OUTPUT;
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
      const row = anomalous(input) || anomalous(result) ? {} : fixed ?? learn(cell, input, result, elapsed, prediction);
      if (fixed) cell.dreamStats.hits=(cell.dreamStats.hits??0)+1;
      else cell.dreamStats.computed=(cell.dreamStats.computed??0)+1;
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

    const steps = kernelSteps(kernel, memory, stimulus, onStep, () => read(inlet), identity,frame);
    while (true) {
      if (cell.runtime.frozen) return SUPPRESS_OUTPUT;
      signal.throwIfAborted();
      if (slot?.suspended) {
        return emissions.length ? {branches:emissions} : SUPPRESS_OUTPUT;
      }
      const {done, value:step} = steps.next();
      if (done) break;
      cell.runtime.work = (cell.runtime.work ?? 0)+1;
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
        if (step.wait) {
          const pending = machine.wait(cell, step.guard, signal, read);
          if (!pending) continue;
          frame.wait = true;
          frame.registers = [...memory];
          frame.levels = book?.levels;
          if (cell.runtime.state === "BIRTH") machine.transition(cell, "RUNNING");
          machine.kernelState(cell, context.k, "WAITING");
          deviceDelivery.getStore()?.();
          remote?.waiting();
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
          delete frame.wait;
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
          const target = step.target ? machine.kernelIndex(cell,step.target,read) : context.k;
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
        else if (step.consume) {
          const value=read(step.operand);
          if (cell.device==="STORAGE_WRITE" && !isStream(value))
            throw new CellError("Storage richiede uno STREAM");
          if (cell.device && !INPUT_DEVICES.has(cell.device) && step.operand.startsWith("INPUT"))
            await output?.(cell,line,deviceText(value));
        }
        else if (step.install) {
          if (!context) throw new CellError("Innesto RNA fuori ciclo");
          context.install(step.target, read(step.operand), read);
          if (signal.aborted) return SUPPRESS_OUTPUT;
        }
        else if (step.transition) {
          // Capture the value at this instruction, before settling transitions.
          machine.request(cell,step.operand ? {...step,destination:read(step.operand)} : step);
        }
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
          await emit("OUTPUT",note);
        }
        continue;
      }
      if (step.function !== "SEND") {
        if (step.function === "DELAY") {
          const expired = frame.remaining === 0;
          const ms = frame.remaining ?? Number(step.time);
          delete frame.remaining;
          frame.deadline = machine.clock()+ms;
          frame.registers = [...memory];
          frame.levels = book?.levels;
          if (!expired) {
            if (instruction) {
              await instruction({...step,time:String(ms)}, line, stimulus, signal);
              // A virtual clock may complete synchronously. Feedback and
              // observers still need a turn before the next timed emission.
              if (subscriptions.size) await setImmediate();
            } else await sleep(ms,undefined,{signal});
          }
          delete frame.deadline;
        } else await instruction?.(step, line, stimulus, signal);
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

  function devicesFor(type) {
    const devices = [...new Set(machine.names.values())].filter(cell=>cell.device && cell.device===type && !OUTPUT_DEVICES.has(type));
    if (!devices.length) throw new CellError("dispositivo di ingresso sconosciuto: " + type);
    return devices;
  }

  if (Array.isArray(events)) {
    for (const { type } of events) devicesFor(type);
  }

  const edits=new WeakMap();
  let serial=0, anonymous=0;
  const reserved=new Set(loaded.cells.map(c=>c.tissueIndex));
  function fresh(tissue=false) {
    if (tissue) {
      do {anonymous++;} while (reserved.has(String(anonymous)) || byName.has(String(anonymous)));
      return String(anonymous);
    }
    let name;
    do {name="g"+(++serial);} while (byName.has(name));
    return name;
  }
  deliver.pack=async source=>{
    for (const {to,collective} of source.exports) {
      const channel=machine.port(source,"OUTPUT").channel;
      channel.last=codeValue(genomeOf(source,collective),machine.bindings);
      machine.enqueue(channel,channel.last,source,"OUTPUT[1]");
      const packet=machine.dequeue(channel);
      trace?.({kind:"fifo",cell:source,tissue:source.name,stimulus:packet});
      const receiver=byName.get(to);
      await runStimulatedCell(receiver,packet,deliver,traceBond);
    }
  };

  function registerBatch(batch) {
    for (const [i,cell] of batch.cells.entries()) {
      const original=batch.members?.[i];
      if (cell.ordinatore) cell.tissueIndex=cell.name;
      openThreads([cell]);
      const runtime=machine.open(cell,original?.origin);
      // A transported cell keeps its lineage but occupies a new logical slot.
      if (original) runtime.placement=runtime.address;
      byName.set(cell.name,cell);
      loaded.cells.push(cell);
    }
    for (const {id,key,target,peer} of batch.links ?? []) {
      const cell=batch.cells[id], destination=batch.cells[target];
      if (!cell || (target!=null && !destination)) throw new CellError("Legame del genoma non valido");
      machine.rewire(cell,"ADDRESS(OUTPUT["+key+"])",destination?.runtime.address??null,undefined,peer);
    }
  }

  async function mutateTissue(bond,stimulus) {
    const tissue=bond.to, conversion=bond.conversion;
    const front=conversion==="=->()" || conversion==="=+>()";
    const operation=conversion[front ? 1 : 2];
    let changes, symbolCreated, created=[];
    if (operation==="-") {
      changes=tissue.growth ? changeGrowth(tissue,null,bond.selected,machine,front) : detachMember(tissue);
      if (!changes) return;
    } else {
      const batch=materialize(stimulus,conversion,fresh,bond.symbolic,machine.bindingNames);
      if (!batch) return;
      if (batch.symbol!==undefined && byName.has(batch.root.name)) {
        batch.root=byName.get(batch.root.name);
        batch.cells=[];
      }
      registerBatch(batch);
      created=batch.cells;
      symbolCreated=batch.cells.length ? batch.root : undefined;
      if (batch.symbol!==undefined && !batch.root.areas.Dream.length)
        batch.root.areas.Dream.push({input:"0",output:stimulus,memoria:true});
      if (tissue.growth) changes=changeGrowth(tissue,batch.root,null,machine,front);
      else if (batch.symbol!==undefined && (tissue.places.length || tissue.emptyInputs) && !tissue.entanglements.edits)
        changes=appendSymbol(tissue,batch.root,stimulus);
      else changes=appendMember(tissue,batch.root,byName.get(bond.downstream));
    }
    trace?.({kind:"growth",operation,cell:tissue,symbol:symbolCreated,created,stimulus,...changes});
    if (autonomous) startKernels(created);
    if (tissue.growth && !tissue.places.length && !tissue.exports) return;
    if (bond.downstream || tissue.exports) await runStimulatedCell(tissue,null,deliver,traceBond);
  }

  let eventsProcessed=0;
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
        if (++eventsProcessed <= (loaded.restart?.eventsProcessed??0)) continue;
        live?.begin({type,value:stimulus});
        for (const cell of devices) {
          if (type === "KEYBOARD") cell.lastKey = stimulus;
          const outputPort = machine.port(cell, "OUTPUT").channel;
          if (!cell.areas.Kernel.length) {
            outputPort.last = stimulus;
            machine.notify(outputPort, "OUTPUT");
          }
          trace?.({ kind: "input", cell, stimulus });
          let suspend;
          const waiting = new Promise(resolve => { suspend = resolve; });
          const delivery = deviceDelivery.run(suspend, () => runInputDevice(cell, stimulus, deliver, traceBond));
          if (await Promise.race([delivery.then(() => false), waiting.then(() => true)])) {
            live?.invalidate();
            schedule(delivery);
          }
        }
        if (live) {
          if (background.size) await setImmediate();
          // A native replica may ACK its input before the final output poll.
          // Bound the observation so an unrelated WAIT cannot stop the stream.
          if (background.size && live && (activePeers.size || live.awaitingPeer() ||
              loaded.cells.some(c=>c.runtime.preparing && !c.runtime.retired))) {
            await new Promise(resolve=>{
              const done=()=>{
                idleObservers.delete(done);
                clearTimeout(timer);
                resolve();
              };
              const timer=setTimeout(done,250);
              idleObservers.add(done);
            });
          }
          await live?.finish(eventsProcessed);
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
    if (initial && slot.state !== "BIRTH") {
      if (!slot.scheduled) delete slot.repeat;
      return;
    }
    const runnable = () => !r.frozen && !r.retired && !["SLEEP","APOPTOSIS"].includes(r.state) &&
      r.kernels[k] === slot && !slot.suspended && !slot.queued && !r.cycles[k];
    // Capacity waits belong to the scheduler, not to the Kernel. A frozen
    // producer cannot depend on an external consumer to release it.
    const pause = slot.capacityWait = new AbortController();
    const available = AbortSignal.any([active,pause.signal]);
    try {
      if (!runnable()) return;
      if (!initial && slot.delay) await sleep(slot.delay,undefined,{signal:available});
      if (!runnable()) return;
      if (remote) await remote.capacity(machine.fifoLimitBytes,available);
      for (const port of r.output) if (port?.pressure) await machine.waitForDrain(port,available);
      for (const link of cell.entanglements.output) {
        for (const path of link?.passages ?? [link]) {
          const to=path?.to;
          if (!to?.runtime || !to.entanglements || path.cancelled) continue;
          const port=to.runtime.input[path.inlet ?? to.entanglements.input.indexOf(path)];
          if (port?.pressure) await machine.waitForDrain(port,available);
        }
      }
      active.throwIfAborted();
      if (!runnable()) return;
    } catch (error) {
      if (pause.signal.aborted && !active.aborted) return;
      throw error;
    } finally {
      delete slot.capacityWait;
      slot.scheduled = false;
      if (!r.frozen) delete slot.repeat;
    }
    if (r.state === "BIRTH") machine.transition(cell,"RUNNING");
    const results = await runCycles(cell,line,undefined,[],scope,incoming,[k]);
    propagateResults(results,incoming,line);
    await machine.settle(cell,clone,fitness,observe);
  }
  function propagateResults(results,incoming,line) {
    for (const result of results) {
      for (const part of result?.branches ?? [result]) {
        if (part === SUPPRESS_OUTPUT || part?.output === undefined) continue;
        if (remote) {
          remote.emit(0,part.output,incoming);
          continue;
        }
        for (const link of incoming?.branches ?? [incoming?.continues]) {
          if (link) schedule(releaseOutput(link,part.output,deliver,traceBond,line));
        }
      }
    }
  }
  function startKernels(cells) {
    for (const cell of cells) {
      for (const [k,kernel] of cell.kernels.entries()) {
        // A portable replica starts at BIRTH even with a final SLEEP.
        // Match the native deferred READ INPUT handler without enqueuing NULL.
        const initial=remote?.initialTurn && cell.cycleModes[k]==="reactive" &&
          !(cell.kernels.length===1 && cell.portKeys?.input?.length && /^READ INPUT /.test(cell.genotype[0]));
        if (!initial && !machine.cyclic(cell,k)) continue;
        const inlet = cell.entanglements.input[0];
        const scope = inlet?.tissue ?? cell.name;
        cell.runtime.kernels[k].repeat = {line:scope,scope,inlet:inlet ? 0 : -1};
        schedule(repeat(cell,k,cell.runtime.kernels[k],scope,scope,inlet,true));
      }
    }
  }
  if (autonomous && !loaded.checkpoint) startKernels(loaded.cells);
  async function freeze(selection,{detach=false}={}) {
    const cells = selectGroup(machine,selection);
    const now = machine.clock();
    for (const cell of cells) {
      const r = cell.runtime;
      if (r.frozen) continue;
      r.ageMs = machine.age(cell,now);
      r.frozen = true;
      for (const slot of r.kernels) {
        slot.capacityWait?.abort();
        const frame = slot.frame;
        if (!frame) continue;
        slot.saveLocals?.();
        if (frame.deadline !== undefined) {
          frame.remaining = Math.max(0,frame.deadline-now);
          delete frame.deadline;
          frame.pc--;
        } else if (frame.wait) {
          delete frame.wait;
          frame.pc--;
        }
        slot.cycle?.abort();
      }
    }
    // Let cancellation handlers unregister waits and publish final writes.
    await setImmediate();
    if (detach) detachGroup(machine,cells);
    return capture(machine,cells);
  }

  function thaw(selection,addresses) {
    const cells = selectGroup(machine,selection).filter(cell=>cell.runtime.frozen && !cell.runtime.standby);
    reconnectGroup(machine,cells,addresses);
    const now = machine.clock();
    for (const cell of cells) {
      cell.runtime.since = now;
      cell.runtime.frozen = false;
      machine.reviewIdle(cell);
    }
    for (const cell of cells) {
      const r = cell.runtime;
      if (r.retired || r.machine!==machine.id) continue;
      for (const [k,slot] of r.kernels.entries()) {
        const jobs = slot.jobs ?? [];
        slot.jobs = [];
        for (const job of jobs) {
          const inlet = cell.entanglements.input[job.inlet];
          schedule(runCycles(cell,job.line,job.value,job.senders,job.scope,inlet,[k],
            result=>propagateResults([result],inlet,job.line),r.input[job.inlet],job)
            .then(()=>machine.settle(cell,clone,fitness,observe)));
        }
        if (slot.repeat && !jobs.length) {
          const {line,scope,inlet} = slot.repeat;
          slot.scheduled = true;
          schedule(repeat(cell,k,slot,line,scope,cell.entanglements.input[inlet]));
        }
      }
      for (const event of r.arrivals.splice(0)) {
        const inlet = cell.entanglements.input[event.index];
        schedule(deliver(cell,event.line,event.stimulus,event.senders,event.scope,inlet,true,
          result=>propagateResults([result],inlet,event.line),true));
      }
    }
  }
  return {machine, replicaReceiver, deliver, receiveEvents, setNetworkFitness, replayOutput:(cell,event)=>replicaReceiver(cell)(event), active, reportFailure, drain, freeze, thaw,
    reconnect:(selection,addresses)=>reconnectGroup(machine,selectGroup(machine,selection),addresses),
    snapshot:selection=>capture(machine,selectGroup(machine,selection))};
}

export function restoreExecution(snapshot,options={}) {
  const loaded = unpackExecution(snapshot);
  return prepareExecution(loaded,undefined,{autonomous:true,...options,
    machine:{id:snapshot.machine,...options.machine}});
}

export async function runProgram(source, dir, execute, options = {}) {
  let loaded = loadProgram(source, dir, options.sourcePath, options.localFiles);
  const network=options.networkFitness ?? options.machine?.networkFitness ?? (process.env.CELL_NETWORK_FITNESS==="1");
  if (network && (!options.events || (Array.isArray(options.events) && !options.events.length)) &&
      !options.remote && !options.machine?.policy && !options.machine?.mutateKernel) {
    const {winner,report}=await selectNetwork(loaded,prepareExecution,options.networkBudget);
    loaded=winner;
    loaded.networkFitness=report;
  }
  const file=options.fitnessJournal??process.env.CELL_FITNESS_JOURNAL;
  if (file && ((network && options.events) || fs.existsSync(file))) {
    if (!Array.isArray(options.events)) throw Error("Registro Fitness richiesto senza sequenza di eventi riproducibile");
    const identity=createHash("sha256").update(JSON.stringify([source,options.machine?.id,options.events,
      loaded.cells.map(c=>[c.name,c.genotype])])).digest("hex");
    const restart=readRecord(file);
    if (restart) {
      if (!network || restart.identity!==identity) throw Error("Registro Fitness incompatibile con questa esecuzione");
      loaded={...unpackExecution(restart.snapshot),restart};
    }
    loaded.journal={file,identity};
  }
  const execution = prepareExecution(loaded, execute, {...options,autonomous:true});
  if (loaded.restart) await recoverFitness(loaded.restart,loaded,execution,file);
  const {deliver, receiveEvents, active, reportFailure, drain} = execution;
  options.onExecution?.(execution);
  const traceBond = options.trace && ((bond, stimulus) => options.trace({kind:"bond", bond, stimulus}));
  const [startup, input] = await Promise.allSettled([
    loaded.restart ? Promise.resolve([]) : runLiving(loaded.cells, null, deliver, loaded.entry, traceBond).catch(reportFailure),
    receiveEvents().catch(reportFailure),
  ]);
  if (active.aborted) throw active.reason;
  if (startup.status === "rejected") throw startup.reason;
  if (input.status === "rejected") throw input.reason;
  await drain();
  const chain = startup.value;
  delete loaded.fitnessEpoch;
  delete loaded.restart;
  delete loaded.journal;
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
