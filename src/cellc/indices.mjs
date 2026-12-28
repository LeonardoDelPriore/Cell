import { NAME } from "./names.mjs";
import { CellError } from "./compile.mjs";

const constant = new RegExp("^(" + NAME + ")\\s*=\\s*(\\d+)$");
export const initialCell = new RegExp("^(" + NAME + ")\\s*=\\s*\\((\\d+)\\)$");
const canonical = digits => digits.replace(/^0+(?=\d)/, "");

// Keep indices as canonical decimal strings, including in the compiled files.
// The display name is independent of the index assigned by the compiler.
export function indices() {
  return { next:0n, reserved:new Set(), names:new Map(), values:new Map(), anonymous:1n, nextCell:0n, nextCellIndex:0n };
}

export function bindings(lines, space, requested) {
  const constants = new Map();
  const declarations = new Set();
  let inSchema = false;
  let legacy = false;
  for (const [i, source] of lines.entries()) {
    const line = source.trim();
    if (!line || line.startsWith("'")) continue;
    if (line.startsWith("New Dynamic Cell ")) legacy = true;
    if (legacy) {
      if (line === "End Executable Code") legacy = false;
      continue;
    }
    if (inSchema) {
      if (line.endsWith(")")) inSchema = false;
      continue;
    }
    if (line.startsWith("[") && (line.includes("{") || line.endsWith("(")) && !line.endsWith(")")) inSchema = true;
    const match = constant.exec(line);
    if (match) {
      const [, name, digits] = match;
      if (constants.has(name)) throw new CellError("riga " + (i+1) + ": costante già definita: " + name);
      constants.set(name, canonical(digits));
      lines[i] = "";
    }
    const declaration = /^\[([\w+-]+)\]\s*(?:\\?\([\w.,=()\s+-]+\)\s*=|=\s*(?:\('|>\+|\+>|>-|->))/.exec(line)
      ?? /^\([\w+-]+\)\s*=>\+\s*\[([\w+-]+)\]$/.exec(line);
    if (declaration) declarations.add(declaration[1]);
  }
  if (requested) {
    const {name, index} = requested;
    if (constants.has(name) && constants.get(name) !== index)
      throw new CellError("indice incompatibile per " + name);
    constants.set(name, index);
    space.reserved.add(index);
  }
  for (const name of declarations) {
    if (/^\d+$/.test(name)) space.reserved.add(canonical(name));
    else if (constants.has(name)) space.reserved.add(constants.get(name));
  }

  function register(record) {
    const name = record.name;
    let index = constants.get(name) ?? (/^\d+$/.test(name) ? canonical(name) : undefined);
    if (index === undefined) {
      while (space.reserved.has(String(space.next))) space.next++;
      index = String(space.next++);
    }
    const previous = space.names.get(index);
    if (previous !== undefined && previous !== name)
      throw new CellError("indice di trama " + index + " già assegnato a " + previous);
    space.reserved.add(index);
    space.names.set(index, name);
    space.values.set(name, index);
    record.tissueIndex = index;
  }

  function anonymousName() {
    while (space.reserved.has(String(space.anonymous))) space.anonymous++;
    return String(space.anonymous++);
  }

  function value(name) {
    return constants.get(name) ?? space.values.get(name) ?? name;
  }

  function resolve(line) {
    // Keep a new definition's spelling for duplicate-definition diagnostics.
    // Edits, including those with an explicit ordering, use the existing tissue.
    const definition = /^\[[\w+-]+\]\s*(?:\\?\([\w.,=()\s+-]+\)\s*=\s*[\[(]|=\s*\(')/.test(line);
    // Never substitute inside a symbol, a string tissue or a quoted device value.
    return line.replace(/'[^']*'|[^']+/g, (part, offset) => {
      if (part.startsWith("'")) return part;
      return part
        .replace(/\b((?:INPUT|OUTPUT|SIGNAL|DREAM|KERNEL)(?:\([\w+-]+\))?)\[(\w+)\]/g,
          (_, target, key) => target + "[" + value(key) + "]")
        .replace(/(?<![\w)])\[([\w-]+)\]/g, (original, key, position) => {
          if (definition && offset + position === 0) return /^\d+$/.test(key) ? "[" + canonical(key) + "]" : original;
          const index = /^\d+$/.test(key) ? canonical(key) : constants.get(key);
          if (index === undefined) return original;
          return "[" + (space.names.get(index) ?? key.replace(/^0+(?=\d+$)/, "")) + "]";
        })
        .replace(/(\][ \t]*\\?\()([\w.,=()\s+-]+?)(\)\s*=)/g, (_, head, order, end) =>
          head + order.replace(/\s+/g, "").replace(/\w+/g, name => name === "n" || name === "k" ? name : value(name)) + end)
        .replace(/((?:OUTPUT(?:\[\w+\])?|DREAM\[\w+\])\s*=\s*|(?:==|!=|>=|<=|>|<)\s*|,\s*|\bDELAY\s+)(\w+)(?=\s*(?:[,;}:)]|AND\b|OR\b|$))/g,
          (_, prefix, name) => prefix + (constants.get(name) ?? name));
    });
  }
  return { constants, register, anonymousName, resolve };
}
