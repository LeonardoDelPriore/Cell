import { CellError } from "./compile.mjs";
import { bitmapGlyph } from "./video.mjs";

export function readRegister(memory, name) {
  if (!memory.has(name)) throw new CellError("registro Kernel non inizializzato: " + name);
  return memory.get(name);
}

function resolveIndex(text, memory) {
  if (!text || text.startsWith("'")) return text;
  return text.replace(/\[(\w+)\]/, (_, label) => {
    const raw = /^\d+$/.test(label) ? label : readRegister(memory, label);
    if (!/^\d+$/.test(String(raw))) throw new CellError("indice non numerico: " + label);
    const index = String(raw).replace(/^0+(?=\d)/, "");
    if (index === "0" && !text.startsWith("DREAM[")) throw new CellError("i connettori partono da 1");
    return "[" + index + "]";
  });
}

export function* kernelSteps(code, memory, stimulus, trace, readInput = () => stimulus) {
  const loops = [];
  let iterations = 0;
  function integer(token) {
    const raw = /^\((-?\d+)\)$/.exec(token)?.[1] ?? (/^-?\d+$/.test(token) ? token : readRegister(memory, token));
    if (!/^-?\d+$/.test(String(raw))) throw new CellError("intero atteso: " + token);
    return BigInt(raw);
  }
  for (let pc = 0; pc < code.length; pc += 1) {
    const step = code[pc];
    if (step.function === "READ INPUT") {
      memory.set(step.target, readInput());
    } else if (step.op === "add-stream") {
      memory.set(step.name, "0");
    } else if (step.op === "assign") {
      memory.set(step.name, String(integer(step.source)));
    } else if (step.op === "mul") {
      const result = String(integer(step.name) * integer(step.source));
      if (result.length > 10000) throw new CellError("risultato troppo grande");
      memory.set(step.name, result);
    } else if (step.op === "for") {
      const start = integer(step.start ?? "0");
      memory.set(step.name, String(start));
      if (start > integer(step.limit)) {
        pc = code.findIndex((item, index) => index > pc && item.op === "next" && item.name === step.name);
        if (pc < 0) throw new CellError("FOR senza NEXT");
      } else loops.push({ pc, limit: step.limit });
    } else if (step.op === "next") {
      if (++iterations > 100000) throw new CellError("esecuzione troppo lunga");
      const loop = loops.at(-1);
      const next = integer(step.name) + 1n;
      memory.set(step.name, String(next));
      if (next <= integer(loop.limit)) pc = loop.pc;
      else loops.pop();
    } else if (step.function === "ACTION" && step.text.includes("[")) {
      const resolve = text => resolveIndex(text, memory);
      yield { ...step, target:resolve(step.target), operand:resolve(step.operand),
        addend:resolve(step.addend), guard:step.guard && {
          ...step.guard, left:resolve(step.guard.left), right:resolve(step.guard.right),
        } };
      continue;
    } else if (step.function === "ALLOC PIXELS") {
      memory.set(step.target, { type: "pixel-buffer", tiles: [] });
    } else if (step.function === "EACH") {
      const input = readRegister(memory, step.source);
      if (input != null && typeof input === "object") throw new CellError("EACH richiede un valore testuale o numerico");
      const symbols = String(input ?? "")[Symbol.iterator]();
      const first = symbols.next();
      if (first.done) {
        let depth = 1;
        while (depth && ++pc < code.length) {
          if (code[pc].function === "EACH") depth += 1;
          if (code[pc].function === "END EACH") depth -= 1;
        }
      } else {
        memory.set(step.target, first.value);
        loops.push({ pc, target: step.target, symbols });
      }
    } else if (step.function === "LOOKUP") {
      const symbol = readRegister(memory, step.source);
      if (typeof symbol !== "string" || [...symbol].length !== 1) throw new CellError("LOOKUP BITMAP_FONT richiede un simbolo");
      memory.set(step.target, bitmapGlyph(symbol));
    } else if (step.function === "APPEND") {
      const buffer = readRegister(memory, step.target);
      const glyph = readRegister(memory, step.source);
      if (buffer?.type !== "pixel-buffer" || !glyph?.pixels) throw new CellError("APPEND richiede un buffer di pixel e un glifo");
      buffer.tiles.push(glyph);
    } else if (step.function === "END EACH") {
      const loop = loops.at(-1);
      const next = loop.symbols.next();
      if (next.done) loops.pop();
      else {
        memory.set(loop.target, next.value);
        pc = loop.pc;
      }
    } else {
      yield step;
      continue;
    }
    trace?.(step);
  }
}
