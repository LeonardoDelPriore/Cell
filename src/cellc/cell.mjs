import { CellError, holderName } from "./compile.mjs";
import { ORDINATORE } from "./opcode.mjs";

function channels(meta, direction) {
  const names = [];
  for (const line of meta ?? []) {
    const match = new RegExp(`^${direction} (\\S+)$`).exec(line.trim());
    if (match) names.push(match[1]);
  }
  return names;
}

export function createCell(record) {
  const kernel = [];
  const places = [];
  let ordinatore = null;
  for (const line of record.opcode ?? []) {
    const sound = /^SOUND\s+(\d+(?:\.\d+)?)$/.exec(line);
    if (sound) {
      kernel.push({ function: "SOUND", hz: sound[1] });
      continue;
    }
    if (line === "CLOSE") {
      kernel.push({ function: "CLOSE" });
      continue;
    }
    if (line === "WRITE") {
      kernel.push({ function: "WRITE" });
      continue;
    }
    const dreamWrite = /^SCRIVI DREAM(?:\s+(-?\d+))?$/.exec(line);
    if (dreamWrite) {
      kernel.push(dreamWrite[1] === undefined ? { function: "SCRIVI DREAM" } : { function: "SCRIVI DREAM", value: dreamWrite[1] });
      continue;
    }
    const character = /^\('([^']*)'\)$/.exec(line);
    if (character && [...character[1]].length === 1) {
      kernel.push({ function: "CARATTERE", value: character[1] });
      continue;
    }
    const delay = /^DELAY\s+(\d+(?:\.\d+)?)$/.exec(line);
    if (delay) {
      kernel.push({ function: "DELAY", time: delay[1] });
      continue;
    }
    if (line.startsWith("(") && line.endsWith(")") && ORDINATORE.test(line.slice(1, -1))) {
      ordinatore = line.slice(1, -1);
      continue;
    }
    const send = /^=\(([A-Za-z_][A-Za-z0-9_]*)\)$/.exec(line);
    if (send) places.push(send[1]);
    const quoted = /^=\('([^']*)'\)$/.exec(line);
    if (quoted && [...quoted[1]].length === 1) places.push(holderName("char", quoted[1]));
  }
  return {
    name: record.name,
    areas: {
      Dream: openDream(record.dream ?? [], (record.opcode ?? []).some((line) => line === "SCRIVI DREAM")),
      Fitness: record.fitness,
      Kernel: kernel,
      Cuore: { input: [], output: [], defined: false },
    },
    stream: {},
    input: channels(record.meta, "input"),
    output: channels(record.meta, "output"),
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
  if (from > to) throw new CellError(`ordinatore invertito: ${ordinatore}`);
  return { from, to };
}

function wireSpan(tissue, fromIndex, toIndex) {
  const slice = tissue.placeCells.slice(fromIndex - 1, toIndex);
  const first = slice[0];
  const last = slice[slice.length - 1];
  let previous = null;
  if (!first.areas.Cuore.defined) {
    previous = looseBond(tissue, first, "input", { order: 0 });
    first.areas.Cuore.input.push(previous);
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
    if (!from.areas.Cuore.defined) from.areas.Cuore.output.push(bond);
    if (!to.areas.Cuore.defined) to.areas.Cuore.input.push(bond);
    if (previous) previous.continues = bond;
    previous = bond;
  }
  if (!last.areas.Cuore.defined) {
    const outward = looseBond(tissue, last, "output", { order: slice.length });
    last.areas.Cuore.output.push(outward);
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

export function connect(cells, entry = null) {
  const byName = new Map(cells.map((cell) => [cell.name, cell]));
  for (const cell of cells) {
    if (!cell.ordinatore || !cell.places.length) continue;
    cell.placeCells = cell.places.map((name) => {
      const other = byName.get(name);
      if (!other) throw new CellError(`cellula non trovata: ${name}`);
      return other;
    });
    const span = spanOf(cell.ordinatore, cell.placeCells.length);
    if (!span) {
      for (const to of cell.placeCells) {
        if (to.areas.Cuore.defined) continue;
        to.areas.Cuore.input.push(looseBond(cell, to, "input", { together: true }));
      }
      for (const from of cell.placeCells) {
        for (const to of cell.placeCells) {
          if (from === to) continue;
          const bond = { synapse: "n", order: null, from, to, tissue: cell.name, together: true, waiting: true, continues: null };
          if (!from.areas.Cuore.defined) from.areas.Cuore.output.push(bond);
          if (!to.areas.Cuore.defined) to.areas.Cuore.input.push(bond);
        }
      }
      continue;
    }
    wireSpan(cell, span.from, span.to);
  }
  settleEntry(cells, entry);
  return cells;
}

function openSide(tissue, side) {
  const found = [];
  const seen = new Set();
  for (const place of tissue?.placeCells ?? []) {
    for (const bond of place.areas.Cuore[side]) {
      if (bond.open !== side || bond.tissue !== tissue.name || seen.has(bond)) continue;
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
  delete output.open;
  const inputs = target.areas.Cuore.input;
  const index = inputs.indexOf(input);
  if (index >= 0) inputs.splice(index, 1, output);
  else inputs.push(output);
}

function attachOutput(output, cell) {
  output.to = cell;
  output.continues = null;
  delete output.open;
  cell.areas.Cuore.input.push(output);
}

function settleEntry(cells, entry) {
  if (!entry || entry.length < 2) return;
  const byName = new Map(cells.map((cell) => [cell.name, cell]));
  for (let index = 0; index < entry.length - 1; index += 1) {
    for (const leftName of entry[index]) {
      for (const rightName of entry[index + 1]) {
        const right = byName.get(rightName);
        const outputs = openSide(byName.get(leftName), "output");
        const inputs = openSide(right, "input");
        if (!inputs.length && right && !right.ordinatore) {
          for (const output of outputs) attachOutput(output, right);
          continue;
        }
        for (const output of outputs) {
          for (const input of inputs) {
            const bond = output.to == null && output.open === "output" ? output : {
              synapse: output.synapse,
              order: output.order,
              from: output.from,
              to: null,
              tissue: output.tissue,
              open: "output",
              waiting: true,
              continues: null,
            };
            if (bond !== output) output.from.areas.Cuore.output.push(bond);
            joinOpen(bond, input);
          }
        }
      }
    }
  }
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
    if (instruction.function === "SOUND") return [instruction.hz];
    if (instruction.function === "CARATTERE") return [instruction.value];
    return [];
  });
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
  return stimulus == null ? "" : String(stimulus);
}

function cacheRow(cell, key) {
  return cell.areas.Dream.find((row) => !row.memoria && row.input === key);
}

export function releaseFixed(cell, stimulus) {
  const row = cacheRow(cell, dreamKey(stimulus));
  if (!row?.fissato || row.output === null) return null;
  row.frequenza += 1;
  return row.output;
}

export function noteDream(cell, stimulus, output, tempo) {
  const key = dreamKey(stimulus);
  let row = cacheRow(cell, key);
  if (!row) {
    row = {
      input: key,
      output: String(output),
      passi: null,
      peso: "opcode",
      tempo,
      frequenza: 1,
      fissato: false,
      memoria: false,
    };
    cell.areas.Dream.push(row);
  } else if (row.output === null) {
    row.output = String(output);
    row.tempo = tempo;
    row.frequenza = 1;
    row.fissato = false;
  } else if (String(row.output) !== String(output)) {
    row.output = String(output);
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

function writeDream(cell) {
  const instruction = cell.areas.Kernel.find((item) => item.function === "SCRIVI DREAM");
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

function carry(cell, stimulus) {
  const chars = cell.areas.Kernel.filter((instruction) => instruction.function === "CARATTERE").map((instruction) => instruction.value);
  if (!chars.length) return stimulus;
  const base = stimulus == null ? "" : String(stimulus);
  return `${base}${chars.join("")}`;
}

export function begin(cell, stimulus, schedule = true) {
  openThreads([cell]);
  const start = { stimulus, released: soundsOf(cell) };
  cell.thread.starts.push(start);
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
  bond.stimulus = stimulus;
  bond.waiting = false;
  if (bond.to == null) return;
  const start = begin(bond.to, stimulus);
  start.input = bond;
  for (const hz of start.released) {
    released.push(hz);
    order.push(bond.to);
  }
  if (bond.continues) wakeFromInput(bond.continues, carry(bond.to, stimulus), released, order);
}

function openInputs(tissue) {
  const found = [];
  const seen = new Set();
  for (const place of tissue.placeCells ?? []) {
    for (const bond of place.areas.Cuore.input) {
      if (bond.open !== "input" || bond.from != null || bond.tissue !== tissue.name || seen.has(bond)) continue;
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
  if (!entry) return [cells.filter((cell) => openInputs(cell).length).map((cell) => cell.name)];
  return entry;
}

function reachedFromOutside(cell) {
  const places = cell.placeCells?.length ? cell.placeCells : [cell];
  return places.some((place) => place.areas.Cuore.input.some((bond) => bond.from != null));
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

async function wakeLiving(bond, stimulus, released, order, execute) {
  bond.stimulus = stimulus;
  bond.waiting = false;
  if (bond.to == null) return;
  const start = begin(bond.to, stimulus, false);
  start.input = bond;
  for (const hz of start.released) {
    released.push(hz);
    order.push(bond.to);
  }
  const line = bond.together ? bond.to.name : bond.tissue;
  if (execute) await execute(bond.to, line, stimulus);
  if (bond.continues) await wakeLiving(bond.continues, carry(bond.to, stimulus), released, order, execute);
}

async function runTissue(tissue, stimulus, execute) {
  const opens = openInputs(tissue);
  tissue.stimulus = stimulus;
  const released = [];
  const order = [];
  if (opens.some((bond) => bond.together)) {
    await Promise.all(opens.map((bond) => wakeLiving(bond, stimulus, released, order, execute)));
  } else {
    for (const bond of opens) await wakeLiving(bond, stimulus, released, order, execute);
  }
  tissue.order = order;
  tissue.released = released.slice();
  return released;
}

export async function runLiving(cells, stimulus, execute, entry = null) {
  const released = [];
  for (const group of stimulusGroups(cells, entry)) {
    const parts = await Promise.all(group.map(async (name) => {
      const cell = namedCell(cells, name);
      if (openInputs(cell).length) return runTissue(cell, stimulus, execute);
      if (reachedFromOutside(cell)) return [];
      const taken = answerDream(cell, stimulus);
      if (execute) await execute(cell, cell.name, taken.stimulus);
      return taken.released;
    }));
    released.push(...parts.flat());
  }
  return released;
}
