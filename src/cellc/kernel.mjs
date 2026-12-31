import { CellError } from "./compile.mjs";
import { lookupTable } from "../../library/tables.mjs";
import {deviceSymbols} from "./device-text.mjs";
import { arithmetic, isStream, display, spelling } from "./numbers.mjs";

export const addValues = (a,b) => arithmetic("ADD",a,b);

export function readRegister(memory, name) {
  if (!memory.has(name)) throw new CellError("registro Kernel non inizializzato: " + name);
  return memory.get(name);
}

function resolveIndex(text, memory, identity) {
  if (!text || text.startsWith("'")) return text;
  return text.replace(/\[(\w+)\]/g, (_, label, offset) => {
    if (text.slice(0,offset).endsWith("TIME") || text.slice(0,offset).endsWith("MACHINE") || text.slice(0,offset).endsWith("FOR VALUE") || text[offset - 1] === "]" || (text.startsWith("ANOMALY(") && offset > text.lastIndexOf(")"))) return _;
    if (text.slice(0,offset).endsWith("DREAM") && !/^\d+$/.test(label)) {
      if (/^(INPUT|OUTPUT|SIGNAL|NULL|TRUE|FALSE|CELLID|PARENTID|KERNELID)$/.test(label)) return _;
      readRegister(memory,label);
      return "[@" + label + "]";
    }
    if (/(?:INPUT|OUTPUT|SIGNAL)(?:\([^)]+\))?$/.test(text.slice(0,offset))) {
      if (/^(INPUT|OUTPUT|SIGNAL|NULL|TRUE|FALSE|\d+)$/.test(label)) return _;
      return "[" + spelling(identity?.[label] ?? readRegister(memory,label)) + "]";
    }
    const key = /^\d+$/.test(label) ? label : identity?.[label] ?? readRegister(memory, label);
    if (text.slice(0,offset).endsWith("KERNEL")) return "[" + spelling(key) + "]";
    const raw = display(key);
    if (!/^\d+$/.test(String(raw))) throw new CellError("indice non numerico: " + label);
    const index = String(raw).replace(/^0+(?=\d)/, "");
    if (index === "0" && !text.slice(0,offset).endsWith("DREAM")) throw new CellError("i connettori partono da 1");
    return "[" + index + "]";
  });
}

function resolveGuard(guard,resolve) {
  if (!guard) return guard;
  if (guard.terms) return {...guard,terms:guard.terms.map(term=>resolveGuard(term,resolve))};
  return {...guard,left:resolve(guard.left),right:resolve(guard.right)};
}

export function* kernelSteps(code, memory, stimulus, trace, readInput = () => stimulus, identity, frame = {}) {
  const loops = frame.loops ??= [];
  frame.iterations ??= 0;
  function integer(token) {
    const raw = /^\((-?\d+)\)$/.exec(token)?.[1] ?? (/^-?\d+$/.test(token) ? token : display(readRegister(memory, token)));
    if (!/^-?\d+$/.test(String(raw))) throw new CellError("intero atteso: " + token);
    return BigInt(raw);
  }
  for (let pc = frame.pc ?? 0; pc < code.length; pc += 1) {
    frame.pc = pc + 1;
    const step = code[pc];
    if (step.function === "READ INPUT") {
      memory.set(step.target, readInput());
    } else if (step.op === "add-stream") {
      memory.set(step.name, "0");
    } else if (step.op === "assign") {
      memory.set(step.name, String(integer(step.source)));
    } else if (step.op === "mul") {
      const result = arithmetic("MUL",readRegister(memory,step.name),readRegister(memory,step.source));
      memory.set(step.name, result);
    } else if (step.op === "for") {
      const start = integer(step.start ?? "0");
      memory.set(step.name, String(start));
      if (start > integer(step.limit)) {
        pc = code.findIndex((item, index) => index > pc && item.op === "next" && item.name === step.name);
        if (pc < 0) throw new CellError("FOR senza NEXT");
      } else loops.push({ pc, limit: step.limit });
    } else if (step.op === "next") {
      if (++frame.iterations > 100000) throw new CellError("esecuzione troppo lunga");
      const loop = loops.at(-1);
      const next = integer(step.name) + 1n;
      memory.set(step.name, String(next));
      if (next <= integer(loop.limit)) pc = loop.pc;
      else loops.pop();
    } else if (step.arithmetic || (step.function === "ACTION" && (step.control || step.text.includes("[")))) {
      const resolve = text => resolveIndex(text, memory, identity);
      yield { ...step, target:resolve(step.target), operand:resolve(step.operand),
        addend:resolve(step.addend), ...(step.filter && {filter:{...step.filter,left:resolve(step.filter.left),right:resolve(step.filter.right)}}), guard:resolveGuard(step.guard,resolve) };
      continue;
    } else if (step.function === "ALLOC PIXELS") {
      memory.set(step.target, { type: "pixel-buffer", tiles: [] });
    } else if (step.function === "EACH") {
      const input = display(readRegister(memory, step.source));
      if (!isStream(input) && input != null && typeof input === "object") throw new CellError("EACH richiede un valore testuale o numerico");
      const symbols = isStream(input) ? deviceSymbols(input) : Array.from(String(input ?? ""));
      if (!symbols.length) {
        let depth = 1;
        while (depth && ++pc < code.length) {
          if (code[pc].function === "EACH") depth += 1;
          if (code[pc].function === "END EACH") depth -= 1;
        }
      } else {
        memory.set(step.target, symbols[0]);
        loops.push({ pc, target: step.target, symbols, index:0 });
      }
    } else if (step.function === "LOOKUP") {
      memory.set(step.target, lookupTable(step.table,readRegister(memory,step.source)));
    } else if (step.function === "APPEND") {
      const buffer = readRegister(memory, step.target);
      const glyph = readRegister(memory, step.source);
      if (buffer?.type !== "pixel-buffer" || !glyph?.pixels) throw new CellError("APPEND richiede un buffer di pixel e un glifo");
      buffer.tiles.push(glyph);
    } else if (step.function === "END EACH") {
      const loop = loops.at(-1);
      if (++loop.index >= loop.symbols.length) loops.pop();
      else {
        memory.set(loop.target, loop.symbols[loop.index]);
        pc = loop.pc;
      }
    } else {
      yield step;
      continue;
    }
    trace?.(step);
  }
}
