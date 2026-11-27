import { parseOpcode } from "./opcode.mjs";

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,19}$/;

export class CellError extends Error {
  constructor(message) {
    super(message);
    this.name = "CellError";
  }
}

const TABLE = /^(-?\d+) = (-?\d+)$/;
const WEIGHT = /^peso (-?\d+) = opcode$/;

export function parseDreamLine(line, lineNo, seen) {
  let match;
  if ((match = TABLE.exec(line))) {
    if (seen.has(match[1])) throw new CellError(`riga ${lineNo}: input dream già presente: ${match[1]}`);
    seen.add(match[1]);
    return { input: match[1], output: match[2], passi: null, peso: "tabella" };
  }
  if ((match = WEIGHT.exec(line))) {
    if (seen.has(match[1])) throw new CellError(`riga ${lineNo}: input dream già presente: ${match[1]}`);
    seen.add(match[1]);
    return { input: match[1], output: null, passi: null, peso: "opcode" };
  }
  throw new CellError(`riga ${lineNo}: dato dream non ammesso: ${line}`);
}

export function dreamFromBackup(cbkText) {
  const parts = cbkText.split(/\r?\n/);
  const at = parts.indexOf("DREAM");
  if (at === -1) return [];
  const seen = new Set();
  const dream = [];
  for (let index = at + 1; index < parts.length; index += 1) {
    const line = parts[index].trim();
    if (line === "" || line === "FITNESS") {
      if (line === "FITNESS") break;
      continue;
    }
    dream.push(parseDreamLine(line, index + 1, seen));
  }
  return dream;
}

export function fitnessFromBackup(cbkText) {
  const parts = cbkText.split(/\r?\n/);
  const at = parts.indexOf("FITNESS");
  if (at === -1) return null;
  const fitness = { Clean: [], Clone: [], Mutation: [] };
  let phase = null;
  for (let index = at + 1; index < parts.length; index += 1) {
    const line = parts[index].trim();
    if (line === "") continue;
    if (line === "Clean" || line === "Clone" || line === "Mutation") {
      phase = line;
      continue;
    }
    if (!phase) throw new CellError(`riga ${index + 1}: attesa una fase`);
    fitness[phase].push(line);
  }
  return fitness;
}

export function isFitnessRule(line) {
  return (
    line === "stimoli veloci" ||
    line === "stimoli in diminuzione" ||
    line === "verifica tessuto" ||
    /^numeri grandi \d+$/.test(line)
  );
}

function known(token, streams) {
  return /^-?\d+$/.test(token) || streams.has(token);
}

function pushOpcode(line, lineNo, opcode, streams, fors, state) {
  const op = parseOpcode(line);
  if (!op) throw new CellError(`riga ${lineNo}: istruzione non ammessa: ${line}`);
  if (op.op === "add-dream") {
    if (state.dream) throw new CellError(`riga ${lineNo}: dream già presente`);
    state.dream = true;
  }
  if (op.op === "add-stream" || op.op === "line-input") {
    if (streams.has(op.name)) throw new CellError(`riga ${lineNo}: nome già visibile: ${op.name}`);
    streams.add(op.name);
  }
  if (op.op === "assign") {
    if (!streams.has(op.name)) throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.name}`);
    if (!known(op.source, streams)) throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.source}`);
  }
  if (op.op === "mul") {
    if (!streams.has(op.name)) throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.name}`);
    if (!streams.has(op.source)) throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.source}`);
  }
  if (op.op === "for") {
    if (fors.length) throw new CellError(`riga ${lineNo}: un solo FOR in questo compilatore`);
    if (!streams.has(op.name)) throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.name}`);
    if (op.start !== undefined && !known(op.start, streams)) {
      throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.start}`);
    }
    if (!known(op.limit, streams)) throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.limit}`);
    fors.push(op);
  }
  if (op.op === "print" && !streams.has(op.name)) {
    throw new CellError(`riga ${lineNo}: stream sconosciuto: ${op.name}`);
  }
  if (op.op === "next") {
    const open = fors.pop();
    if (!open || open.name !== op.name) throw new CellError(`riga ${lineNo}: NEXT senza FOR corrispondente`);
  }
  opcode.push(line);
}

export function compileSource(source) {
  const lines = source.split(/\r?\n/);
  const cells = [];
  const seen = new Set();
  let i = 0;

  function skipBlanks() {
    while (i < lines.length) {
      const raw = lines[i].trim();
      if (raw !== "" && !raw.startsWith("'")) break;
      i += 1;
    }
  }

  skipBlanks();
  while (i < lines.length) {
    const header = /^New Dynamic Cell (\S+)(?: Mitosis (\S+))?$/.exec(lines[i].trim());
    if (!header) throw new CellError(`riga ${i + 1}: attesa una cellula`);
    if (header[2]) throw new CellError(`riga ${i + 1}: la mitosi non è in questo compilatore`);
    const name = header[1];
    if (!NAME.test(name)) throw new CellError(`riga ${i + 1}: identificatore non ammesso: ${name}`);
    if (seen.has(name)) throw new CellError(`riga ${i + 1}: cellula già dichiarata: ${name}`);
    seen.add(name);
    i += 1;
    skipBlanks();

    let dream = null;
    if (lines[i]?.trim() === "Begin Dream") {
      dream = [];
      const dreamSeen = new Set();
      i += 1;
      while (i < lines.length && lines[i].trim() !== "End Dream") {
        const line = lines[i].trim();
        const lineNo = i + 1;
        i += 1;
        if (line === "" || line.startsWith("'")) continue;
        dream.push(parseDreamLine(line, lineNo, dreamSeen));
      }
      if (lines[i]?.trim() !== "End Dream") throw new CellError(`riga ${i + 1}: atteso End Dream`);
      i += 1;
      skipBlanks();
    }

    if (lines[i]?.trim() !== "Begin Executable Code") {
      throw new CellError(`riga ${i + 1}: atteso Begin Executable Code`);
    }
    i += 1;

    const state = { dream: false };
    const meta = [];
    const opcode = [];
    const streams = new Set();
    const fors = [];

    while (i < lines.length && lines[i].trim() !== "End Executable Code") {
      const line = lines[i].trim();
      const lineNo = i + 1;
      i += 1;
      if (line === "" || line.startsWith("'")) continue;

      const comm = /^Communication With (.+) For (Input|Output)$/.exec(line);
      if (comm) {
        const direction = comm[2].toLowerCase();
        for (const part of comm[1].split(",")) {
          const other = part.trim();
          if (!NAME.test(other)) throw new CellError(`riga ${lineNo}: identificatore non ammesso: ${other}`);
          meta.push(`${direction} ${other}`);
        }
        while (i < lines.length && lines[i].trim() !== "End Communication") {
          const inner = lines[i].trim();
          const innerNo = i + 1;
          i += 1;
          if (inner === "" || inner.startsWith("'")) continue;
          if (/^(Memory|Delete) /.test(inner)) meta.push(inner);
          else pushOpcode(inner, innerNo, opcode, streams, fors, state);
        }
        if (lines[i]?.trim() !== "End Communication") {
          throw new CellError(`riga ${i + 1}: atteso End Communication`);
        }
        i += 1;
        continue;
      }

      pushOpcode(line, lineNo, opcode, streams, fors, state);
    }

    if (lines[i]?.trim() !== "End Executable Code") {
      throw new CellError(`riga ${i + 1}: atteso End Executable Code`);
    }
    i += 1;
    if (fors.length) throw new CellError(`FOR senza NEXT: ${fors[0].name}`);
    skipBlanks();

    let fitness = null;
    const fitnessHeader = lines[i]?.trim();
    if (fitnessHeader === "Begin Fitness Code" || fitnessHeader === "Begin Fitness code") {
      fitness = { Clean: [], Clone: [], Mutation: [] };
      let phase = null;
      let phaseStreams = new Set();
      let phaseFors = [];
      i += 1;
      while (i < lines.length) {
        const line = lines[i].trim();
        const closer = line === "End Fitness Code" || line === "End fitness code";
        if (closer) break;
        const lineNo = i + 1;
        i += 1;
        if (line === "" || line.startsWith("'")) continue;
        if (line === "Clean" || line === "Clone" || line === "Mutation") {
          if (phaseFors.length) throw new CellError(`riga ${lineNo}: FOR senza NEXT: ${phaseFors[0].name}`);
          phase = line;
          phaseStreams = new Set();
          phaseFors = [];
          continue;
        }
        if (!phase) throw new CellError(`riga ${lineNo}: attesa una fase`);
        if (isFitnessRule(line)) {
          fitness[phase].push(line);
          continue;
        }
        pushOpcode(line, lineNo, fitness[phase], phaseStreams, phaseFors, { dream: false });
      }
      if (phaseFors.length) throw new CellError(`FOR senza NEXT: ${phaseFors[0].name}`);
      const fitnessEnd = lines[i]?.trim();
      if (fitnessEnd !== "End Fitness Code" && fitnessEnd !== "End fitness code") {
        throw new CellError(`riga ${i + 1}: atteso End Fitness Code`);
      }
      i += 1;
    }

    cells.push({ name, meta, opcode, dream, fitness });
    skipBlanks();
  }

  if (!cells.length) throw new CellError("nessuna cellula");
  return cells;
}

export function filesFor(cell) {
  const cellText = cell.meta.length ? `${cell.meta.join("\n")}\n` : "";
  const cexText = cell.opcode.length ? `${cell.opcode.join("\n")}\n` : "";
  const dreamText = cell.dream
    ? `DREAM\n${cell.dream
        .map((item) => (item.output === null ? `peso ${item.input} = opcode` : `${item.input} = ${item.output}`))
        .join("\n")}\n`
    : "";
  const fitnessText = cell.fitness
    ? `FITNESS\n${["Clean", "Clone", "Mutation"]
        .map((phase) => [phase, ...cell.fitness[phase]].join("\n"))
        .join("\n")}\n`
    : "";
  const cbkText = `CELL\n${cellText}CEX\n${cexText}${dreamText}${fitnessText}`;
  return {
    [`${cell.name}.CELL`]: cellText,
    [`${cell.name}.CEX`]: cexText,
    [`${cell.name}.CBK`]: cbkText,
  };
}
