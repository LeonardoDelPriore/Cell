import {anomalous} from "./numbers.mjs";
import { growthLayout, insertPlace, removePlace, planGrowth } from "./growth.mjs";
import { spelling, typed } from "./numbers.mjs";
import { setImmediate } from "node:timers/promises";
import { CellError, holderName } from "./compile.mjs";
import { INPUT_DEVICES, ORDINATORE, parseOrder, parseOpcode, compileCycle } from "./opcode.mjs";

function channels(meta, direction) {
  const names = [];
  for (const line of meta ?? []) {
    const match = new RegExp(`^${direction} (\\S+)$`).exec(line.trim());
    if (match) names.push(match[1]);
  }
  return names;
}

export const SUPPRESS_OUTPUT = Symbol("no output");

export function createCell(record) {
  const kernel = record.symbol === undefined ? [] : [{ function: "CARATTERE", value: record.symbol }];
  const kernels = [kernel];
  const places = [];
  let ordinatore = null;
  let device = channels(record.meta, "device")[0] ?? null;
  for (const line of record.opcode ?? []) {
    if (line === "BEGIN KERNEL") {
      kernels.push([]);
      continue;
    }
    const op = parseOpcode(line);
    if (op?.op === "device") {
      device ??= op.type;
      continue;
    }
    if (op && ["add-dream", "add-stream", "assign", "mul", "for", "next"].includes(op.op)) {
      kernels.at(-1).push({ function: op.op.toUpperCase().replace("-", " "), text: line, ...op });
      continue;
    }
    if (op?.op === "kernel-step") {
      const { op: _kind, ...step } = op;
      kernels.at(-1).push(step);
      continue;
    }
    if (op?.op === "send-device") {
      kernels.at(-1).push({ function: "SEND", target: op.name, value: op.value });
      continue;
    }
    if (op?.op === "sound-input") {
      kernels.at(-1).push({ function: "SOUND", ...(op.emit ? { emit: true } : {}) });
      continue;
    }
    const sound = /^SOUND\s+(\d+(?:\.\d+)?)$/.exec(line);
    if (sound) {
      kernels.at(-1).push({ function: "SOUND", hz: sound[1] });
      continue;
    }
    if (line === "CLOSE") {
      kernels.at(-1).push({ function: "CLOSE" });
      continue;
    }
    if (line === "WRITE") {
      kernels.at(-1).push({ function: "WRITE" });
      continue;
    }
    const dreamWrite = /^SCRIVI DREAM(?:\s+(-?\d+))?$/.exec(line);
    if (dreamWrite) {
      kernels.at(-1).push(dreamWrite[1] === undefined ? { function: "SCRIVI DREAM" } : { function: "SCRIVI DREAM", value: dreamWrite[1] });
      continue;
    }
    const character = /^\('([^']*)'\)$/.exec(line);
    if (record.symbol === undefined && character && [...character[1]].length === 1) {
      kernels.at(-1).push({ function: "CARATTERE", value: character[1] });
      continue;
    }
    const delay = /^DELAY\s+(\d+(?:\.\d+)?)$/.exec(line);
    if (delay) {
      kernels.at(-1).push({ function: "DELAY", time: delay[1] });
      continue;
    }
    if (line.startsWith("(") && line.endsWith(")") && ORDINATORE.test(line.slice(1, -1))) {
      ordinatore = line.slice(1, -1);
      continue;
    }
    if (op?.op === "send") places.push(op.name);
    const quoted = /^=\('([^']*)'\)$/.exec(line);
    if (quoted && [...quoted[1]].length === 1) places.push(holderName("char", quoted[1]));
  }
  return {
    name: record.name,
    implicit: record.meta?.includes("implicit") ?? false,
    growth:record.growth ? structuredClone(record.growth) : JSON.parse(channels(record.meta,"growth")[0] ?? "null"),
    buildName: record.buildName,
    tissueIndex: record.tissueIndex ?? channels(record.meta, "index")[0],
    cellIndex: record.cellIndex ?? channels(record.meta, "cell-index")[0],
    originCell: channels(record.meta, "origin-cell")[0],
    parentId: record.parentId,
    cycleModes:kernels.map(compileCycle),
    kernelKeys: record.kernelKeys ?? kernels.map((_,i) => String(i+1)),
    device,
    // Only skip a pure calculation. Guards, other consumers and side effects must run.
    memoizable: kernels.length === 1 && kernels[0][0]?.op === "add-dream" &&
      kernels[0][1]?.function === "READ INPUT" && kernels[0].at(-1)?.function === "OUTPUT" &&
      kernels[0].at(-1).output.startsWith("@") &&
      kernels[0].slice(2, -1).every(step => ["add-stream", "assign", "mul", "for", "next"].includes(step.op) ||
        (step.arithmetic && step.target.startsWith("@") && !step.guard &&
          !/\b(?:INPUT|OUTPUT|DREAM|SIGNAL|CELLID|PARENTID|KERNELID)\b/.test(step.text))),
    areas: {
      Dream: openDream(record.dream ?? [], (record.opcode ?? []).some((line) => line === "SCRIVI DREAM")),
      Fitness: record.fitness,
      Kernel: kernels.flat(),
    },
    entanglements: { input: [], output: [], defined: false },
    stream: {},
    input: channels(record.meta, "input"),
    output: channels(record.meta, "output"),
    kernels,
    genotype: (record.opcode ?? []).slice(),
    ordinatore,
    places,
    released: [],
  };
}

const PLACE = /^(?:n-(\d+)|n|(\d+)|\.)$/;

function resolvePlace(token, length) {
  const match = PLACE.exec(token);
  if (!match) throw new CellError(`posto non ammesso: ${token}`);
  let index;
  if (match[1] !== undefined) index = length - Number(match[1]);
  else if (token === "n") index = length;
  else if (token === ".") index = 1;
  else index = Number(match[2]);
  if (!Number.isInteger(index) || index < 1 || index > length) throw new CellError(`posto fuori catena: ${token}`);
  return index;
}

function spanOf(ordinatore, length) {
  if (ordinatore === "n") return null;
  const parts = ordinatore.split("..");
  if (parts.length > 2) throw new CellError(`ordinatore non ammesso: ${ordinatore}`);
  const from = resolvePlace(parts[0], length);
  const to = parts.length === 2 ? resolvePlace(parts[1], length) : from;
  return { from, to };
}

function wireSpan(tissue, fromIndex, toIndex) {
  const slice = tissue.placeCells.slice(Math.min(fromIndex, toIndex) - 1, Math.max(fromIndex, toIndex));
  if (fromIndex > toIndex) slice.reverse();
  if (slice.some((place) => place.placeCells?.length) ||
      (tissue.ordinatore === "1..n" && slice.length && slice.every(place => place.memoizable))) {
    wireNestedSpan(tissue, slice);
    return;
  }
  const first = slice[0];
  const last = slice[slice.length - 1];
  let previous = null;
  if (!first.entanglements.defined) {
    previous = looseBond(tissue, first, "input", { order: 0 });
    first.entanglements.input.push(previous);
  }
  for (let index = 0; index < slice.length - 1; index += 1) {
    const from = slice[index];
    const to = slice[index + 1];
    const bond = {
      synapse: tissue.ordinatore,
      order: index + 1,
      from,
      to,
      tissue: tissue.name,
      waiting: true,
      continues: null,
    };
    if (!from.entanglements.defined) from.entanglements.output.push(bond);
    if (!to.entanglements.defined) to.entanglements.input.push(bond);
    if (previous) previous.continues = bond;
    previous = bond;
  }
  if (!last.entanglements.defined) {
    const outward = looseBond(tissue, last, "output", { order: slice.length });
    last.entanglements.output.push(outward);
    if (previous) previous.continues = outward;
  }
}

function looseBond(tissue, cell, side, extra = {}) {
  return {
    synapse: tissue.ordinatore,
    order: null,
    from: side === "input" ? null : cell,
    to: side === "output" ? null : cell,
    tissue: tissue.name,
    open: side,
    waiting: true,
    continues: null,
    ...extra,
  };
}

export function connect(cells, entry = null, routes = []) {
  const byName = new Map(cells.map((cell) => [cell.name, cell]));
  const ordered=[], done=new Set(), active=new Set();
  function visit(cell) {
    if (!cell?.ordinatore || done.has(cell)) return;
    if (active.has(cell)) throw new CellError("Appartenenza circolare: "+cell.name);
    active.add(cell);
    for (const name of cell.places) visit(byName.get(name));
    active.delete(cell);
    done.add(cell);
    ordered.push(cell);
  }
  cells.forEach(visit);
  for (const cell of ordered) {
    if (!cell.places.length) {cell.placeCells=[];continue;}
    cell.placeCells = cell.places.map((name) => {
      const other = byName.get(name);
      if (!other) throw new CellError(`cellula non trovata: ${name}`);
      return other;
    });
    if (cell.growth || cell.ordinatore.includes("+")) {
      cell.growth ??= growthLayout(cell.ordinatore,cell.places.length);
      wireGrowth(cell);
      continue;
    }
    if (cell.ordinatore.includes("=n")) {
      const [left, , right] = cell.ordinatore.split("=");
      const target = cell.placeCells.at(-1);
      const sources = right === undefined ? cell.placeCells.slice(0, -1)
        : left.split(",").map((place) => cell.placeCells[resolvePlace(place, cell.placeCells.length) - 1]);
      if (!sources.length) throw new CellError("(n-1=n) richiede almeno due posti: " + cell.name);
      const tail = looseBond(cell, target, "output", { order: cell.placeCells.length });
      const branches = right?.split(",").map((place) => {
        const order = resolvePlace(place, cell.placeCells.length);
        const destination = cell.placeCells[order - 1];
        const link = looseBond(cell, target, "output", { order });
        attachOutput(link, destination);
        const onward = looseBond(cell, destination, "output", { order });
        destination.entanglements.output.push(onward);
        link.continues = onward;
        target.entanglements.output.push(link);
        return link;
      });
      if (!branches) target.entanglements.output.push(tail);
      for (const [index, source] of sources.entries()) {
        const input = looseBond(cell, source, "input", { order: index, together: left !== "1..n-1" });
        const link = looseBond(cell, source, "output", { order: index + 1 });
        attachOutput(link, target);
        if (branches) link.branches = branches;
        else link.continues = tail;
        input.continues = link;
        source.entanglements.input.push(input);
        source.entanglements.output.push(link);
      }
      continue;
    }
    if (cell.ordinatore.includes("(") || cell.ordinatore.split("..").length > 2 ||
        (cell.ordinatore.endsWith(".") && cell.ordinatore !== ".")) {
      wireStages(cell);
      continue;
    }
    const span = spanOf(cell.ordinatore, cell.placeCells.length);
    if (!span) {
      for (const to of cell.placeCells) {
        if (to.entanglements.defined) continue;
        const input = looseBond(cell, to, "input", { together: true });
        input.continues = looseBond(cell, to, "output");
        to.entanglements.input.push(input);
        to.entanglements.output.push(input.continues);
      }
      for (const from of cell.placeCells) {
        for (const to of cell.placeCells) {
          if (from === to) continue;
          const bond = { synapse: "n", order: null, from, to, tissue: cell.name, together: true, waiting: true, continues: null };
          if (!from.entanglements.defined) from.entanglements.output.push(bond);
          if (!to.entanglements.defined) to.entanglements.input.push(bond);
        }
      }
      continue;
    }
    wireSpan(cell, span.from, span.to);
  }
  // The ordering has already allocated the ports. Remember the entry slots
  // before the upstream passage takes over the open end of each inlet.
  const returns = new Map();
  for (const route of routes) {
    if (!route.feedback && !route.repeat) continue;
    const target = byName.get(route.repeat ? route.from : route.to);
    const inlets = openSide(target, "input");
    if (!inlets.length) throw new CellError("ingresso di ritorno assente: " + target.name);
    const destinations = returns.get(route.from) ?? new Map();
    for (const input of inlets) destinations.set(input, input.to.entanglements.input.indexOf(input));
    returns.set(route.from, destinations);
  }
  const transfers = routes.filter(route => !route.feedback && !route.sequence && !route.conversion);
  for (const route of routes.filter(r=>r.conversion)) {
    const source=byName.get(route.from), tissue=byName.get(route.to);
    if (route.conversion.endsWith("=>")) {
      (source.exports ??= []).push({to:route.to,collective:route.conversion==="[]=>"});
      tissue.transferInput=true;
      continue;
    }
    tissue.transferInput=true;
    if (route.target) byName.get(route.target).transferInput=true;
    tissue.placeCells ??= [];
    const filter=byName.get(route.filter);
    const symbolic=INPUT_DEVICES.has(source.device) || tissue.placeCells.some(c=>c.kernels[0]?.[0]?.function==="CARATTERE");
    if (tissue.growth && !tissue.growth.base && route.target) {
      // The end of a fully dynamic sequence can move or disappear.
      const links=tissue.entanglements;
      if (!links.destination) {
        const receiver=byName.get(route.target);
        links.destination=openSide(receiver,"input");
        if (!links.destination.length && !receiver.ordinatore) {
          const input=looseBond(receiver,receiver,"input");
          receiver.entanglements.input.push(input);
          links.destination.push(input);
        }
        passThrough(openSide(tissue,"output"),links.destination);
      }
    } else if ((symbolic || tissue.growth) && tissue.placeCells.length && route.target && !entry?.some((group,i)=>group.includes(route.to) && entry[i+1]?.includes(route.target)))
      settleEntry(cells,[[route.to],[route.target]]);
    const sources=source.placeCells?.length ? openSide(source,"output").map(p=>p.from) : [source];
    function link(sender,target,building) {
      const deviceRoute=INPUT_DEVICES.has(sender.device);
      const bond=looseBond(tissue,sender,"output",{synapse:building?route.conversion:"=",
        deviceRoute,outputRoute:!deviceRoute,conversion:building?route.conversion:undefined,
        downstream:route.target,selected:route.selected,symbolic});
      sender.entanglements.output.push(bond);
      attachOutput(bond,target);
    }
    for (const sender of new Set(sources)) link(sender,filter??tissue,!filter);
    if (filter) link(filter,tissue,true);
  }
  const routeInputs = new Map(transfers.filter(route => !route.target).map(({to}) => [to, openSide(byName.get(to), "input")]));
  settleEntry(cells, entry);
  for (const route of routes) {
    if (route.sequence) settleEntry(cells, route.groups ?? [[route.from], [route.to]]);
  }
  for (const [source, destinations] of returns) {
    const outputs = openSide(byName.get(source), "output");
    if (!outputs.length) throw new CellError("uscita di ritorno assente: " + source);
    wireFeedback(source, outputs, destinations);
  }
  for (const route of transfers) {
    const device = byName.get(route.from);
    const target = byName.get(route.to);
    const inputs = routeInputs.get(route.to);
    if (target.ordinatore && !inputs.length) throw new CellError("legame di ingresso assente: " + target.name);
    const isInput = INPUT_DEVICES.has(device.device);
    const members = !isInput && device.placeCells ? [...new Set(device.placeCells)] : [device];
    for (const sender of members) {
      for (const input of inputs.length ? inputs : [null]) {
        const channel = isInput ? { deviceRoute: true } : { outputRoute: true, scope: device.ordinatore ? device.name : null };
        const bond = looseBond(target, sender, "output", { synapse: "=", ...channel });
        const outputs = sender.entanglements.output;
        if (bond.outputRoute && !bond.scope) {
          const index = outputs.findIndex(link => !link.outputRoute);
          outputs.splice(index < 0 ? outputs.length : index, 0, bond);
        } else outputs.push(bond);
        if (input) joinOpen(bond, input);
        else attachOutput(bond, target);
      }
    }
  }
  const placed=new Set(cells.flatMap(t=>t.placeCells??[]));
  for (const tissue of cells) {
    const listeners=tissue.ordinatore ? tissue.placeCells : placed.has(tissue) ? [] : [tissue];
    for (const listener of new Set(listeners)) {
      for (const name of new Set(listener.areas.Kernel.filter((step) => step.function === "WAIT OUTPUT").map((step) => step.source))) {
        const endpoint = byName.get(name);
        const sender = endpoint?.placeCells?.length === 1 ? endpoint.placeCells[0] : endpoint;
        if (!sender || sender.ordinatore || !sender.areas.Kernel.length) throw new CellError("uscita osservabile assente: " + name);
        const bond = looseBond(tissue, sender, "output", { synapse: "OUTPUT", observed: name });
        sender.entanglements.output.push(bond);
        attachOutput(bond, listener);
      }
    }
  }
  return cells;
}

function placePorts(tissue, place, index) {
  if (place.placeCells?.length) {
    return { inputs: openSide(place, "input"), outputs: openSide(place, "output") };
  }
  const input = looseBond(tissue, place, "input", { order: index });
  const output = looseBond(tissue, place, "output", { order: index + 1 });
  input.continues = output;
  place.entanglements.input.push(input);
  place.entanglements.output.push(output);
  return { inputs: [input], outputs: [output] };
}

function wireIndependent(outputs, inputs) {
  for (const [i, output] of outputs.entries()) {
    // Each additional producer needs its own FIFO, with the same continuation.
    const slots = i === 0 ? inputs : inputs.map(input => ({...input}));
    joinAll(output, slots);
  }
}

function wireFeedback(source, outputs, destinations, local = false) {
  for (const output of outputs) {
    const paths = [...destinations].map(([input, inlet]) => ({
      from:output.from, to:input.to, tissue:source, synapse:".", feedback:true, inlet, waiting:true,
    }));
    // Schedule local cycles independently so each iteration can release its path.
    if (!local && paths.length === 1) Object.assign(output, paths[0]);
    else output.passages = paths;
    delete output.open;
  }
}

function wireSequence(tissue, {stages, feedback}) {
  let inputs, outputs, last;
  function append(ports, independent = false) {
    if (!inputs) inputs = ports.inputs;
    else if (independent) wireIndependent(outputs, ports.inputs);
    else passThrough(outputs, ports.inputs, true);
    outputs = ports.outputs;
  }
  for (const stage of stages) {
    if (stage.branches) {
      const paths = stage.branches.map(branch => wireSequence(tissue, branch));
      append({
        inputs: paths.flatMap(path => path.inputs),
        outputs: paths.flatMap(path => path.outputs),
      }, stage.independent);
      last = undefined;
      continue;
    }
    const index = resolvePlace(stage.token, tissue.placeCells.length) - 1;
    if (last !== undefined && last !== index) {
      const step = Math.sign(index - last);
      for (let i = last + step; i !== index; i += step) {
        append(placePorts(tissue, tissue.placeCells[i], i));
      }
    }
    append(placePorts(tissue, tissue.placeCells[index], index), stage.independent);
    last = index;
  }
  if (feedback) {
    if (!inputs.length || !outputs.length) throw new CellError("ritorno locale senza connettori: " + tissue.name);
    const targets = inputs.map(input => [input, input.to.entanglements.input.indexOf(input)]);
    wireFeedback(tissue.name, outputs, targets, true);
    return {inputs, outputs:[]};
  }
  return {inputs, outputs};
}

// Each occurrence owns a pair of boundary ports. Reuse those ports and
// unchanged passages so in-flight work on the other paths survives edits.
function wireGrowth(tissue,machine) {
  const order={"1..n":"+..k","n":"+"}[tissue.ordinatore] ?? tissue.ordinatore;
  const graph=planGrowth(order,tissue.growth,tissue.placeCells.length,resolvePlace);
  const ports=tissue.entanglements.visits ??= {};
  const added=[],removed=[];
  const connected=new Set();
  function drop(p,side) {
    const owner=side==="input"?p.to:p.from;
    const list=owner.entanglements[side], index=list.indexOf(p);
    if (index<0 || p.dynamic) return;
    // Never renumber another active channel.
    if (index===list.length-1) {
      list.pop();
      while (list.at(-1)?.unused) list.pop();
    }
    else list[index]=looseBond(tissue,owner,side,{passed:true,unused:true});
  }
  function retire(path) {
    path.cancelled=true;
    removed.push(path);
  }
  for (const [key,old] of Object.entries(ports)) {
    if (graph.places.has(key) && old.member===tissue.placeCells[graph.places.get(key)]) continue;
    for (const p of old.outputs) {
      for (const path of p.passages ?? []) retire(path);
      if (!old.member.ordinatore) drop(p,"output");
      else {p.tissue=old.member.name;p.open="output";p.to=null;delete p.passages;}
    }
    for (const p of [...old.inputs,...old.extra]) {
      if (!old.member.ordinatore || old.extra.includes(p)) drop(p,"input");
      else {p.tissue=old.member.name;p.from=null;p.open="input";delete p.passed;}
    }
    machine?.reviewIdle?.(old.member);
    delete ports[key];
  }
  for (const [key,index] of graph.places) {
    if (ports[key]) continue;
    const member=tissue.placeCells[index];
    const pair=placePorts(tissue,member,index);
    for (const p of [...pair.inputs,...pair.outputs]) p.tissue=tissue.name;
    ports[key]={...pair,member,extra:[]};
  }
  const sources=new Map(),destinations=new Map();
  for (const [key,v] of Object.entries(ports)) {
    for (const input of v.inputs) sources.set(input,[]);
    for (const output of v.outputs) destinations.set(output,[]);
  }
  const entries=new Set(graph.inputs.flatMap(key=>ports[key].inputs));
  const used=new Set();
  for (const edge of graph.edges) {
    const receiver=ports[edge.to];
    for (const output of ports[edge.from].outputs) for (const base of receiver.inputs) {
      let input=base;
      if (edge.independent && sources.get(base).length) {
        input=receiver.extra.find(p=>p.producer===output && p.base===base);
        if (!input) {
          input=looseBond(tissue,base.to,"input",{continues:base.continues,producer:output,base});
          receiver.extra.push(input);
          base.to.entanglements.input.push(input);
        }
        used.add(input);
        sources.set(input,[]);
      }
      sources.get(input).push(output);
      destinations.get(output).push({input,feedback:!!edge.feedback,independent:!!edge.independent});
    }
  }
  for (const v of Object.values(ports)) {
    v.extra=v.extra.filter(input=>{
      if (used.has(input)) return true;
      drop(input,"input");
      return false;
    });
  }
  for (const [input,senders] of sources) {
    const prior=input.producers ?? [];
    if (!prior.length && !senders.length) {
      if (!entries.has(input)) input.passed=true;
      else if (graph.inputs.length>1) input.together=true;
      continue;
    }
    if (input.dynamic || (prior.length===senders.length && prior.every((v,i)=>v===senders[i]))) continue;
    input.producers=senders;
    input.serial=senders.length>1;
    input.passed=senders.length>0 || !entries.has(input);
    input.from=senders.length===1 ? senders[0].from : null;
    input.open=senders.length ? undefined : "input";
  }
  for (const [output,targets] of destinations) {
    if (output.dynamic) continue;
    const prior=output.passages ?? [];
    if (!targets.length && !output.wired) continue;
    const paths=targets.map(({input,feedback,independent})=>{
      const inlet=input.to.entanglements.input.indexOf(input);
      if (inlet<0) return null;
      const previous=prior.find(p=>p.to===input.to && p.inlet===inlet && !!p.feedback===feedback);
      if (previous) return previous;
      const path={from:output.from,to:input.to,inlet,feedback,waiting:true,
        tissue:tissue.name,synapse:feedback ? "." : independent ? "," : ".."};
      added.push(path);
      return path;
    }).filter(Boolean);
    for (const p of prior) if (!paths.includes(p)) retire(p);
    if (paths.some(p=>!prior.includes(p))) connected.add(output);
    output.wired=paths.length>0;
    output.to=paths.length===1 ? paths[0].to : null;
    if (paths.length) {output.passages=paths;delete output.open;}
    else {delete output.passages;output.open="output";}
  }
  if (machine) for (const v of Object.values(ports)) {
    for (const p of [...v.inputs,...v.extra]) machine.portAt(p.to,"input",p.to.entanglements.input.indexOf(p));
    for (const p of v.outputs) machine.portAt(p.from,"output",p.from.entanglements.output.indexOf(p));
  }
  if (tissue.entanglements.destination) {
    const ends=graph.outputs.flatMap(key=>ports[key].outputs).filter(p=>p.open==="output");
    passThrough(ends,tissue.entanglements.destination);
    for (const output of ends) connected.add(output);
  }
  for (const output of connected) machine?.onConnected?.(output);
  return {added,removed};
}

export function changeGrowth(tissue,member,selected,machine,front=false) {
  if (member) {
    const index=insertPlace(tissue.growth,front);
    tissue.places.splice(index,0,member.name);
    tissue.placeCells.splice(index,0,member);
    tissue.genotype.splice(index+1,0,"=("+member.name+")");
  } else {
    const position=selected ? tissue.places.lastIndexOf(selected) : undefined;
    const index=removePlace(tissue.growth,position,front);
    if (index<0) return;
    tissue.places.splice(index,1);
    tissue.placeCells.splice(index,1);
    tissue.genotype.splice(index+1,1);
  }
  return wireGrowth(tissue,machine);
}

function wireStages(tissue) {
  const {inputs, outputs} = wireSequence(tissue, parseOrder(tissue.ordinatore));
  for (const input of inputs) {
    input.tissue = tissue.name;
    if (inputs.length > 1) input.together = true;
  }
  for (const output of outputs) output.tissue = tissue.name;
}

function wireNestedSpan(tissue, places) {
  const ports = places.map((place, index) => placePorts(tissue, place, index));
  // Keep nested boundaries when the outer tissue takes ownership of a port.
  tissue.numericSequence = tissue.ordinatore === "1..n" && places.every(p => p.memoizable || p.numericSequence);
  for (const input of ports[0].inputs) {
    input.tissue = tissue.name;
    if (tissue.numericSequence) (input.enterDream ??= []).push(tissue.name);
  }
  for (const output of ports.at(-1).outputs) {
    output.tissue = tissue.name;
    if (tissue.numericSequence) (output.exitDream ??= []).push(tissue.name);
  }
  for (let index = 1; index < ports.length; index++) {
    for (const output of ports[index - 1].outputs) {
      joinAll(output, ports[index].inputs);
    }
  }
}

function joinAll(output, inputs) {
  if (!inputs.length) return;
  const links = inputs.map((input, i) => {
    const link = i ? { ...output } : output;
    if (i) output.from.entanglements.output.push(link);
    joinOpen(link, input);
    return link;
  });
  if (links.length > 1) {
    for (const start of output.from.entanglements.input) {
      if (start.continues === output) start.branches = links;
    }
  }
}

function* boundaryCells(tissue) {
  for (const place of tissue.placeCells ?? []) {
    if (place.placeCells?.length) yield* boundaryCells(place);
    else yield place;
  }
}

function openSide(tissue, side) {
  const found = [];
  const seen = new Set();
  for (const place of boundaryCells(tissue ?? {})) {
    for (const bond of place.entanglements[side]) {
      if (bond.passed || bond.open !== side || bond.tissue !== tissue.name || seen.has(bond)) continue;
      if (side === "input" && bond.from != null) continue;
      if (side === "output" && bond.to != null) continue;
      seen.add(bond);
      found.push(bond);
    }
  }
  return found;
}

function joinOpen(output, input) {
  const target = input.to;
  output.to = target;
  output.continues = input.continues;
  if (input.branches) output.branches = input.branches;
  if (input.enterDream) output.enterDream = input.enterDream;
  delete output.open;
  const inputs = target.entanglements.input;
  const index = inputs.indexOf(input);
  if (index >= 0) inputs.splice(index, 1, output);
  else inputs.push(output);
}

function attachOutput(output, cell) {
  output.to = cell;
  output.continues = null;
  delete output.open;
  cell.entanglements.input.push(output);
}

function settleEntry(cells, entry) {
  if (!entry || entry.length < 2) return;
  const byName = new Map(cells.map((cell) => [cell.name, cell]));
  for (let index = 0; index < entry.length - 1; index += 1) {
    const outputs = entry[index].flatMap(name => {
      const sender=byName.get(name);
      const ports=openSide(sender,"output");
      // A standalone Kernel has no ordering to allocate its boundary port.
      // Route its emissions before the next group can be seeded with NULL.
      if (ports.length || !sender || sender.ordinatore || !sender.areas.Kernel.length ||
          sender.entanglements.output.length) return ports;
      const bond=looseBond(sender,sender,"output",{synapse:"=",outputRoute:true});
      sender.entanglements.output.push(bond);
      return [bond];
    });
    const targets = entry[index + 1].map(name => byName.get(name));
    const inputs = targets.flatMap(right => openSide(right, "input"));
    if (!inputs.length) {
      for (const right of targets) {
        if (right && !right.ordinatore) for (const output of outputs) attachOutput(output, right);
      }
    } else if (outputs.length === 1 && inputs.length === 1) {
      joinOpen(outputs[0], inputs[0]);
    } else if (outputs.length) {
      passThrough(outputs, inputs);
    }
  }
}

function passThrough(outputs, inputs, sequential = false) {
  if (!outputs.length || !inputs.length) return;
  // All producers share the same destination slot and its local delivery order.
  for (const input of inputs) {
    input.passed = true;
    if (sequential && outputs.length > 1) input.serial = true;
  }
  for (const output of outputs) {
    output.passages = inputs.map(input => ({
      from:output.from, to:input.to, tissue:input.tissue, synapse:sequential ? ".." : "=",
      inlet:input.to.entanglements.input.indexOf(input), waiting:true,
    }));
    delete output.open;
  }
}

function detachBond(bond) {
  const output = bond.from?.entanglements.output;
  const input = bond.to?.entanglements.input;
  if (output?.includes(bond)) output.splice(output.indexOf(bond), 1);
  if (input?.includes(bond)) input.splice(input.indexOf(bond), 1);
}

function attachBond(bond) {
  bond.from?.entanglements.output.push(bond);
  bond.to?.entanglements.input.push(bond);
}

function moveTail(outgoing, from, order) {
  return outgoing.map((bond) => ({ ...bond, from, order, stimulus: undefined, waiting: true }));
}

export function removeLastSymbol(tissue) {
  const position = tissue.placeCells.length;
  if (!position) return null;
  const last = tissue.placeCells[position - 1];
  const previous = tissue.placeCells[position - 2];
  const heads = last.entanglements.input.filter((bond) => bond.tissue === tissue.name && bond.order === position - 1);
  const tails = last.entanglements.output.filter((bond) => bond.tissue === tissue.name && bond.order === position);
  const added = moveTail(tails, previous ?? tissue, position - 1);
  if (previous) {
    for (const bond of previous.entanglements.input) {
      if (heads.includes(bond.continues)) bond.continues = added[0] ?? null;
    }
  } else {
    tissue.emptyInputs = heads;
  }
  const removed = [...heads, ...tails];
  for (const bond of removed) detachBond(bond);
  for (const bond of added) attachBond(bond);
  tissue.placeCells.pop();
  tissue.places.pop();
  tissue.genotype.pop();
  return { added, removed };
}

export function appendSymbol(tissue, symbol, value) {
  const last = tissue.placeCells.at(-1);
  if (!last) {
    const removed = tissue.entanglements.output.filter((bond) => bond.tissue === tissue.name && bond.order === 0);
    const outputs = moveTail(removed, symbol, 1);
    const inputs = tissue.emptyInputs.map((bond) => ({ ...bond, to: symbol, continues: outputs[0] ?? null, stimulus: undefined, waiting: true }));
    const added = [...inputs, ...outputs];
    for (const bond of removed) detachBond(bond);
    for (const bond of added) attachBond(bond);
    tissue.placeCells.push(symbol);
    tissue.places.push(symbol.name);
    tissue.genotype.push("=('" + value + "')");
    return { added, removed };
  }
  const position = tissue.placeCells.length;
  const removed = last.entanglements.output.filter((bond) => bond.tissue === tissue.name && bond.order === position);
  const outgoing = removed.map((bond) => ({ ...bond, from: symbol, order: position + 1, stimulus: undefined, waiting: true }));
  const hop = {
    synapse: tissue.ordinatore, order: position, from: last, to: symbol,
    tissue: tissue.name, waiting: true, continues: outgoing[0] ?? null,
  };

  for (const bond of last.entanglements.input) {
    if (removed.includes(bond.continues)) bond.continues = hop;
  }
  for (const [index, bond] of removed.entries()) {
    last.entanglements.output.splice(last.entanglements.output.indexOf(bond), 1);
    if (bond.to) {
      const inputs = bond.to.entanglements.input;
      inputs[inputs.indexOf(bond)] = outgoing[index];
    }
  }
  last.entanglements.output.push(hop);
  symbol.entanglements.input.push(hop);
  symbol.entanglements.output.push(...outgoing);
  tissue.placeCells.push(symbol);
  tissue.places.push(symbol.name);
  tissue.genotype.push("=('" + value + "')");
  return { added: [hop, ...outgoing], removed };
}

// A passage reuses the destination FIFO. Keep the old open ends for
// removal instead of regenerating the network (which would lose rewiring).
export function appendMember(tissue, member, receiver) {
  const links=tissue.entanglements;
  const previous=links.ends ?? openSide(tissue,"output");
  const ports=placePorts(tissue,member,tissue.places.length);
  const sequential=tissue.ordinatore!=="n";
  const history={previous,ports,original:previous.map(p=>({open:p.open,passages:p.passages})),
    names:[...ports.inputs,...ports.outputs].map(p=>p.tissue)};
  (links.edits ??= []).push(history);
  if (previous.length && sequential) passThrough(previous,ports.inputs,true);
  for (const p of [...ports.inputs,...ports.outputs]) p.tissue=tissue.name;
  if (!sequential) for (const p of ports.inputs) p.together=true;
  tissue.placeCells.push(member);
  tissue.places.push(member.name);
  tissue.genotype.push("=("+member.name+")");
  links.ends=sequential ? ports.outputs : [...previous,...ports.outputs];
  if (receiver) {
    if (!links.destination) {
      let inputs=openSide(receiver,"input");
      if (!inputs.length && !receiver.ordinatore) {
        const input=looseBond(receiver,receiver,"input");
        receiver.entanglements.input.push(input);
        inputs=[input];
      }
      links.destination=inputs;
    }
    passThrough(ports.outputs,links.destination);
  }
  return {added:[...ports.inputs,...ports.outputs],removed:[]};
}

export function detachMember(tissue) {
  const links=tissue.entanglements;
  const edit=links.edits?.pop();
  if (!edit) return removeLastSymbol(tissue);
  const member=tissue.placeCells.pop();
  tissue.places.pop();
  tissue.genotype.pop();
  links.ends=edit.previous;
  edit.previous.forEach((p,i)=>{
    p.open=edit.original[i].open;
    p.passages=edit.original[i].passages;
  });
  const {inputs,outputs}=edit.ports;
  const removed=[...inputs,...outputs];
  removed.forEach((p,i)=>{
    if (!member.ordinatore) detachBond(p);
    else {
      p.tissue=edit.names[i];
      delete p.passed;
      delete p.serial;
      if (outputs.includes(p)) { delete p.passages; p.open="output"; }
    }
  });
  return {removed,added:[]};
}

export function openThreads(cells) {
  for (const cell of cells) {
    if (cell.thread) continue;
    cell.thread = { kind: "thread", running: true, starts: [] };
  }
  return cells;
}

function soundsOf(cell) {
  return cell.areas.Kernel.flatMap((instruction) => {
    if (instruction.function === "SOUND" && instruction.hz !== undefined) return [instruction.hz];
    if (instruction.function === "OUTPUT" && /^-?\d/.test(instruction.output)) return [instruction.output];
    if (instruction.function === "SEND" && instruction.value && instruction.value !== "OFF" && !instruction.value.startsWith("@")) return [instruction.value];
    if (instruction.function === "CARATTERE") return [instruction.value];
    return [];
  });
}

// Large imported trees are shared across repeated debug snapshots. Report
// their source and size instead of copying the entire table for every event.
const assetSizes = new WeakMap();
export function debugDream(rows) {
  return structuredClone(rows.map(row => {
    const data = row.output;
    if (!row.asset || data === null || typeof data !== "object") return row;
    if (!assetSizes.has(data)) assetSizes.set(data,Buffer.byteLength(JSON.stringify(data)));
    const size = assetSizes.get(data);
    return size > 65536 ? {...row,output:row.asset+" · "+size+" B JSON"} : row;
  }));
}

export function openDream(rows, bareMemory = false) {
  return rows.map((item, index) => {
    const memoria = item.memoria ?? (bareMemory && index === 0);
    return {
      ...item,
      tempo: item.tempo ?? null,
      frequenza: item.frequenza ?? (item.output !== null ? 1 : 0),
      memoria,
      fissato: item.fissato ?? (item.tempo == null && item.output !== null && item.peso === "tabella" && !memoria),
    };
  });
}

function dreamKey(stimulus) {
  return stimulus == null ? "" : String(spelling(stimulus));
}

function cacheRow(cell, key) {
  return cell.areas.Dream.find((row) => !row.memoria && row.input === key);
}

export function releaseFixedRow(cell, stimulus) {
  const row = cacheRow(cell, dreamKey(stimulus));
  if (!row?.fissato || row.output === null || anomalous(row.output)) return null;
  row.frequenza += 1;
  return row;
}

export function releaseFixed(cell, stimulus) {
  return releaseFixedRow(cell, stimulus)?.output ?? null;
}

export function noteDream(cell, stimulus, output, tempo) {
  const key = dreamKey(stimulus);
  let row = cacheRow(cell, key);
  if (!row) {
    row = {
      input: key,
      output: typed(output) ? output : String(output),
      passi: null,
      peso: "opcode",
      tempo,
      frequenza: 1,
      fissato: false,
      memoria: false,
    };
    cell.areas.Dream.push(row);
  } else if (row.output === null) {
    row.output = typed(output) ? output : String(output);
    row.tempo = tempo;
    row.frequenza = 1;
    row.fissato = false;
  } else if (String(spelling(row.output)) !== String(spelling(output))) {
    row.output = typed(output) ? output : String(output);
    row.tempo = tempo;
    row.frequenza = 1;
    row.fissato = false;
    row.peso = "opcode";
  } else {
    row.tempo = tempo;
    row.frequenza = (row.frequenza ?? 0) + 1;
  }
  if (row.output !== null && row.tempo != null && row.frequenza >= 2) row.fissato = true;
  return row;
}

export function writeDream(cell, instruction = cell.areas.Kernel.find((item) => item.function === "SCRIVI DREAM")) {
  if (!instruction) return null;
  if (instruction.value !== undefined) return instruction.value;
  let row = cell.areas.Dream.find((item) => item.memoria);
  if (!row) {
    row = {
      input: "0",
      output: "0",
      passi: null,
      peso: "tabella",
      tempo: null,
      frequenza: 0,
      fissato: false,
      memoria: true,
    };
    cell.areas.Dream.unshift(row);
  }
  const current = row.output;
  row.output = String(Number(current) + 1);
  return current;
}

function answerDream(cell, stimulus) {
  const start = begin(cell, stimulus, false);
  const fixed = releaseFixed(cell, stimulus);
  if (fixed !== null) {
    start.released.push(fixed);
    cell.order = [cell];
    cell.released = [fixed];
    cell.stimulus = fixed;
    cell.cache = true;
    return { released: [fixed], stimulus: fixed };
  }
  const mark = performance.now();
  const written = writeDream(cell);
  const tempo = Number((performance.now() - mark).toFixed(3));
  if (written !== null) {
    noteDream(cell, stimulus, written, tempo);
    start.released.push(written);
  }
  cell.order = written === null ? [] : [cell];
  cell.released = written === null ? [] : [written];
  if (written !== null) cell.stimulus = written;
  cell.cache = false;
  return { released: cell.released.slice(), stimulus: written === null ? stimulus : written };
}

function forwarded(result, stimulus) {
  return result?.output === undefined ? stimulus : result.output;
}

function carry(cell, stimulus) {
  const chars = cell.areas.Kernel.filter((instruction) => instruction.function === "CARATTERE").map((instruction) => instruction.value);
  if (!chars.length) return stimulus;
  const base = stimulus == null ? "" : String(stimulus);
  return `${base}${chars.join("")}`;
}

export function begin(cell, stimulus, schedule = true) {
  openThreads([cell]);
  const start = { stimulus, released: soundsOf(cell) };
  cell.thread.startCount = (cell.thread.startCount ?? 0) + 1;
  cell.thread.starts.push(start);
  if (cell.thread.starts.length > 1024) cell.thread.starts.splice(0, 512);
  cell.stimulus = stimulus;
  cell.released = start.released.slice();
  const wait = cell.areas.Kernel
    .filter((instruction) => instruction.function === "DELAY")
    .reduce((total, instruction) => total + Number(instruction.time), 0);
  if (schedule && wait > 0) {
    const timer = setTimeout(() => {
      start.timer = null;
    }, wait);
    timer.unref?.();
    start.timer = timer;
  }
  return start;
}

function wakeFromInput(bond, stimulus, released, order) {
  if (bond.passages) {
    for (const path of bond.passages) {
      if (!path.feedback) wakeFromInput(path.to.entanglements.input[path.inlet], stimulus, released, order);
    }
    return;
  }
  bond.stimulus = stimulus;
  bond.waiting = false;
  if (bond.to == null || bond.feedback) return;
  const start = begin(bond.to, stimulus);
  start.input = bond;
  for (const hz of start.released) {
    released.push(hz);
    order.push(bond.to);
  }
  const outgoing = carry(bond.to, stimulus);
  if (bond.branches) {
    for (const branch of bond.branches) wakeFromInput(branch, outgoing, released, order);
  } else if (bond.continues) {
    wakeFromInput(bond.continues, outgoing, released, order);
  }
}

function openInputs(tissue) {
  const found = [];
  const seen = new Set();
  for (const place of boundaryCells(tissue)) {
    for (const bond of place.entanglements.input) {
      if (bond.passed || bond.open !== "input" || bond.from != null || bond.tissue !== tissue.name || seen.has(bond)) continue;
      seen.add(bond);
      found.push(bond);
    }
  }
  return found;
}

export function propagate(tissue, stimulus) {
  const opens = openInputs(tissue);
  if (!opens.length) throw new CellError(`legame di ingresso assente: ${tissue.name}`);
  tissue.stimulus = stimulus;
  const released = [];
  const order = [];
  for (const bond of opens) wakeFromInput(bond, stimulus, released, order);
  tissue.order = order;
  tissue.released = released.slice();
  return released;
}

export function codeWait(cell) {
  return cell.areas.Kernel.filter((instruction) => instruction.function === "DELAY").reduce(
    (total, instruction) => total + Number(instruction.time),
    0,
  );
}

export function performanceMs(order, together) {
  const times = order.map((cell) => codeWait(cell));
  if (!times.length) return 0;
  return together ? Math.max(...times) : times.reduce((total, time) => total + time, 0);
}

function namedCell(cells, name) {
  const cell = cells.find((item) => item.name === name);
  if (!cell) throw new CellError(`etichetta non dichiarata: ${name}`);
  return cell;
}

function stimulusGroups(cells, entry) {
  if (!entry) return [cells.filter(cell => !cell.transferInput && (cell.exports || openInputs(cell).length ||
    (!cell.device && !cell.ordinatore && !cell.entanglements.input.length &&
     (cells.length === 1 || cell.entanglements.output.some(bond => bond.outputRoute))))).map(cell => cell.name)];
  return entry;
}

function reachedFromOutside(cell) {
  const places = cell.placeCells?.length ? cell.placeCells : [cell];
  return places.some((place) => place.entanglements.input.some((bond) => bond.passed || bond.from != null));
}

export function stimulate(cells, stimulus, entry = null) {
  const released = [];
  for (const group of stimulusGroups(cells, entry)) {
    for (const name of group) {
      const cell = namedCell(cells, name);
      if (openInputs(cell).length) released.push(...propagate(cell, stimulus));
      else if (!reachedFromOutside(cell)) released.push(...answerDream(cell, stimulus).released);
    }
  }
  return released;
}

export async function releaseOutput(bond, stimulus, execute, trace, channel) {
  await wakeLiving(bond, stimulus, [], [], execute, trace, channel);
}

const pendingDeliveries = new WeakMap();

async function wakeLiving(first, stimulus, released, order, execute, trace, channel) {
  const samples = new Map();
  let emittedAt;
  for (let bond = first; bond; bond = bond.continues) {
    if (bond.passages) {
      const tasks = bond.passages.map(path => wakeLiving(path, stimulus, released, order, execute, trace, channel));
      if (execute?.schedule && bond.passages[0].feedback) execute.schedule(Promise.all(tasks));
      else await Promise.all(tasks);
      return;
    }
    const passage = bond;
    if (passage.inlet !== undefined) {
      if (passage.feedback) {
        await setImmediate();
        released.length = 0;
        order.length = 0;
      }
      if (passage.cancelled) return;
      bond = passage.to.entanglements.input[passage.inlet];
      if (!bond) return;
      passage.stimulus = stimulus;
      passage.waiting = false;
    }
    const serialInlet = bond.serial ? bond : null;
    // Resolve a replica before tracing or starting a thread. Queued work
    // stays on the cell selected at the time of this delivery.
    if (bond.to && execute?.resolveInput) {
      bond = execute.resolveInput(bond);
      if (!bond) return;
    }
    for (const name of bond.exitDream ?? []) {
      const sample = samples.get(name);
      if (sample) execute?.learnSequence?.(name, sample, stimulus, emittedAt);
      samples.delete(name);
    }
    for (const name of bond.enterDream ?? []) {
      if (stimulus != null) samples.set(name, { input:stimulus, start:performance.now() });
    }
    let release, outcome;
    if (serialInlet) {
      const previous = pendingDeliveries.get(serialInlet);
      pendingDeliveries.set(serialInlet, new Promise(resolve => { release = resolve; }));
      if (previous) await previous;
    }
    try {
      bond.stimulus = stimulus;
      bond.waiting = false;
      trace?.(passage.inlet !== undefined ? passage : bond, stimulus);
      if (bond.to == null || INPUT_DEVICES.has(bond.to.device)) return;
      const start = begin(bond.to, stimulus, false);
      start.input = bond;
      for (const hz of start.released) {
        released.push(hz);
        order.push(bond.to);
      }
      const line = bond.to.device && channel ? channel : bond.together ? bond.to.name : bond.tissue;
      // Each Kernel completes independently, even when a sibling is delayed.
      const advance = execute?.schedule && bond.to.kernels.length > 1
        ? result => {
          const parts = result?.branches ?? [result];
          const links = bond.branches ?? [bond.continues];
          for (const part of parts) {
            if (part === SUPPRESS_OUTPUT) continue;
            for (const link of links) execute.schedule(wakeLiving(link, carry(bond.to, forwarded(part, stimulus)),
              released, order, execute, trace, channel));
          }
        } : undefined;
      outcome = await execute?.(bond.to, line, stimulus, undefined, bond.tissue, bond, Boolean(execute?.resolveInput), advance);
    } finally {
      // Release before propagating downstream, which may feed this inlet again.
      release?.();
    }
    if (outcome === SUPPRESS_OUTPUT) return;
    emittedAt = outcome?.emittedAt;
    if (outcome?.anticipated) samples.clear();
    if (bond.branches || outcome?.branches) {
      const links = bond.branches ?? [bond.continues];
      const outputs = outcome?.branches ?? [outcome];
      await Promise.all(outputs.filter((part) => part !== SUPPRESS_OUTPUT).flatMap((part) =>
        links.map((link) => wakeLiving(link, carry(bond.to, forwarded(part, stimulus)), released, order, execute, trace, channel))));
      return;
    }
    stimulus = carry(bond.to, forwarded(outcome, stimulus));
  }
}

export async function runInputDevice(cell, stimulus, execute, trace) {
  begin(cell, stimulus, false);
  const result=await execute(cell, cell.name, stimulus);
  const values=cell.areas.Kernel.length ? (result?.branches ?? [result])
    .filter(part=>part?.output!==undefined).map(part=>part.output) : [stimulus];
  for (const value of values) await propagateDevice(cell,value,execute,trace);
}
async function propagateDevice(cell,stimulus,execute,trace) {
  for (const bond of cell.entanglements.output) {
    if (bond.deviceRoute) await wakeLiving(bond, stimulus, [], [], execute, trace);
  }
  for (const bond of cell.entanglements.input) {
    if (bond.from == null && bond.continues) {
      await wakeLiving(bond.continues, stimulus, [], [], execute, trace);
    }
  }
}

async function runTissue(tissue, stimulus, execute, trace) {
  const opens = openInputs(tissue);
  tissue.stimulus = stimulus;
  const released = [];
  const order = [];
  if (opens.some((bond) => bond.together)) {
    await Promise.all(opens.map((bond) => wakeLiving(bond, stimulus, released, order, execute, trace)));
  } else {
    for (const bond of opens) await wakeLiving(bond, stimulus, released, order, execute, trace);
  }
  tissue.order = order;
  tissue.released = released.slice();
  return released;
}

export async function runStimulatedCell(cell, stimulus, execute, trace) {
  if (cell.exports && execute?.pack) {
    await execute.pack(cell);
    return [];
  }
  if (cell.emptyInputs && !cell.places.length) {
    for (const bond of cell.entanglements.output) {
      if (bond.tissue === cell.name && bond.order === 0) await wakeLiving(bond, "", [], [], execute, trace);
    }
    return [];
  }
  if (openInputs(cell).length) return runTissue(cell, stimulus, execute, trace);
  if (execute && cell.kernels.length > 1) {
    const start = begin(cell, stimulus, false);
    await execute(cell, cell.name, stimulus);
    return start.released;
  }
  const taken = answerDream(cell, stimulus);
  if (execute) await execute(cell, cell.name, taken.stimulus);
  return taken.released;
}

export async function runLiving(cells, stimulus, execute, entry = null, trace) {
  const released = [];
  for (const group of stimulusGroups(cells, entry)) {
    const parts = await Promise.all(group.map(async (name) => {
      const cell = namedCell(cells, name);
      if (INPUT_DEVICES.has(cell.device)) return [];
      if (!cell.exports && !openInputs(cell).length && reachedFromOutside(cell)) return [];
      return runStimulatedCell(cell, stimulus, execute, trace);
    }));
    released.push(...parts.flat());
  }
  return released;
}
