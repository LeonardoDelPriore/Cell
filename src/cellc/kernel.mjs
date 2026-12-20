import { CellError } from "./compile.mjs";
import { bitmapGlyph } from "./video.mjs";

export function readRegister(memory, name) {
  if (!memory.has(name)) throw new CellError("registro Kernel non inizializzato: " + name);
  return memory.get(name);
}

export function* kernelSteps(code, memory, stimulus, trace, readInput = () => stimulus) {
  const loops = [];
  for (let pc = 0; pc < code.length; pc += 1) {
    const step = code[pc];
    if (step.function === "READ INPUT") {
      memory.set(step.target, readInput());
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
