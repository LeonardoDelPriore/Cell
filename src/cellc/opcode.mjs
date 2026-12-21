import { parseAction } from "./expressions.mjs";

import { NAME, CELL_NAME, LABEL } from "./names.mjs";
export { CELL_NAME };
const SEND_CELL = new RegExp("^=\\((" + LABEL + ")\\)$");
const PLACE_SRC = "n-\\d+|n|\\d+|\\.";
const PLACE_LIST = `(?:${PLACE_SRC})(?:,(?:${PLACE_SRC}))*`;
const PLACE = "(?:" + PLACE_SRC + ")";
const GROUP = "\\(" + PLACE + "(?:," + PLACE + ")+\\)";
const STAGE = "(?:" + PLACE + "|" + GROUP + ")";
const SEQUENCE = STAGE + "(?:\\.\\." + STAGE + ")*";
export const ORDINATORE_SRC = "(?:" + SEQUENCE + "|(?:1\\.\\.)?n-1=n|" + PLACE_LIST + "=n=" + PLACE_LIST + ")";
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

export const OUTPUT_DEVICES = new Set(["VIDEO", "AUDIO", "PRINTER"]);
export const INPUT_DEVICES = new Set(["KEYBOARD", "MOUSE", "NATURAL"]);

const DEVICE = /^DEVICE (VIDEO|AUDIO|PRINTER|KEYBOARD|MOUSE|NATURAL)$/;
const FILTER_SIGNAL = /^(IF|\?) (INPUT|OUTPUT|SIGNAL) (==|!=) (BACKSPACE|\('[^']'\))\s*:\s*OUTPUT = (NULL|INPUT|SIGNAL)$/u;
const WAIT_OUTPUT = new RegExp("^(?:IF|[?]) OUTPUT\\((" + CELL_NAME + ")\\) == (OFF|\\d+(?:\\.\\d+)?)\\s*:\\s*OUTPUT = (OFF|\\d+(?:\\.\\d+)?)$");
const WRITE_OUTPUT = new RegExp("^OUTPUT = (NULL|INPUT|SIGNAL|OFF|-?\\d+(?:\\.\\d+)?|@" + NAME + ")$");
const READ_INPUT = new RegExp("^READ INPUT (" + NAME + ")$");
const ALLOC = new RegExp("^ALLOC PIXELS (" + NAME + ")$");
const EACH = new RegExp("^EACH (" + NAME + ") IN (" + NAME + ")$");
const LOOKUP = new RegExp("^LOOKUP (" + NAME + ") BITMAP_FONT (" + NAME + ")$");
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
  if ((match = LOOKUP.exec(line))) return { op: "kernel-step", function: "LOOKUP", target: match[1], source: match[2] };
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
