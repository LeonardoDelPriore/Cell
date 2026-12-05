import fs from "node:fs";
import path from "node:path";
import { connect, createCell, noteDream, openDream, openThreads, releaseFixed, runLiving, stimulate } from "./cell.mjs";
import { CellError, compileSource, dreamFromBackup, filesFor, fitnessFromBackup, isFitnessRule } from "./compile.mjs";
import { parseOpcode } from "./opcode.mjs";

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

export function loadProgram(source, dir) {
  const compiled = compileSource(source);
  const exists = compiled.every((cell) => fs.existsSync(path.join(dir, `${cell.name}.CEX`)));
  if (!exists) {
    fs.mkdirSync(dir, { recursive: true });
    for (const cell of compiled) {
      for (const [name, text] of Object.entries(filesFor(cell))) {
        fs.writeFileSync(path.join(dir, name), text);
      }
    }
  }
  const cells = openThreads(connect(
    compiled.map((cell) => {
      const backup = fs.readFileSync(path.join(dir, `${cell.name}.CBK`), "utf8");
      return createCell({
        name: cell.name,
        meta: fs.readFileSync(path.join(dir, `${cell.name}.CELL`), "utf8").split(/\r?\n/).filter(Boolean),
        opcode: fs.readFileSync(path.join(dir, `${cell.name}.CEX`), "utf8").split(/\r?\n/).filter(Boolean),
        dream: dreamFromBackup(backup),
        fitness: fitnessFromBackup(backup),
      });
    }),
    compiled.entry ?? null,
  ));
  return {
    exists,
    created: exists ? [] : compiled.map((cell) => cell.name),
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
    fs.writeFileSync(path.join(dir, `${cell.name}.CBK`), filesFor(record)[`${cell.name}.CBK`]);
  }
}

function togetherOf(cells) {
  return cells.some((cell) => cell.order?.length && (cell.placeCells ?? []).some((place) => place.areas.Cuore.input.some((bond) => bond.open === "input" && bond.tissue === cell.name && bond.together)));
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

export async function runProgram(source, dir, execute) {
  const loaded = loadProgram(source, dir);
  const chain = await runLiving(loaded.cells, null, execute, loaded.entry);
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
      dreamLines.push(`dream ${row.input} -> ${row.output ?? ""}${tempo} frequenza ${row.frequenza ?? 0}${fisso}`);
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
        lines.push(`dream ${item.input} -> ${item.output} ${time}`);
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
