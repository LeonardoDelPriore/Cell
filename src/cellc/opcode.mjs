const NAME = "[A-Za-z_][A-Za-z0-9_]{0,19}";
const PLACE_SRC = "n-\\d+|n|\\d+|\\.";
export const ORDINATORE_SRC = `(?:${PLACE_SRC})(?:\\.\\.(?:${PLACE_SRC}))?`;
export const ORDINATORE = new RegExp(`^${ORDINATORE_SRC}$`);
const CONSTANT = "\\(-?\\d+\\)";
const VALUE = `${NAME}|-?\\d+|${CONSTANT}`;

const ADD_STREAM = new RegExp(`^ADD STREAM (${NAME})$`);
const LINE_INPUT = new RegExp(`^Line Input #1, (${NAME})$`);
const FOR_LOOP = new RegExp(`^FOR \\[(${NAME})\\], (?:(${VALUE}), )?(${VALUE})$`);
const GUI_PRINT = new RegExp(`^GUI_PRINT (${NAME})$`);
const NEXT = new RegExp(`^NEXT (${NAME})$`);
const ASSIGN = new RegExp(`^= (${NAME}), (${VALUE})$`);
const MUL = new RegExp(`^\\* (${NAME}), (${NAME})$`);

export function parseOpcode(line) {
  let match;
  if ((match = /^SOUND\s+(\d+(?:\.\d+)?)$/.exec(line))) return { op: "sound", hz: match[1] };
  if (line === "CLOSE") return { op: "close" };
  if ((match = /^DELAY\s+(\d+(?:\.\d+)?)$/.exec(line))) return { op: "delay", time: match[1] };
  if ((match = /^=\(([A-Za-z_][A-Za-z0-9_]*)\)$/.exec(line))) return { op: "send", name: match[1] };
  if ((match = /^RILASCIO (.*)$/.exec(line))) return { op: "release", value: match[1] };
  if (line.startsWith("(") && line.endsWith(")") && ORDINATORE.test(line.slice(1, -1))) return { op: "ordering" };
  if ((match = /^=\s*\('([^']*)'\)$/.exec(line))) return { op: "char", value: match[1] };
  if (line === "WRITE") return { op: "write" };
  if ((match = /^SCRIVI DREAM(?:\s+(-?\d+))?$/.exec(line))) {
    return match[1] === undefined ? { op: "write-dream" } : { op: "write-dream", value: match[1] };
  }
  if (line === "ADD DREAM") return { op: "add-dream" };
  if ((match = ADD_STREAM.exec(line))) return { op: "add-stream", name: match[1] };
  if ((match = LINE_INPUT.exec(line))) return { op: "line-input", name: match[1] };
  if (line === "Close #1") return { op: "close" };
  if ((match = FOR_LOOP.exec(line))) {
    return match[2] === undefined
      ? { op: "for", name: match[1], limit: match[3] }
      : { op: "for", name: match[1], start: match[2], limit: match[3] };
  }
  if ((match = GUI_PRINT.exec(line))) return { op: "print", name: match[1] };
  if ((match = NEXT.exec(line))) return { op: "next", name: match[1] };
  if ((match = ASSIGN.exec(line))) return { op: "assign", name: match[1], source: match[2] };
  if ((match = MUL.exec(line))) return { op: "mul", name: match[1], source: match[2] };
  return null;
}
