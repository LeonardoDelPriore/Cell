const port = String.raw`(?:INPUT|OUTPUT)(?:\([A-Za-z_][\w-]*\))?(?:\[[1-9]\d*\])?`;
const signal = String.raw`SIGNAL(?:\[[1-9]\d*\])?`;
const address = "ADDRESS\\(" + port + "\\)";
const state = "(?:NEXT |PREVIOUS )?STATE";
const value = "(?:" + [port, signal, address, state, "ADDRESS", "MACHINE", "VERSION", "OFF", "NULL",
  "BACKSPACE", "'[^']*'", "-?\\d+(?:\\.\\d+)?"].join("|") + ")";
const condition = new RegExp("^(?:IF|\\?)\\s+(" + value + ")\\s*(==|!=)\\s*(" + value + "|[A-Z_][A-Z_0-9]*)\\s*:\\s*(.+)$");
const assignment = new RegExp("^(" + address + "|OUTPUT(?:\\[[1-9]\\d*\\])?)\\s*=\\s*(" + value + ")$");
const commands = /^(NOT )?(CLONE|APOPTOSIS|FITNESS)(?:\s+'([^']+)')?$/;

export function parseAction(line) {
  const match = condition.exec(line);
  const statement = match?.[4] ?? line;
  const guard = match && { left: match[1], operator: match[2], right: match[3] };
  const write = assignment.exec(statement);
  const command = commands.exec(statement);
  if (!write && !command) return null;
  const step = { op: "kernel-step", function: "ACTION", guard, text: line };
  if (write) return { ...step, target: write[1], operand: write[2] };
  const [, veto, action, destination] = command;
  if (destination && (veto || action !== "CLONE")) return null;
  const transition = action === "CLONE" ? "CLONING" : action;
  if (veto && (guard?.left !== "NEXT STATE" || guard.operator !== "==" || guard.right !== transition)) return null;
  return { ...step, transition, veto: Boolean(veto), destination };
}

export function portOf(text) {
  const [, side, name, number] = /^(INPUT|OUTPUT|SIGNAL)(?:\(([^)]+)\))?(?:\[(\d+)\])?$/.exec(text);
  return { side: side === "OUTPUT" ? "output" : "input", name, index: Number(number ?? 1) - 1 };
}
