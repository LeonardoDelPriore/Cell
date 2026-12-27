import { CellError } from "../src/cellc/error.mjs";
import { bitmapGlyph } from "../src/cellc/video.mjs";

// Only tables installed with the Machine are visible to LOOKUP.
const tables = new Map([
  ["BITMAP_FONT", symbol => {
    if (typeof symbol !== "string" || [...symbol].length !== 1)
      throw new CellError("LOOKUP BITMAP_FONT richiede un simbolo");
    return bitmapGlyph(symbol);
  }],
]);

export const hasTable = name => tables.has(name);
export function lookupTable(name,key) {
  const lookup = tables.get(name);
  if (!lookup) throw new CellError("Tabella sconosciuta: " + name);
  return lookup(key);
}
