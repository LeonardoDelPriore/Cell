import { stream, isStream, anomalous, withAnomalies, numericConstant, spelling, domains } from "./numbers.mjs";
import { hasTable } from "../../library/tables.mjs";
import { growthLayout, insertPlace, removePlace } from "./growth.mjs";
import { CellError } from "./error.mjs";
import { LABEL as LABEL_NAME } from "./names.mjs";
import { bindings, indices, initialCell } from "./indices.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CELL_NAME, INPUT_DEVICES, ORDINATORE, ORDINATORE_SRC, OUTPUT_DEVICES, parseOpcode } from "./opcode.mjs";

const NAME = new RegExp("^" + CELL_NAME + "$");
const NAMED_FORM = new RegExp("^\\((" + CELL_NAME + ")\\)$");
const TISSUE_FORM = new RegExp("^\\[(" + LABEL_NAME + ")\\]$");
const RETURN_LINK = new RegExp("^\\[(" + LABEL_NAME + ")\\]\\s*=\\s*\\.$");
const CLONE_LINK = new RegExp("^" + NAMED_FORM.source.slice(1, -1) + "\\s*=>\\+\\s*\\[(" + LABEL_NAME + ")\\]$");
// Structural edits and explicit conversions have different operand types.
const BUILD_LINK = /^(?:\[([\w+-]+)\]|\(([\w+-]+)\))(?:\s*=\s*\[([\w+-]+)\])?\s*(=[+-]>\(\)|=>[+-]\(\)(?:\s*=>\+\[\])?|=>[+-]\[\]|\(\)=>|\[\]=>)\s*\[([\w+-]+)\](?:\s*=\s*\[([\w+-]+)\])?$/;
const DIRECT_LINK = new RegExp("^\\[(" + LABEL_NAME + ")\\]\\s*=\\s*\\[(" + LABEL_NAME + ")\\](\\s*=\\s*\\.)?$");
const STANDARD_ENDPOINT_FILES = new Map([["KEYBOARD", "Keyboard"], ["VIDEO-TEXT", "VIDEO-TEXT"]]);
const PROJECT_LIBRARIES = ["../../devices/", "../../library/"]
  .map((directory) => fileURLToPath(new URL(directory, import.meta.url)));

export { CellError };

const TABLE = /^(?:(-?\d+)|'([^']*)') = (.+?)(?: anomaly ([a-zA-Z0-9_-]+))?(?: tempo (\d+(?:\.\d+)?) frequenza (\d+))?( fissato)?$/;
const WEIGHT = /^peso (-?\d+) = opcode$/;

export function parseDreamLine(line, lineNo, seen) {
  let match;
  const data = /^(\d+)\s*=\s*JSON@(?:([\w+-]+\.json)@)?([\w-]+)$/.exec(line);
  if (data) {
    const [,input,asset,payload] = data;
    if (seen.has(input)) throw new CellError("riga " + lineNo + ": input dream duplicato: " + input);
    seen.add(input);
    let output;
    try { output = JSON.parse(Buffer.from(payload,"base64url").toString("utf8")); }
    catch { throw new CellError("riga " + lineNo + ": JSON del Dream non valido"); }
    return {input,output,memoria:true,peso:"memoria",...(asset && {asset})};
  }
  if ((match = TABLE.exec(line))) {
    const input = match[1] !== undefined ? match[1] : match[2];
    if (seen.has(input)) throw new CellError(`riga ${lineNo}: input dream già presente: ${input}`);
    seen.add(input);
    let output = /^'[^']*'$/.test(match[3]) ? stream(match[3].slice(1,-1)) : numericConstant(match[3],lineNo);
    if (match[4]) {
      const causes = JSON.parse(Buffer.from(match[4],"base64url").toString("utf8"));
      output = withAnomalies(output,causes);
    }
    return {
      input,
      output,
      passi: null,
      peso: "tabella",
      tempo: match[5] === undefined ? null : Number(match[5]),
      frequenza: match[6] === undefined ? undefined : Number(match[6]),
      fissato: match[7] ? true : undefined,
    };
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
  const at = parts.findIndex((line, i) => line === "FITNESS" && parts[i + 1] === "Clean");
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
  return /^-?\d+$/.test(token) || /^\(-?\d+\)$/.test(token) || streams.has(token);
}




// Protect JSON strings, braces and embedded Cell statements from the schema
// delimiters. Compiled opcodes remain single lines, including across bridges.
function encodeMessages(source, lineNo) {
  const start = /'[^']*'|=\s*(?:JSON\s*)?(?=\{|\[)/g;
  let out = "", last = 0, match;
  while ((match = start.exec(source))) {
    if (match[0].startsWith("'")) continue;
    const from = start.lastIndex;
    if (source[from] === "[" && !match[0].includes("JSON")) continue;
    let depth = 0, quoted = false, i = from;
    for (; i < source.length; i++) {
      const ch = source[i];
      if (quoted && ch === "\\") { i++; continue; }
      if (ch === '"') quoted = !quoted;
      if (quoted) continue;
      if (ch === "{" || ch === "[") depth++;
      if ((ch === "}" || ch === "]") && --depth === 0) { i++; break; }
    }
    let data;
    try { data = JSON.parse(source.slice(from,i)); }
    catch { throw new CellError("riga " + lineNo + ": messaggio JSON non valido"); }
    out += source.slice(last,match.index) + "= JSON@" + Buffer.from(JSON.stringify(data)).toString("base64url");
    last = start.lastIndex = i;
  }
  return out + source.slice(last);
}

// A named Dream write declares a local slot shared by all kernels. Keep
// explicit numbers and register-based indexing intact.
export function bindDreamLabels(lines, labels = new Map(), reserved = []) {
  const taken = new Set([...reserved, ...labels.values()]);
  const registers = new Set();
  for (const line of lines) {
    for (const match of line.matchAll(/\bDREAM\[(\d+)\]/g)) taken.add(match[1]);
    const reg = /^(?:ADD STREAM|READ INPUT) (\w+)$/.exec(line);
    if (reg) registers.add(reg[1]);
  }
  let next = 0;
  for (const line of lines) {
    const key = /(?:^|:\s*)(?:(?:ADD|SUB|MUL|DIV|MOD|NEG|NOT|AND|OR|XOR|SHL|SHR|ROL|ROR|EQ|NE|GT|LT|GE|LE|REAL|IMAG|CONJ|ABS)\s+)?DREAM\[(\w+)\]\s*(?:\[|=(?!=)|,|$)/.exec(line)?.[1];
    const keys = [key];
    if (/\b(?:WAIT|DELETE|CLEAR|SWAP|MERGE|EXISTS|SIZE|CONCAT|LOOKUP)\b/.test(line)) {
      for (const match of line.matchAll(/'[^']*'|\bDREAM\[(\w+)\]/g)) keys.push(match[1]);
    }
    for (const name of keys) {
      if (!name || /^(INPUT|OUTPUT|SIGNAL|NULL|TRUE|FALSE|CELLID|PARENTID|KERNELID)$/.test(name) || /^\d+$/.test(name) || registers.has(name) || labels.has(name)) continue;
      while (taken.has(String(next))) next++;
      labels.set(name, String(next++));
    }
  }
  return lines.map(line => line.replace(/'[^']*'|\b(INPUT|OUTPUT|SIGNAL) (?!FILTER\b|ORDER\b|AND\b|OR\b)(\w+)/g,
    (text,side,key) => side && labels.has(key) && !registers.has(key) ? side+" "+labels.get(key) : text)
    .replace(/'[^']*'|\bDREAM\[(\w+)\]/g,
    (text,key) => labels.has(key) && !registers.has(key) ? "DREAM[" + labels.get(key) + "]" : text));
}

export function compileKernelCode(code) {
  if (typeof code !== "string" || code.length > 65536 || /[\r\n]/.test(code)) throw new CellError("Codice RNA non valido");
  const lines = kernelFromSchema(encodeMessages(code, 1), 1);
  if (lines.some(line => !["kernel-step","delay","add-stream","assign","mul","for","next","write-dream","add-dream"].includes(parseOpcode(line)?.op))) {
    throw new CellError("Istruzione RNA non ammessa");
  }
  return lines;
}

function kernelFromSchema(body, lineNo) {
  const opcode = [];
  const streams = new Set();
  const fors = [];
  const state = { dream: false };
  // A separator inside a STREAM belongs to the data.
  for (const part of body.match(/(?:'[^']*'|[^';])+/g) ?? []) {
    const item = part.trim();
    if (item === "") continue;
    pushOpcode(item, lineNo, opcode, streams, fors, state);
  }
  if (!opcode.length) throw new CellError(`riga ${lineNo}: kernel vuoto`);
  validateKernelLoops(opcode, lineNo);
  if (fors.length) throw new CellError(`riga ${lineNo}: FOR senza NEXT: ${fors[0].name}`);
  return opcode;
}

function validateKernelLoops(opcode, lineNo) {
  let depth = 0;
  for (const line of opcode) {
    const step = parseOpcode(line);
    if (step?.function === "EACH") depth += 1;
    if (step?.function === "END EACH" && --depth < 0) {
      throw new CellError("riga " + lineNo + ": END EACH senza EACH");
    }
  }
  if (depth !== 0) throw new CellError("riga " + lineNo + ": EACH senza END EACH");
}

function dreamFromSchema(body, lineNo, readData) {
  const dream = [];
  const seen = new Set();
  for (const part of body.match(/(?:'[^']*'|[^';])+/g) ?? []) {
    let item = part.trim();
    if (item === "") continue;
    const file = /^(\d+)\s*=\s*JSON\s+'([\w+-]+\.json)'$/.exec(item);
    if (file) {
      const source = readData?.(file[2]);
      if (typeof source !== "string") throw new CellError("riga " + lineNo + ": dati Dream non disponibili: " + file[2]);
      item = file[1] + " = JSON@" + file[2] + "@" + Buffer.from(source).toString("base64url");
    }
    dream.push(parseDreamLine(item, lineNo, seen));
  }
  return dream;
}

function fitnessFromSchema(body, lineNo) {
  const fitness = { Clean: [], Clone: [], Mutation: [] };
  let phase = null;
  let streams = new Set();
  let fors = [];
  for (const part of body.split(";")) {
    const item = part.trim();
    if (item === "") continue;
    if (item === "Clean" || item === "Clone" || item === "Mutation") {
      if (fors.length) throw new CellError(`riga ${lineNo}: FOR senza NEXT: ${fors[0].name}`);
      phase = item;
      streams = new Set();
      fors = [];
      continue;
    }
    if (!phase) throw new CellError(`riga ${lineNo}: attesa una fase`);
    if (isFitnessRule(item)) fitness[phase].push(item);
    else pushOpcode(item, lineNo, fitness[phase], streams, fors, { dream: false });
  }
  if (fors.length) throw new CellError(`riga ${lineNo}: FOR senza NEXT: ${fors[0].name}`);
  return fitness;
}

export function parseCellInit(line, lineNo, readData) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("[")) return null;
  const head = new RegExp(`^\\[(${CELL_NAME})\\]\\s*(?:=\\s*)?\\(\\s*`).exec(trimmed);
  if (!head) return null;
  const rest = trimmed.slice(head[0].length).trim();
  if (!rest.startsWith("{")) return null;
  if (!rest.endsWith(")")) throw new CellError(`riga ${lineNo}: schema non chiuso`);
  const body = rest.slice(0, -1).trim();
  const areas = {};
  const area = /\{(Dream|Fitness|Kernel|Device):\s*((?:'[^']*'|[^}'])*)\}/g;
  let match;
  let cursor = 0;
  while ((match = area.exec(body))) {
    if (body.slice(cursor, match.index).trim() !== "") throw new CellError(`riga ${lineNo}: area non ammessa`);
    if (match[1] === "Kernel") {
      (areas.Kernel ??= []).push(match[2]);
      cursor = area.lastIndex;
      continue;
    }
    if (areas[match[1]]) throw new CellError(`riga ${lineNo}: area già presente: ${match[1]}`);
    areas[match[1]] = match[2];
    cursor = area.lastIndex;
  }
  if (body.slice(cursor).trim() !== "") throw new CellError(`riga ${lineNo}: area non ammessa`);
  const device = areas.Device?.trim().replace(/;$/, "").trim();
  if (areas.Device !== undefined && !/^[A-Z][A-Z0-9_]{0,62}$/.test(device)) {
    throw new CellError("riga " + lineNo + ": tipo Device non ammesso");
  }
  if (!areas.Kernel && !device) throw new CellError(`riga ${lineNo}: kernel vuoto`);
  const name = head[1];
  if (!NAME.test(name)) throw new CellError(`riga ${lineNo}: nome di cellula non ammesso: ${name}`);
  const code = areas.Kernel?.flatMap((kernel, index) => [
    ...(index ? ["BEGIN KERNEL"] : []), ...kernelFromSchema(kernel, lineNo),
  ]) ?? [];
  const dream = areas.Dream === undefined ? null : dreamFromSchema(areas.Dream, lineNo, readData);
  return {
    name,
    meta: device ? ["device " + device] : [],
    opcode: bindDreamLabels(code, new Map(), dream?.map(row => row.input)),
    dream,
    fitness: areas.Fitness === undefined ? null : fitnessFromSchema(areas.Fitness, lineNo),
  };
}

function entryName(part, known, lineNo, createString, requireCell) {
  const external = NAMED_FORM.exec(part);
  if (external && requireCell) {
    requireCell(external[1], lineNo);
    return external[1];
  }
  const label = new RegExp(`^\\[(${LABEL_NAME})\\]$`).exec(part);
  if (label) {
    if (!known.has(label[1])) requireCell?.(label[1], lineNo, "tissue");
    if (!known.has(label[1])) throw new CellError(`riga ${lineNo}: etichetta non dichiarata: ${label[1]}`);
    return label[1];
  }
  const text = /^\('([^']*)'\)$/.exec(part);
  if (text && [...text[1]].length > 1 && createString) return createString(text[1]).name;
  return null;
}

function splitEntry(text, separator) {
  const parts = [];
  let start = 0;
  for (const token of text.matchAll(/'[^']*'|[=,]/g)) {
    if (token[0] !== separator) continue;
    parts.push(text.slice(start, token.index));
    start = token.index + 1;
  }
  parts.push(text.slice(start));
  return parts;
}

export function parseEntry(line, lineNo, known, createString, requireCell) {
  const trimmed = line.trim();
  if (!/^=\s*[[(]/.test(trimmed)) return null;
  const groups = splitEntry(trimmed, "=").map((part) => part.trim()).filter(Boolean);
  if (!groups.length) return null;
  const names = groups.map((group) => splitEntry(group, ",").map((part) => part.trim()).map((part) => {
    const name = entryName(part, known, lineNo, createString, requireCell);
    if (!name) throw new CellError(`riga ${lineNo}: invio non ammesso: ${trimmed}`);
    return name;
  }));
  return names;
}

// Factor a shared endpoint out of parallel paths before assigning positions.
// (2..+,3..+) becomes (2,3)..+ so the receiver owns one FIFO and one exit.
function sharedEndpoint(order, sign, invalid) {
  const suffix = ".." + sign;
  const stack = [];
  for (let i = 0; i < order.length; i++) {
    if (order[i] === "(") stack.push({start:i, cuts:[i]});
    else if (order[i] === "," && stack.length) stack.at(-1).cuts.push(i);
    else if (order[i] === ")") {
      const group = stack.pop();
      if (!group) invalid();
      const {start, cuts} = group;
      const branches = cuts.map((cut, j) => order.slice(cut + 1, cuts[j + 1] ?? i));
      const shared = branches.filter(path => path.endsWith(suffix));
      if (shared.length < 2) continue;
      const sources = shared.map(path => path.slice(0, -suffix.length));
      const joint = "(" + sources.join(",") + ")" + suffix;
      const paths = branches.filter(path => !path.endsWith(suffix));
      paths.splice(branches.indexOf(shared[0]), 0, joint);
      const replacement = paths.length === 1 ? joint : "(" + paths.join(",") + ")";
      return order.slice(0, start) + replacement + order.slice(i + 1);
    }
  }
  invalid();
}

// In a linear sequence the insertion changes collection positions. Keep the
// original numbering for subsequent source edits and emit end-relative anchors
// for the suffix. The runtime expands the gap through the inserted members.
function editSequence(tissue, ordering, operator, ref, ensureMember, layouts) {
  const {opcode, name} = tissue;
  const tokens = ordering.split("..");
  const at = tokens.findIndex(token => token === "+" || token === "-");
  const linear = /^(?:n(?:-\d+)?|\d+)$/;
  if (at < 1 || at === tokens.length - 1 || !tokens.every((t,i) => i === at || linear.test(t))) return false;
  const remove = operator.includes("-");
  const invalid = () => { throw new CellError("Innesto incompatibile per " + name); };
  if (tokens[at] !== (remove ? "-" : "+")) invalid();
  const layout = layouts.get(tissue) ?? {
    length:opcode.length - 1, order:opcode[0].slice(1,-1), gaps:new Map(),
  };
  const {length, order, gaps} = layout;
  const position = token => token.startsWith("n") ? length - Number(token.slice(2)) : Number(token);
  const path = order.split("..");
  if (path.length < 2 || !path.every(token => linear.test(token))) return false;
  const original = path.map(position);
  const requested = tokens.filter((_,i) => i !== at).map(position);
  const step = Math.sign(original.at(-1) - original[0]);
  // Equivalent compact and expanded ranges describe the same path.
  if (original[0] !== requested[0] || original.at(-1) !== requested.at(-1) ||
      !step || [original, requested].some(list => list.some((p,i) =>
        p < 1 || p > length || (i && Math.sign(p - list[i-1]) !== step)))) invalid();
  const before = requested[at-1], after = requested[at];
  if (after - before !== step) invalid();
  const gap = Math.min(before, after);
  const count = gaps.get(gap) ?? 0;
  let start = gap + 1;
  for (const [other,size] of gaps) if (other < gap) start += size;
  const pos = opcode.indexOf(ref, 1);
  if (remove) {
    if (pos < start || pos >= start + count) return true;
    opcode.splice(pos, 1);
    if (count === 1) gaps.delete(gap);
    else gaps.set(gap, count - 1);
  } else {
    if (pos > 0) return true;
    ensureMember();
    const first = (operator === "+>") === (step > 0);
    opcode.splice(first ? start : start + count, 0, ref);
    gaps.set(gap, count + 1);
  }
  if (gaps.size) layouts.set(tissue, layout);
  else layouts.delete(tissue);
  const anchors = new Set([...original,...requested]);
  for (const key of gaps.keys()) { anchors.add(key); anchors.add(key + 1); }
  // An ordinary append may have extended the tail between two slot edits.
  const end = opcode.length - 1 - [...gaps.values()].reduce((sum, size) => sum + size, 0);
  const extended = end > length && original.includes(length);
  if (extended) anchors.add(end);
  const render = p => {
    let index = p;
    for (const [key,size] of gaps) if (key < p) index += size;
    if (index === p) return String(p);
    const offset = opcode.length - 1 - index;
    return offset ? "n-" + offset : "n";
  };
  const updated = gaps.size || extended ? [...anchors].sort((a,b) => step * (a-b)).map(render).join("..") : order;
  opcode[0] = "(" + updated + ")";
  return true;
}

// The signed slot is a local list. Its positions form a contiguous suffix
// of the collection, but the list can appear anywhere in a parallel group.
function editSlot(tissue, ordering, operator, ref, ensureMember) {
  const marker = /(?<=[(,.])([+-])(?=[),.])/g;
  let slots = [...ordering.matchAll(marker)];
  if (!slots.length) return false;
  const {opcode, name} = tissue;
  const remove = operator.includes("-");
  const invalid = () => { throw new CellError("Innesto incompatibile per " + name); };
  const sign = remove ? "-" : "+";
  if (slots.some(slot => slot[1] !== sign)) invalid();
  const original = slots.length > 1 ? ordering.replace(/\.\.[+-](?=[,)])/g, "") : null;
  while (slots.length > 1) {
    ordering = sharedEndpoint(ordering, sign, invalid);
    slots = [...ordering.matchAll(marker)];
  }
  const at = slots[0].index;
  const left = ordering.slice(0, at), right = ordering.slice(at + 1);
  const independent = left.endsWith("),") && right.startsWith("..");
  const separator = independent || (!left.endsWith("..") && (left.endsWith(",") || right.startsWith(","))) ? "," : "..";
  const base = original ?? (left.endsWith(separator) ? left.slice(0, -separator.length) + right
    : left + right.slice(separator.length));
  const current = opcode[0].slice(1, -1);
  const relative = /n(?:-(\d+))?/g;
  const join = independent ? ".." : separator;
  const count = current.split(join).length - base.split(join).length + (independent && current !== base ? 1 : 0);
  const first = opcode.length - count;
  function render(size) {
    if (!size) return base;
    const anchor = part => part.replace(relative, (_, offset) => "n-" + (Number(offset ?? 0) + size));
    // A group boundary prevents range expansion through unrelated positions.
    const indices = Array.from({length:size}, (_, i) => join === ".." ? "(" + (first + i) + ")" : first + i);
    return anchor(left) + indices.join(join) + anchor(right);
  }
  if (count < 0 || first < 1 || !ORDINATORE.test(base) || render(count) !== current) invalid();
  const pos = opcode.indexOf(ref, 1);
  if (remove ? pos < first : pos > 0) return true;
  const updated = render(count + (remove ? -1 : 1));
  if (!ORDINATORE.test(updated)) invalid();
  if (remove) {
    opcode.splice(pos, 1);
  } else {
    ensureMember();
    opcode.splice(operator === "+>" ? first : opcode.length, 0, ref);
  }
  opcode[0] = "(" + updated + ")";
  return true;
}

// Fixed final positions need an explicit continuation. Relative endpoints
// already follow the collection length when connect() resolves them.
function resizeTail(order, length, delta) {
  if (!length || order.includes("=")) return order;
  const end = /(?:\.\.|,)(\d+)$/.exec(order);
  if (!end || Number(end[1]) !== length) return order;
  const prefix = order.slice(0, end.index);
  if (/^\d+$/.test(prefix) && Number(prefix) < length) {
    return prefix + ".." + (length + delta);
  }
  if (delta > 0) return order + ".." + (length + delta);
  return end[0].startsWith("..") ? prefix : order;
}

function editMember(tissue, ordering, operator, ref, ensureMember, layouts) {
  const {opcode, name} = tissue;
  if (ordering && editSequence(tissue, ordering, operator, ref, ensureMember, layouts)) return;
  if (ordering && editSlot(tissue, ordering, operator, ref, ensureMember)) return;
  const current = opcode[0].slice(1, -1);
  if (ordering && ordering !== current) throw new CellError("Ordinatore incompatibile per " + name);
  const last = opcode.length - 1;
  if (operator.includes("-")) {
    const pos = opcode.lastIndexOf(ref);
    if (pos <= 0) return;
    if (!ordering && pos === last) opcode[0] = "(" + resizeTail(current, last, -1) + ")";
    opcode.splice(pos, 1);
    return;
  }
  ensureMember();
  if (ordering && operator === "+>") opcode.splice(1, 0, ref);
  else if (opcode.at(-1) !== ref) {
    if (!ordering) opcode[0] = "(" + resizeTail(current, last, 1) + ")";
    opcode.push(ref);
  }
}

export function parseChainLabel(line, lineNo, knownNames, requireCell) {
  if (!line.startsWith("[")) return null;
  const local = "\\[(" + LABEL_NAME + ")\\]";
  const file = "\\((" + CELL_NAME + ")\\)";
  const member = "(?:" + local + "|" + file + "|\\((-?\\d+)\\))";
  const priority = "(?:>\\+|\\+>|>-|->)";
  const separator = "(?:,|" + priority + ")?";
  const match = new RegExp(
    "^\\[(" + LABEL_NAME + ")\\]\\s*\\\\?\\((" + ORDINATORE_SRC + ")\\)\\s*=\\s*("
    + member + "(?:\\s*" + separator + "\\s*" + member + ")*)\\s*=?\\s*$",
  ).exec(line);
  if (!match) return null;
  const [, name, ordinatore, members] = match;
  if (!ORDINATORE.test(ordinatore)) throw new CellError("riga " + lineNo + ": ordinatore non ammesso: " + ordinatore);
  const cells = [];
  for (const [, operator, declared, external, literal] of members.matchAll(new RegExp("(" + priority + ")?\\s*" + member, "g"))) {
    const cell = declared ?? external ?? holderName("number", literal);
    if (operator === ">-" || operator === "->") {
      const index = cells.lastIndexOf(cell);
      if (index >= 0) cells.splice(index, 1);
      continue;
    }
    if (literal === undefined && !knownNames.has(cell)) requireCell?.(cell, lineNo, declared ? "tissue" : "member");
    if (literal === undefined && !knownNames.has(cell)) throw new CellError("riga " + lineNo + ": cellula non creata: " + cell);
    if (operator === "+>") cells.unshift(cell);
    else if (operator !== ">+" || cells.at(-1) !== cell) cells.push(cell);
  }
  const meta = [];
  const seenRefs = new Set();
  for (const cell of cells) {
    if (seenRefs.has(cell)) continue;
    seenRefs.add(cell);
    meta.push(`input ${cell}`);
  }
  return {
    name,
    meta,
    opcode: [`(${ordinatore})`, ...cells.map((cell) => `=(${cell})`)],
    dream: null,
    fitness: null,
  };
}

export function parseLabel(line, lineNo) {
  if (!line.startsWith("[")) return null;
  const literal = new RegExp("^\\[(" + LABEL_NAME + ")\\]\\s*=\\s*\\('([^']*)'\\)\\s*$").exec(line);
  if (literal) {
    const symbols = [...literal[2]];
    return stringTissue(literal[1], symbols);
  }
  const sequence = new RegExp(
    "^\\[(" + LABEL_NAME + ")\\]\\(1\\.\\.n\\)\\s*=\\s*(\\('[^']*'\\)(?:\\s*,\\s*\\('[^']*'\\))*)\\s*$",
  ).exec(line);
  if (sequence) {
    const symbols = [...sequence[2].matchAll(/\('([^']*)'\)/g)].map((item) => item[1]);
    if (symbols.some((symbol) => [...symbol].length !== 1)) {
      throw new CellError("riga " + lineNo + ": il tessuto richiede un simbolo per posto");
    }
    return stringTissue(sequence[1], symbols);
  }
  const ordered = new RegExp(
    `^\\[(${LABEL_NAME})\\]\\(1\\.\\.n\\)((?:\\s*=\\s*\\('[^']*'\\))*)\\s*=\\s*$`,
  ).exec(line);
  const bare = new RegExp(
    `^\\[(${LABEL_NAME})\\]((?:\\s*=\\s*\\('[^']*'\\))*)\\s*=\\s*$`,
  ).exec(line);
  if (!ordered && !bare) throw new CellError(`riga ${lineNo}: etichetta non ammessa: ${line}`);
  if (!ordered) {
    throw new CellError(`riga ${lineNo}: senza (1..n) i segnali del tessuto non hanno un ordinamento`);
  }
  const chars = [...ordered[2].matchAll(/\('([^']*)'\)/g)].map((item) => item[1]);
  if (!chars.length) throw new CellError(`riga ${lineNo}: etichetta senza caratteri`);
  return stringTissue(ordered[1], chars);
}

export function parseForm(line) {
  const number = /^\((-?\d+)\)$/.exec(line);
  if (number) return { kind: "number", value: number[1] };
  const quoted = /^\('([^']*)'\)$/.exec(line);
  if (!quoted) return null;
  if ([...quoted[1]].length === 1) return { kind: "char", value: quoted[1] };
  return { kind: "string", value: quoted[1] };
}

export function holderName(kind, value) {
  if (kind === "number") {
    const body = value.startsWith("-") ? `M${value.slice(1)}` : value;
    return `cellulaNumero${body}`;
  }
  if (kind === "char") {
    const body = /^[A-Z]$/.test(value) ? "_" + value : /^[a-z0-9]$/.test(value) ? value : String(value.codePointAt(0));
    return `cellulaCarattere${body}`;
  }
  throw new CellError("tipo di costante sconosciuto: " + kind);
}

function leafCell(kind, value) {
  const name = holderName(kind, value);
  if (!NAME.test(name)) throw new CellError(`nome di cellula non ammesso: ${name}`);
  return {
    name,
    meta: [],
    opcode: [kind === "char" ? `('${value}')` : `RILASCIO ${value}`],
    dream: null,
    fitness: null,
  };
}

function stringTissue(name, chars) {
  const meta = [];
  const seenRefs = new Set();
  for (const char of chars) {
    const ref = holderName("char", char);
    if (seenRefs.has(ref)) continue;
    seenRefs.add(ref);
    meta.push(`input ${ref}`);
  }
  return {
    name,
    meta,
    opcode: ["(1..n)", ...chars.map((char) => `=('${char}')`)],
    dream: null,
    fitness: null,
  };
}

export function symbolSequence(opcode) {
  if (opcode[0] !== "(1..n)" || opcode.length < 2) return null;
  const symbols = opcode.slice(1).map((line) => parseForm(line.slice(1)));
  if (!symbols.every((symbol, index) => opcode[index + 1].startsWith("=") && symbol?.kind === "char")) return null;
  return symbols.map((symbol) => symbol.value);
}

function formsIn(line) {
  const forms = [];
  if (line.startsWith("RILASCIO ")) return forms;
  line = line.replace(/\b([A-Z][A-Z0-9]*)\((-?\d+|'[^']*')\)/g,
    (text,name) => domains.includes(name) ? "" : text);
  for (const match of line.matchAll(/\((-?\d+)\)/g)) {
    if (match[0] === "(1..n)") continue;
    forms.push({ kind: "number", value: match[1] });
  }
  for (const match of line.matchAll(/\('([^']*)'\)/g)) {
    const chars = [...match[1]];
    if (chars.length === 1) forms.push({ kind: "char", value: match[1] });
    else forms.push({ kind: "string", value: match[1] });
  }
  return forms;
}

function pushOpcode(line, lineNo, opcode, streams, fors, state) {
  const op = parseOpcode(line);
  if (!op || op.op === "device" || op.op === "send-device") throw new CellError(`riga ${lineNo}: istruzione non ammessa: ${line}`);
  if (op.op === "add-dream") {
    if (state.dream) throw new CellError(`riga ${lineNo}: dream già presente`);
    state.dream = true;
  }
  if (op.table && !hasTable(op.table)) throw new CellError("riga " + lineNo + ": tabella sconosciuta: " + op.table);
  if (op.function === "READ INPUT" || op.function === "LOOKUP") streams.add(op.target);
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
  if (op.arithmetic || op.function === "ACTION") {
    for (const [,name] of line.matchAll(/'[^']*'|(?:^|[\s,(])@(\w+)/g)) {
      if (name && !streams.has(name)) throw new CellError("riga " + lineNo + ": registro sconosciuto: @" + name);
    }
  }
  opcode.push(op.canonical ?? line);
}

function readCellModule(name, directories) {
  for (const directory of directories) {
    const fileName = directory === PROJECT_LIBRARIES[0] ? STANDARD_ENDPOINT_FILES.get(name) ?? name : name;
    for (const stem of new Set([fileName, name.toLowerCase()])) {
      const file = path.join(directory, stem + ".cell");
      try {
        return { file: fs.realpathSync(file), source: fs.readFileSync(file, "utf8") };
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  }
  return null;
}

// The historical IR has a single namespace. Give a named cell a private
// internal key only when a tissue in this source uses the same spelling.
function schemaLines(source) {
  const lines = source.split(/\r?\n/);
  const named = new RegExp("^(" + CELL_NAME + ")\\s*=\\s*\\(\\s*(?=\\{|$)");
  const names = new Set(lines.map(line => named.exec(line.trim())?.[1]).filter(Boolean));
  if (!names.size) return lines;
  const aliases = new Map();
  let next = 0;
  for (const line of lines) {
    const name = /^\[([\w+-]+)\]\s*(?:\(|=)/.exec(line.trim())?.[1];
    if (!names.has(name) || aliases.has(name)) continue;
    let key;
    do { key = "_member" + ++next; } while (source.includes(key));
    aliases.set(name, key);
  }
  return lines.map(line => {
    const text = line.trim();
    const init = named.exec(text);
    if (init) return "[" + (aliases.get(init[1]) ?? init[1]) + "](" + text.slice(init[0].length);
    if (!aliases.size || !/^[=(\[]/.test(text) || text.includes("{")) return line;
    return line.replace(/'[^']*'|\(([\w+-]+)\)/g, (original, name) =>
      aliases.has(name) ? "(" + aliases.get(name) + ")" : original);
  });
}

export function compileSource(source, { sourcePath, localFiles, modules = new Map(), loading = new Set(), space = indices(), requested } = {}) {
  const lines = schemaLines(source);
  const cells = [];
  const seen = new Set();
  const { constants, register, anonymousName, resolve } = bindings(lines, space, requested);
  const routes = [];
  const templates = new Map();
  const sequenceLayouts = new Map();
  const localDirectory = sourcePath && path.dirname(path.resolve(sourcePath));

  // Resolve only adjacent JSON assets, never paths supplied by a running Kernel.
  function readData(name) {
    if (localFiles?.has(name)) return localFiles.get(name);
    if (!localDirectory) return;
    const file = path.join(localDirectory,name);
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) return;
    return fs.readFileSync(file,"utf8");
  }

  function systemDefinition(name) {
    const system = path.join(PROJECT_LIBRARIES[1], "system.cell");
    if (loading.has(system) || sourcePath === system) return;
    if (!modules.has(system)) {
      loading.add(system);
      try {
        const definitions = compileSource(fs.readFileSync(system, "utf8"), {
          sourcePath:system, modules, loading,
        });
        if (definitions.entry || definitions.routes || definitions.some(c => c.tissueIndex != null))
          throw new CellError("system.cell richiede definizioni di cellule indipendenti");
        modules.set(system, definitions);
      } finally { loading.delete(system); }
    }
    return modules.get(system).find(record => record.name === name);
  }

  function requireCell(name, lineNo, kind = "tissue") {
    if (seen.has(name)) return;
    let module;
    if (!/^\d+$/.test(name)) {
      if (localFiles) {
        const key = [name,name.toLowerCase()].map(stem => stem + ".cell").find(file => localFiles.has(file));
        if (key) module = {file:"local:" + key, source:localFiles.get(key), local:true};
      }
      if (!module && localDirectory) module = readCellModule(name, [localDirectory]);
      if (!module) {
        const standard = systemDefinition(name);
        if (standard) {
          seen.add(name);
          cells.push(standard);
          return;
        }
        module = readCellModule(name, PROJECT_LIBRARIES);
      }
    }
    if (!module) {
      // An explicit member already has a containing tissue. At a free
      // boundary, allocate a one-place tissue just as for a device template.
      const empty = {name, cellIndex:String(space.nextCellIndex++), meta:["implicit"], opcode:[], dream:null, fitness:null};
      if (kind === "member") {
        cells.push(empty);
      } else {
        let member;
        do { member = "cell" + space.nextCell++; }
        while (seen.has(member) || name === member || lines.some(line => line.includes("[" + member + "]")));
        const tissue = {name, meta:["input " + member], opcode:["(1..n)", "=(" + member + ")"], dream:null, fitness:null};
        register(tissue);
        templates.set(name, empty);
        cells.push(tissue, {...empty, name:member});
        seen.add(member);
      }
      seen.add(name);
      return;
    }
    if (loading.has(module.file)) throw new CellError("riferimento circolare al file " + name + ".cell");
    let records = modules.get(module.file);
    if (!records) {
      loading.add(module.file);
      try {
        records = compileSource(module.source, {
          sourcePath: module.local ? undefined : module.file, localFiles:module.local ? localFiles : undefined, modules, loading, space,
          requested: constants.has(name) ? {name, index:constants.get(name)} : undefined,
        });
        if (records.entry) throw new CellError("un file di cellula importato non può inviare lo stimolo iniziale");
        modules.set(module.file, records);
      } catch (error) {
        throw new CellError(name + ".cell: " + error.message);
      } finally {
        loading.delete(module.file);
      }
    }
    if (!records.some((record) => record.name === name)) {
      throw new CellError("il file " + name + ".cell non definisce " + name);
    }
    for (const record of records) {
      if (seen.has(record.name)) {
        if (cells.includes(record)) continue;
        throw new CellError("riga " + lineNo + ": cellula già dichiarata: " + record.name);
      }
      seen.add(record.name);
      cells.push(record);
    }
    for (const [name, template] of records.templates ?? []) templates.set(name, template);
    for (const route of records.routes ?? []) {
      if (!routes.includes(route)) routes.push(route);
    }
  }

  function createString(value) {
    const cell = stringTissue(anonymousName(), [...value]);
    seen.add(cell.name);
    register(cell);
    cells.push(cell);
    return cell;
  }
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
    let rawLine = lines[i].trim();
    const lineNo = i + 1;
    if (rawLine.startsWith("[") && (rawLine.includes("{") || rawLine.endsWith("(")) && !rawLine.endsWith(")")) {
      const parts = [rawLine];
      while (i + 1 < lines.length) {
        i += 1;
        const more = lines[i].trim();
        if (more === "" || more.startsWith("'")) continue;
        parts.push(more);
        if (/\}\s*\)$/.test(parts.join(" "))) break;
      }
      rawLine = parts.join(" ");
      if (!rawLine.endsWith(")")) throw new CellError(`riga ${lineNo}: schema non chiuso`);
    }
    const initial = initialCell.exec(rawLine);
    if (initial) {
      const [, name, digits] = initial;
      if (seen.has(name)) throw new CellError("riga " + lineNo + ": cellula già dichiarata: " + name);
      seen.add(name);
      cells.push({name, meta:[], opcode:["OUTPUT = " + digits,"SLEEP"], dream:null, fitness:null});
      i++;
      skipBlanks();
      continue;
    }
    if (rawLine.includes("{Kernel:") || rawLine.includes("{Dream:")) rawLine = encodeMessages(rawLine, lineNo);
    rawLine = resolve(rawLine);
    const init = parseCellInit(rawLine, lineNo, readData);
    if (init) {
      if (seen.has(init.name)) throw new CellError(`riga ${lineNo}: cellula già dichiarata: ${init.name}`);
      seen.add(init.name);
      cells.push(init);
      i += 1;
      skipBlanks();
      continue;
    }
    // Resolve logical positions before connect() applies the ordinatore once.
    const edit = /^\[([\w+-]+)\]\s*(?:\\?\(([\w.,=()+-]+)\))?\s*=\s*(>\+|\+>|>-|->)\s*\(([\w+-]+)\)$/.exec(rawLine);
    const nestedEdit = /^\[([\w+-]+)\]\s*(?:\\?\(([\w.,=()+-]+)\))?\s*=\s*(>\+|\+>|>-|->)\s*\[([\w+-]+)\]$/.exec(rawLine);
    const selected=/=>-\(([\w+-]+)\)\s*\[/.exec(rawLine);
    const conversion = BUILD_LINK.exec(selected ? rawLine.replace("=>-("+selected[1]+")","=>-()") : rawLine);
    if (conversion) {
      const [,label,member,filter,syntax,to,target] = conversion;
      const from = label ?? member;
      const transfer = syntax.endsWith("=>");
      if (from===to || filter===to || filter===from || target===to || (transfer && (filter || target)))
        throw new CellError("riga "+lineNo+": conversione non valida");
      if (!seen.has(from)) requireCell(from,lineNo,member?"member":"tissue");
      for (const name of [filter,target].filter(Boolean)) if (!seen.has(name)) requireCell(name,lineNo);
      if (!seen.has(to)) {
        if (transfer) requireCell(to,lineNo);
        else {
          const tissue={name:to,meta:[],opcode:["(1..n)"],dream:null,fitness:null};
          register(tissue);
          seen.add(to);
          cells.push(tissue);
        }
      }
      const destination=cells.find(c=>c.name===to);
      if (!transfer && parseOpcode(destination.opcode[0] ?? "")?.op!=="ordering")
        throw new CellError("riga "+lineNo+": la destinazione richiede una trama");
      routes.push({from,to,filter,target,selected:selected?.[1],conversion:syntax.replace(/\s/g,"")});
      i++;
      skipBlanks();
      continue;
    }
    const removeDefault=/^\[([\w+-]+)\]\s*=(>-|->)\(\)$/.exec(rawLine);
    if (edit || nestedEdit || removeDefault) {
      const [, name, ordering, operator, member] = edit ?? nestedEdit ?? [null,removeDefault[1],null,removeDefault[2]];
      let tissue = cells.find(c => c.name === name);
      if (!tissue) {
        if (!parseOpcode("(" + (ordering ?? "1..n") + ")")) throw new CellError("Ordinatore non valido");
        tissue = { name, meta: [], opcode: ["(" + (ordering ?? "1..n") + ")"], dream: null, fitness: null };
        cells.push(tissue);
        seen.add(name);
        register(tissue);
      }
      if (parseOpcode(tissue.opcode[0])?.op !== "ordering") {
        throw new CellError("Ordinatore incompatibile per " + name);
      }
      const ref = "=(" + member + ")";
      const ensureMember = () => {
        if (name===member) throw new CellError("riga "+lineNo+": appartenenza circolare");
        if (!seen.has(member)) requireCell(member,lineNo,nestedEdit?"tissue":"member");
      };
      if (tissue.growth) {
        if (ordering && ordering!==tissue.opcode[0].slice(1,-1))
          throw new CellError("Ordinatore incompatibile per "+name);
        const pos=tissue.opcode.indexOf(ref,1)-1;
        if (operator.includes("-")) {
          const index=removePlace(tissue.growth,member ? pos : undefined,operator==="->");
          if (index>=0) tissue.opcode.splice(index+1,1);
        } else if (pos<0) {
          ensureMember();
          const index=insertPlace(tissue.growth,operator==="+>");
          tissue.opcode.splice(index+1,0,ref);
        }
      } else if (removeDefault) {
        if (!["(1..n)","(n)"].includes(tissue.opcode[0]))
          throw new CellError("riga "+lineNo+": punto di crescita assente");
        if (tissue.opcode.length>1) tissue.opcode.splice(operator==="->"?1:-1,1);
      } else if (!nestedEdit || operator.includes("-") || !tissue.opcode.includes(ref))
        editMember(tissue, ordering, operator, ref, ensureMember, sequenceLayouts);
      tissue.meta = [...new Set(tissue.opcode.slice(1).map(item => "input " + item.slice(2, -1)))];
      i++;
      skipBlanks();
      continue;
    }
    const clone = CLONE_LINK.exec(rawLine);
    if (clone) {
      const [, original, target] = clone;
      if (!templates.has(original) && !seen.has(original)) requireCell(original, lineNo, "member");
      const template = templates.get(original) ?? cells.find((cell) => cell.name === original);
      if (!template || template.opcode.some((line) => parseOpcode(line)?.op === "ordering")) {
        throw new CellError("riga " + lineNo + ": attesa una cellula dichiarata: " + original);
      }
      let tissue = cells.find((cell) => cell.name === target && cell !== template);
      if (!tissue) {
        tissue = { name: target, meta: [], opcode: ["(1..n)"], dream: null, fitness: null };
        cells.push(tissue);
        seen.add(target);
        register(tissue);
      }
      if (tissue.opcode[0] !== "(1..n)") throw new CellError("riga " + lineNo + ": =>+ richiede un tessuto (1..n)");
      if (original === target) {
        templates.set(original, template);
        const index = cells.indexOf(template);
        if (index >= 0) cells.splice(index, 1);
      }
      const base = /^\d+$/.test(target) ? "T" + target : target;
      const name = base.slice(0, 15) + "-" + tissue.opcode.length;
      if (seen.has(name)) throw new CellError("riga " + lineNo + ": cellula gia dichiarata: " + name);
      const instance = structuredClone(template);
      delete instance.cellIndex;
      if (!instance.meta.some(line => line.startsWith("origin-cell "))) instance.meta.push("origin-cell " + original);
      cells.push({ ...instance, name });
      seen.add(name);
      tissue.meta.push("input " + name);
      tissue.opcode.push("=(" + name + ")");
      i += 1;
      skipBlanks();
      continue;
    }
    const reference = NAMED_FORM.exec(rawLine) ?? TISSUE_FORM.exec(rawLine);
    if (reference) {
      requireCell(reference[1], lineNo);
      i += 1;
      skipBlanks();
      continue;
    }
    // A bare passage [A] = [B] remains distinct from a list of members.
    const composition=rawLine.replace(/^(\[[\w+-]+\])(?=\s*=\s*(?:\([\w+-]+\)|\[[\w+-]+\]\s*,))/, "$1(1..n)");
    const chain = parseChainLabel(composition, lineNo, seen, requireCell);
    if (chain) {
      for (const [, value] of rawLine.matchAll(/\((-?\d+)\)/g)) {
        const leaf = leafCell("number", value);
        if (chain.opcode.includes("=(" + leaf.name + ")") && !seen.has(leaf.name)) {
          seen.add(leaf.name);
          cells.push(leaf);
        }
      }
      if (seen.has(chain.name)) throw new CellError(`riga ${lineNo}: cellula già dichiarata: ${chain.name}`);
      seen.add(chain.name);
      if (chain.opcode[0].includes("+")) chain.growth=growthLayout(chain.opcode[0].slice(1,-1),chain.opcode.length-1);
      register(chain);
      cells.push(chain);
      i += 1;
      skipBlanks();
      continue;
    }
    const form = parseForm(rawLine);
    if (form) {
      if (form.kind === "string") {
        createString(form.value);
      } else {
        const cell = leafCell(form.kind, form.value);
        if (seen.has(cell.name)) throw new CellError(`riga ${i + 1}: cellula già dichiarata: ${cell.name}`);
        seen.add(cell.name);
        cells.push(cell);
      }
      i += 1;
      skipBlanks();
      continue;
    }
    const localReturn = RETURN_LINK.exec(rawLine);
    if (localReturn) {
      const name = localReturn[1];
      requireCell(name, lineNo);
      routes.push({feedback:true, from:name, to:name});
      i++;
      skipBlanks();
      continue;
    }
    const direct = DIRECT_LINK.exec(rawLine);
    if (direct) {
      const [,from,to] = direct;
      for (const name of [from,to]) if (!seen.has(name)) requireCell(name,lineNo);
      const repeat = Boolean(direct?.[3]);
      const deviceOf = (name) => {
        const cell = cells.find((record) => record.name === name);
        const endpoint = cell.opcode[0] === "(1..n)" && cell.opcode.length === 2
          ? cells.find((member) => member.name === parseOpcode(cell.opcode[1])?.name) : cell;
        return endpoint?.meta.find((line) => line.startsWith("device "))?.slice(7);
      };
      if (INPUT_DEVICES.has(deviceOf(to))) {
        throw new CellError("riga " + lineNo + ": sorgente o destinazione del collegamento non valida");
      }
      const onBoundary = name => cells.some(cell => cell.name === name && cell.tissueIndex != null);
      if (!deviceOf(from) && !deviceOf(to) && onBoundary(from) && onBoundary(to)) {
        routes.push({sequence:true, from, to});
        if (repeat) routes.push({feedback:true, from:to, to:from});
        i++;
        skipBlanks();
        continue;
      }
      const existing = routes.find(route=>!route.conversion && !route.feedback && !route.sequence && route.from===from && route.to===to);
      if (existing) {
        if (repeat) existing.repeat = true;
      } else {
        routes.push(repeat ? { from, to, repeat } : { from, to });
      }
      i += 1;
      skipBlanks();
      continue;
    }
    const implicitLoop = rawLine.startsWith("[") && /=\s*\.$/.test(rawLine);
    const label = implicitLoop ? null : parseLabel(rawLine, i + 1);
    if (label) {
      if (seen.has(label.name)) throw new CellError(`riga ${i + 1}: cellula già dichiarata: ${label.name}`);
      seen.add(label.name);
      register(label);
      cells.push(label);
      i += 1;
      skipBlanks();
      continue;
    }
    const returns = implicitLoop || (rawLine.startsWith("=") && /=\s*\.$/.test(rawLine));
    const chainText = (implicitLoop ? "= " : "") + (returns ? rawLine.replace(/=\s*\.$/, "") : rawLine);
    const entry = parseEntry(chainText, i + 1, seen, createString, requireCell);
    if (entry) {
      if (implicitLoop) routes.push({sequence:true, groups:entry});
      else {
        if (cells.entry) throw new CellError(`riga ${i + 1}: invio già scritto`);
        cells.entry = entry;
      }
      if (returns) {
        for (const from of entry.at(-1)) {
          for (const to of entry[0]) routes.push({feedback:true, from, to});
        }
      }
      i += 1;
      skipBlanks();
      continue;
    }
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
  const found = [];
  for (const cell of cells) {
    for (const line of [...cell.meta, ...cell.opcode]) {
      if (line.startsWith("(") && parseOpcode(line)?.op === "ordering") continue;
      if (cell.tissueIndex != null && /^=\(\d+\)$/.test(line)) continue;
      for (const form of formsIn(line)) found.push(form);
    }
  }
  for (const form of found) {
    const cell = form.kind === "string" ? createString(form.value) : leafCell(form.kind, form.value);
    if (seen.has(cell.name)) continue;
    seen.add(cell.name);
    cells.push(cell);
  }
  if (constants.size) cells.constants = constants;
  validateDevices(cells);
  // Cell names are case-sensitive even on case-insensitive file systems.
  const stems = new Map();
  for (const cell of cells) {
    const key = cell.name.toLowerCase();
    const previous = stems.get(key);
    if (previous) {
      for (const record of [previous, cell]) {
        record.buildName = record.name + "~" + Buffer.from(record.name).toString("hex");
      }
    } else stems.set(key, cell);
  }
  for (const route of routes) {
    if (!["=->()","=+>()"].includes(route.conversion)) continue;
    const tissue=cells.find(c=>c.name===route.to);
    if (tissue.growth) continue;
    const order={"(1..n)":"+..k","(n)":"+"}[tissue.opcode[0]];
    if (!order) throw new CellError("Punto di crescita assente: "+route.to);
    tissue.growth=growthLayout(order,0);
    for (let i=1;i<tissue.opcode.length;i++) insertPlace(tissue.growth);
  }
  if (routes.length) cells.routes = routes;
  if (templates.size) cells.templates = templates;
  return cells;
}

function dreamLine(item) {
  if (item.memoria && item.peso === "memoria") {
    const asset = item.asset ? item.asset + "@" : "";
    return item.input + " = JSON@" + asset + Buffer.from(JSON.stringify(item.output)).toString("base64url");
  }
  if (item.output === null) return `peso ${item.input} = opcode`;
  const input = /^-?\d+$/.test(String(item.input)) ? item.input : `'${item.input}'`;
  const literal=isStream(item.output) ? "'"+Object.values(item.output.data).map(c=>c.value).join("")+"'" : spelling(item.output);
  let line = `${input} = ${literal}`;
  if (anomalous(item.output)) line += " anomaly " + Buffer.from(JSON.stringify(item.output.anomaly)).toString("base64url");
  if (item.tempo != null) {
    line += ` tempo ${item.tempo} frequenza ${item.frequenza ?? 0}`;
    if (item.fissato) line += " fissato";
  }
  return line;
}

function validateDevices(cells) {
  const devices = new Map();
  const names = new Set(cells.map((cell) => cell.name));
  for (const cell of cells) {
    const declarations = cell.opcode.map(parseOpcode).filter((op) => op?.op === "device");
    if (declarations.length > 1) throw new CellError("più dispositivi in " + cell.name);
    const device = cell.meta.find((line) => line.startsWith("device "))?.slice(7) ?? declarations[0]?.type;
    if (device) devices.set(cell.name, device);
  }
  for (const cell of cells) {
    if (devices.get(cell.name) !== "AUDIO" && cell.opcode.some((line) => parseOpcode(line)?.op === "sound-input")) {
      throw new CellError("SOUND senza operando richiede un dispositivo AUDIO");
    }
    for (const line of cell.opcode) {
      const op = parseOpcode(line);
      if (op?.op !== "send-device") continue;
      if (OUTPUT_DEVICES.has(devices.get(cell.name))) throw new CellError("SEND in un dispositivo di uscita: " + cell.name);
      const endpoint = cells.find((record) => record.name === op.name);
      const member = endpoint?.opcode[0] === "(1..n)" && endpoint.opcode.length === 2 ? parseOpcode(endpoint.opcode[1])?.name : null;
      const target = devices.get(op.name) ?? devices.get(member);
      if (!names.has(op.name) || INPUT_DEVICES.has(target)) throw new CellError("destinazione SEND non valida: " + op.name);
      if (op.value === "OFF" && target !== "AUDIO") throw new CellError("OFF richiede un dispositivo AUDIO");
    }
  }
}

export function filesFor(cell) {
  const stem = cell.buildName ?? cell.name;
  const meta = cell.tissueIndex != null ? ["index " + cell.tissueIndex, ...cell.meta]
    : cell.cellIndex != null ? ["cell-index " + cell.cellIndex, ...cell.meta] : cell.meta;
  if (cell.growth) meta.push("growth "+JSON.stringify(cell.growth));
  const cellText = meta.length ? `${meta.join("\n")}\n` : "";
  const cexText = cell.opcode.length ? `${cell.opcode.join("\n")}\n` : "";
  const dreamText = cell.dream
    ? `DREAM\n${cell.dream.map(dreamLine).join("\n")}\n`
    : "";
  const fitnessText = cell.fitness
    ? `FITNESS\n${["Clean", "Clone", "Mutation"]
        .map((phase) => [phase, ...cell.fitness[phase]].join("\n"))
        .join("\n")}\n`
    : "";
  const cbkText = `CELL\n${cellText}CEX\n${cexText}${dreamText}${fitnessText}`;
  return {
    [`${stem}.CELL`]: cellText,
    [`${stem}.CEX`]: cexText,
    [`${stem}.CBK`]: cbkText,
  };
}
