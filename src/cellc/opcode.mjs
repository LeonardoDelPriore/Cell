import { parseAction } from "./expressions.mjs";

import { NAME, CELL_NAME, LABEL } from "./names.mjs";
export { CELL_NAME };
const SEND_CELL = new RegExp("^=\\((" + LABEL + ")\\)$");
const PLACE_SRC = "n-\\d+|n|\\d+|\\.";
const PLACE_LIST = `(?:${PLACE_SRC})(?:,(?:${PLACE_SRC}))*`;
export const ORDINATORE_SRC = "[nk0-9.,=()+-]+";
const collection = new RegExp("^(?:(?:1\\.\\.)?n-1=n|" + PLACE_LIST + "=n=" + PLACE_LIST + ")$");

export function compileCycle(kernel) {
  // Literal symbols and empty connectors have no executable instruction loop.
  if (!kernel.length || kernel.every(step=>step.function==="CARATTERE")) return "passive";
  // A final unconditional SLEEP defines a stimulus handler. A conditional
  // SLEEP, including one in RNA, takes effect only when actually executed.
  return kernel.at(-1).control==="SLEEP" && !kernel.at(-1).target && !kernel.at(-1).guard
    ? "reactive" : "cyclic";
}

// Commas inside a group separate paths. A comma after the outer group
// connects each path to a separate inlet of the following place.
export function parseOrder(source) {
  const place = new RegExp(PLACE_SRC, "y");
  let pos = 0;
  function sequence(grouped) {
    const stages = [];
    let independent = false;
    while (true) {
      if (source[pos] === "+") {
        const match=/^\+(?:\.\.k(?:-(\d+))?)?/.exec(source.slice(pos));
        pos+=match[0].length;
        const offset=match[0]==="+" ? null : Number(match[1] ?? 0);
        if (offset!==null && !Number.isSafeInteger(offset)) return null;
        stages.push({slot:offset,independent});
      } else if (source[pos] === "(") {
        pos++;
        const branches = [];
        while (true) {
          const branch = sequence(true);
          if (!branch) return null;
          branches.push(branch);
          if (source[pos] !== ",") break;
          pos++;
        }
        if (source[pos++] !== ")") return null;
        stages.push({branches, independent});
      } else {
        place.lastIndex = pos;
        const token = place.exec(source);
        if (!token) return null;
        pos = place.lastIndex;
        stages.push({token:token[0], independent});
      }
      independent = !grouped && source[pos] === "," && !!stages.at(-1).branches;
      if (independent) pos++;
      else if (source.startsWith("..", pos)) pos += 2;
      else {
        const feedback = source[pos] === ".";
        if (feedback) pos++;
        return {stages, feedback};
      }
    }
  }
  const result = sequence(false);
  return pos === source.length ? result : null;
}

export const ORDINATORE = { test: source => collection.test(source) || !!parseOrder(source) };
const CONSTANT = "\\(-?\\d+\\)";
const VALUE = `${NAME}|-?\\d+|${CONSTANT}`;

const ADD_STREAM = new RegExp(`^ADD STREAM (${NAME})$`);
const LINE_INPUT = new RegExp(`^Line Input #1, (${NAME})$`);
const FOR_LOOP = new RegExp(`^FOR \\[(${NAME})\\], (?:(${VALUE}), )?(${VALUE})$`);
const GUI_PRINT = new RegExp(`^GUI_PRINT (${NAME})$`);
const NEXT = new RegExp(`^NEXT (${NAME})$`);
const ASSIGN = new RegExp(`^= (${NAME}), (${VALUE})$`);
const MUL = new RegExp(`^\\* (${NAME}), (${NAME})$`);

export const OUTPUT_DEVICES = new Set(["VIDEO", "AUDIO", "PRINTER", "STORAGE_WRITE"]);
export const INPUT_DEVICES = new Set(["KEYBOARD", "MOUSE", "NATURAL", "STORAGE_READ"]);

const DEVICE = /^DEVICE (VIDEO|AUDIO|PRINTER|KEYBOARD|MOUSE|NATURAL)$/;
const FILTER_SIGNAL = /^(IF|\?) (INPUT|OUTPUT|SIGNAL) (==|!=) (BACKSPACE|\('[^']'\))\s*:\s*OUTPUT = (NULL|INPUT|SIGNAL)$/u;
const WAIT_OUTPUT = new RegExp("^(?:IF|[?]) OUTPUT\\((" + CELL_NAME + ")\\) == (OFF|\\d+(?:\\.\\d+)?)\\s*:\\s*OUTPUT = (OFF|\\d+(?:\\.\\d+)?)$");
const WRITE_OUTPUT = new RegExp("^OUTPUT = (NULL|INPUT|SIGNAL|OFF|-?\\d+(?:\\.\\d+)?|@" + NAME + ")$");
const READ_INPUT = new RegExp("^READ INPUT (" + NAME + ")$");
const ALLOC = new RegExp("^ALLOC PIXELS (" + NAME + ")$");
const EACH = new RegExp("^EACH (" + NAME + ") IN (" + NAME + ")$");
const LOOKUP = new RegExp("^LOOKUP (" + NAME + ") (" + NAME + ") (" + NAME + ")$");
const APPEND = new RegExp("^APPEND (" + NAME + ") (" + NAME + ")$");
const SEND_DEVICE = new RegExp("^SEND \\[(" + CELL_NAME + ")\\](?:, (OFF|\\d+(?:\\.\\d+)?|@" + NAME + "))?$");

export function parseOpcode(line) {
  let match;
  if (line === "ADD INPUT") return { op: "kernel-step", function: "ADD INPUT" };
  if ((match = WAIT_OUTPUT.exec(line))) return { op: "kernel-step", function: "WAIT OUTPUT", source: match[1], value: match[2], output: match[3] };
  if ((match = FILTER_SIGNAL.exec(line))) {
    return {
      op: "kernel-step", function: "CONDITION", spelling: match[1], source: match[2], operator: match[3],
      value: match[4] === "BACKSPACE" ? "\b" : match[4].slice(2, -2), output: match[5],
    };
  }
  if ((match = WRITE_OUTPUT.exec(line))) return { op: "kernel-step", function: "OUTPUT", output: match[1] };
  if ((match = READ_INPUT.exec(line))) return { op: "kernel-step", function: "READ INPUT", target: match[1] };
  if ((match = ALLOC.exec(line))) return { op: "kernel-step", function: "ALLOC PIXELS", target: match[1] };
  if ((match = EACH.exec(line))) return { op: "kernel-step", function: "EACH", target: match[1], source: match[2] };
  if ((match = LOOKUP.exec(line))) return { op: "kernel-step", function: "LOOKUP", target: match[1], table: match[2], source: match[3] };
  if ((match = APPEND.exec(line))) return { op: "kernel-step", function: "APPEND", target: match[1], source: match[2] };
  if (line === "END EACH") return { op: "kernel-step", function: "END EACH" };
  if ((match = DEVICE.exec(line))) return { op: "device", type: match[1] };
  if ((match = SEND_DEVICE.exec(line))) return { op: "send-device", name: match[1], value: match[2] };
  if (line === "SOUND" || line === "SOUND INPUT = OUTPUT") return { op: "sound-input", emit: line !== "SOUND" };
  if ((match = /^SOUND\s+(\d+(?:\.\d+)?)$/.exec(line))) return { op: "sound", hz: match[1] };
  if (line === "CLOSE") return { op: "close" };
  if ((match = /^DELAY\s+(\d+(?:\.\d+)?)$/.exec(line))) return { op: "delay", time: match[1] };
  if ((match = SEND_CELL.exec(line))) return { op: "send", name: match[1] };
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
  return parseAction(line);
}
