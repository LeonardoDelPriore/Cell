import { domains, literal, comparisons } from "./numbers.mjs";
import { CELL_NAME, INDEX, NAME } from "./names.mjs";

const identity = "(?:KERNELID|CELLID|PARENTID)";
const cursor = "FOR (?:KEY|VALUE|COUNT|POSITION)";
const keyPart = "(?:" + cursor + "|" + literal + "|@\\w+|INPUT|SIGNAL|OUTPUT|DREAM\\[\\w+\\])";
const keyCast = "(?:" + domains.join("|") + ")\\([-+.\\w, ]+\\)";
const channelKey = "(?:" + INDEX + "|" + keyPart + "|" + keyCast + "|(?:INPUT|OUTPUT|SIGNAL|DREAM)\\[(?:" + INDEX + "|" + keyCast + ")\\])";
const channelIndex = "\\[" + channelKey + "\\]";
const channel = "(?:" + channelIndex + ")?";
const selector = "(?:" + CELL_NAME + "|\\d+|@\\w+|DREAM\\[\\w+\\])";
const local = "(?: (?!FILTER\\b|ORDER\\b|AND\\b|OR\\b)\\w+)";
const port = "(?:INPUT|OUTPUT)(?:\\(" + selector + "\\)|" + local + ")?" + channel;
const subscript = "(?:\\[(?:" + cursor + "|\\w+|-?\\d+\\.\\d+|-\\d+|@\\w+|" + keyCast + "|(?:INPUT|OUTPUT|SIGNAL|DREAM)\\[\\w+\\])\\])";
const dream = "DREAM" + channelIndex + subscript + "*";
const address = "ADDRESS\\(" + port + "\\)";
const kernel = "KERNEL\\[(?:\\d+|" + NAME + "|" + keyCast + ")\\]";
const state = "(?:NEXT |PREVIOUS )?STATE(?:\\(" + kernel + "\\))?";
const bookValue = "FOR VALUE" + subscript + "*";
const bookField = "(?:FOR (?:KEY|COUNT|POSITION)|" + bookValue + ")";
const location = "(?:" + dream + "|" + bookValue + ")";
const temporal = "(?:AGE|TIME(?:\\[(?:ERA|YEAR|ELAPSED)\\])?|MACHINE\\[TIME\\]\\[(?:RESOLUTION|ACCURACY|SOURCE)\\])";
const field = "(?:CELL|" + temporal + "|" + bookField + "|AVAILABLE\\(" + port + "\\)|" + identity + "|(?:(?:INPUT|OUTPUT)(?:\\(" + selector + "\\)|" + local + ")?|SIGNAL" + local + "?)(?:" + channelIndex + subscript + "*)?|" + dream + ")";
const atom = "(?:" + field + "|@" + NAME + "|" + literal + "|'[^']*')";
const rational = "RATIONAL\\(" + atom + "(?:\\s*,\\s*" + atom + ")?\\)";
const part = "(?:" + rational + "|" + atom + ")";
const cast = "(?:(?:" + domains.filter(name => !["RATIONAL","COMPLEX","IMAGINARY"].includes(name)).join("|") +
  ")\\(" + atom + "\\)|" + rational + "|IMAGINARY\\(" + part + "\\)|COMPLEX\\(" + part + "\\s*,\\s*" + part + "\\))";
const domain = "(?:DOMAIN\\((?:FOR|" + atom + "|" + cast + "|" + kernel + ")\\)|ANOMALY\\((?:" + atom + "|" + kernel + ")\\)(?:\\[\\w+\\])*)";
const inspection = "(?:EXISTS\\(" + location + "\\)|SIZE\\((?:" + atom + "|" + cast + "|NULL|FOR)\\))";
const values = ["(?:FIFO|DREAM)\\((?:"+dream+"|FOR|FOR VALUE|INPUT|SIGNAL)\\)","STREAM","FIFO","DREAM","FOR",literal,field,address,state,kernel, "RNA\\(" + kernel + "\\)", "JSON@[A-Za-z0-9_-]+", "CELL_CODE", "CELLCODE", "RNA", "ADDRESS", "MACHINE", "VERSION", "OFF", "NULL",
  "BACKSPACE", "'[^']*'", "-?\\d+(?:\\.\\d+)?",inspection,domain,cast];
const value = "(?:" + values.join("|") + ")";
// Validate each operand independently. Repeating the entire grammar in
// IF, WAIT and FILTER made V8 compile huge expressions on the first cycle.
const tokens = values.map(part => new RegExp("^(?:" + part + ")$"));
const isValue = text => tokens.some(token => token.test(text));
function parsePredicate(text) {
  const match = /^((?:'[^']*'|[^'!=<>])+?)(==|!=|>=|<=|>|<)(.+)$/.exec(text);
  if (!match) return null;
  const left = match[1].trim(), right = match[3].trim();
  if (!isValue(left) || (!/^[A-Z_][A-Z_0-9]*$/.test(right) && !isValue(right))) return null;
  return {left,operator:match[2],right};
}
// Split only at the logical level of WAIT. Parentheses belonging to a
// value (AVAILABLE, casts, ...) and quoted symbols stay in the predicate.
function parseWait(text, depth=0) {
  if (!text || depth>64) return null;
  let level=0, quoted=false, start=0, wrapped=text.startsWith("(");
  const groups=[[]];
  for (let i=0;i<text.length;i++) {
    const ch=text[i];
    if (ch==="'") quoted=!quoted;
    if (quoted) continue;
    if (ch==="(") level++;
    if (ch===")") {
      if (--level<0) return null;
      if (!level && i<text.length-1) wrapped=false;
    }
    if (level || !/\s/.test(ch)) continue;
    const token=/^\s+(AND|OR)\s+/.exec(text.slice(i));
    if (!token) continue;
    groups.at(-1).push(text.slice(start,i).trim());
    if (token[1]==="OR") groups.push([]);
    start=i+token[0].length;
    i=start-1;
  }
  if (quoted || level) return null;
  if (groups.length===1 && !groups[0].length)
    return wrapped ? parseWait(text.slice(1,-1).trim(),depth+1) : parsePredicate(text);
  groups.at(-1).push(text.slice(start).trim());
  const alternatives=[];
  for (const group of groups) {
    const terms=group.map(part=>parseWait(part,depth+1));
    if (terms.some(term=>!term)) return null;
    alternatives.push(terms.length===1 ? terms[0] : {logic:"AND",terms});
  }
  return alternatives.length===1 ? alternatives[0] : {logic:"OR",terms:alternatives};
}
const assignment = new RegExp("^(" + address + "|OUTPUT" + local + "?" + channel + "|" + bookValue + "|" + dream + ")\\s*=\\s*(.+)$");
const addition = new RegExp("^(" + dream + ")\\s*=\\s*(" + dream + ")\\s*\\+\\s*(" + value + ")$");
const destination = "(" + bookValue + "|" + dream + "|@" + NAME + ")";
const concat = new RegExp("^(CONCAT)\\s+" + destination + "\\s*,\\s*(" + atom + ")\\s*,\\s*(" + atom + ")$");
const lookup = new RegExp("^LOOKUP\\s+(" + location + ")\\s+(" + NAME + ")\\s+(" + atom + ")$");
// Compile each operand class once, lazily. Repeating the entire numeric
// grammar in a two-operand RegExp can stall V8 on the first instruction.
const numericTokens = [literal, field, "@" + NAME, inspection, cast].map(part => new RegExp("^(?:" + part + ")$"));
const isNumeric = text => numericTokens.some(token => token.test(text));
const isComparable = text => isValue(text) || domains.includes(text);
const operationHead = new RegExp("^\\S+\\s+" + destination + "(?:\\s*,\\s*(.+))?$");

function operands(statement,verb,unary,valid) {
  const match=operationHead.exec(statement);
  if (!match) return null;
  const [,target,rest]=match;
  if (rest===undefined) return unary ? [statement,verb,target] : null;
  // Only a top-level comma separates operands. Casts, keys and quoted
  // streams can themselves contain commas.
  let depth=0, quoted=false;
  for (let i=0;i<rest.length;i++) {
    const ch=rest[i];
    if (ch==="'") quoted=!quoted;
    if (quoted) continue;
    if (ch==="(") depth++;
    if (ch===")") depth--;
    if (ch==="," && depth===0) {
      if (unary) return null;
      const left=rest.slice(0,i).trimEnd(), right=rest.slice(i+1).trimStart();
      return valid(left) && valid(right) ? [statement,verb,target,left,right] : null;
    }
  }
  return valid(rest) ? [statement,verb,target,rest] : null;
}
const commands = /^(NOT )?(CLONE|APOPTOSIS|FITNESS|SLEEP|MIGRATION|CLONING|RUNNING|WAITING|BIRTH)(?:\s+(.+))?$/;
const control = new RegExp("^(SLEEP|WAKE)(?:\\s+(" + kernel + "))?$");
const clear = new RegExp("^CLEAR\\s+ANOMALY\\((" + destination + ")\\)$");
const modify = new RegExp("^(DELETE|CLEAR)\\s+(" + location + ")$");
const combine = new RegExp("^(SWAP|MERGE)\\s+(" + location + ")\\s*,\\s*(" + location + ")$");
const consume = new RegExp("^INPUT(?:\\(" + selector + "\\)|" + local + ")?" + channel + "$");
const install = new RegExp("^(" + kernel + ")\\s*=\\s*(" + field + ")$");

const collection = "(?:" + port + "|" + dream + "|DREAM|FOR VALUE)";
const keySource = new RegExp("^FOR (" + collection + ")\\s+FILTER\\s+KEY(?:\\s*\\((.+?)\\))?(?:\\s+ORDER\\s*\\((.+)\\))?$");
const bookSource = new RegExp("^FOR (" + collection + ")(?:\\s+FILTER\\s*\\((.+?)\\))?(?:\\s+ORDER\\s*\\((.+)\\))?$");
const orderField = new RegExp("^(" + bookField + "|(?:DOMAIN|ABS|REAL|IMAG)\\(" + bookField + "\\))\\s+(ASC|DESC|MIDDLE)$");
function parseBook(statement,guard,line) {
  const base = {op:"kernel-step",function:"ACTION",text:line,guard};
  const move = /^FOR (FIRST|LAST|NEXT|PREVIOUS|UP|DOWN)$/.exec(statement);
  if (move) return {...base,move:move[1]};
  const keysOnly=keySource.exec(statement);
  const match = keysOnly ?? bookSource.exec(statement);
  if (!match) return null;
  const [,source,query,order] = match;
  const filter = query && (keysOnly ? parseWait(query.trim()) : parsePredicate(query.trim()));
  if (query && !filter) return null;
  const sort = [];
  for (const term of order?.split(/,\s*(?=[A-Z])/g) ?? []) {
    const item = orderField.exec(term.trim());
    if (!item) return null;
    sort.push({field:item[1],direction:item[2]});
  }
  return {...base,book:true,operand:source,sort,...(keysOnly?{keysOnly:true}:{}),
    filter};
}

export function parseAction(line) {
  if (/^WAIT\s/.test(line)) {
    const guard = parseWait(line.slice(4).trim());
    return guard && {op:"kernel-step",function:"ACTION",text:line,wait:true,guard};
  }
  let statement = line, guard = null;
  if (/^(IF|\?)\s/.test(line)) {
    const match = /^(?:IF|\?)\s+((?:'[^']*'|[^':])+):\s*(.+)$/.exec(line);
    if (!match) return null;
    guard = parseWait(match[1].trim());
    if (!guard) return null;
    statement = match[2];
  }
  if (statement.startsWith("FOR ")) {
    const action = parseBook(statement,guard,line);
    if (action) return action;
  }
  const mutation = modify.exec(statement) ?? combine.exec(statement);
  if (mutation) return {op:"kernel-step",function:"ACTION",guard,text:line,mutation:mutation[1],target:mutation[2],operand:mutation[3]};
  const table = lookup.exec(statement);
  if (table) return {op:"kernel-step",function:"ACTION",guard,text:line,target:table[1],table:table[2],operand:table[3]};
  const reset = clear.exec(statement);
  if (reset) return {op:"kernel-step",function:"ACTION",guard,text:line,clear:true,target:reset[1]};
  const actionControl = control.exec(statement);
  if (actionControl) {
    if (actionControl[1] === "WAKE" && !actionControl[2]) return null;
    return {op:"kernel-step", function:"ACTION", text:line, guard, control:actionControl[1], target:actionControl[2]};
  }
  if (consume.test(statement)) return {op:"kernel-step", function:"ACTION", text:line, guard, consume:true, operand:statement};
  const change = install.exec(statement);
  if (change) return {op:"kernel-step", function:"ACTION", text:line, guard, install:true,
    target:change[1], operand:change[2]};
  const verb = statement.split(/\s+/,1)[0];
  const single = /^(NEG|NOT|ABS|REAL|IMAG|CONJ)$/.test(verb) ? operands(statement,verb,true,isNumeric) : null;
  const operation = single ?? (Object.hasOwn(comparisons,verb) ? operands(statement,verb,false,isComparable) :
    /^(ADD|SUB|MUL|DIV|MOD|AND|OR|XOR|SHL|SHR|ROL|ROR)$/.test(verb) ? operands(statement,verb,false,isNumeric) : null);
  const sum = operation ?? (verb === "CONCAT" ? concat.exec(statement) : null) ?? (statement.startsWith("DREAM[") && statement.includes("+") ? addition.exec(statement) : null);
  if (sum) {
    const [fn,target,source,last] = operation || verb === "CONCAT" ? sum.slice(1) : ["ADD",...sum.slice(1)];
    return {op:"kernel-step", function:fn, arithmetic:true, guard, target, inPlace:single ? !source : !last,
      operand:single ? source ?? target : last ? source : target,
      addend:single ? undefined : last ?? source, text:line,
      canonical:line.slice(0,line.length-statement.length) + fn + " " +
        [target,source,last].filter(Boolean).join(", ")};
  }
  const write = statement.includes("=") ? assignment.exec(statement) : null;
  const command = commands.exec(statement);
  if (!write && !command) return null;
  const step = { op: "kernel-step", function: "ACTION", guard, text: line };
  if (write) return isValue(write[2]) || /^@\w+$/.test(write[2]) ? { ...step, target:write[1], operand:write[2] } : null;
  const [, veto, action, operand] = command;
  if (operand && (veto || action !== "CLONE" || operand==="''" || !isValue(operand))) return null;
  const transition = action === "CLONE" ? "CLONING" : action;
  if (!veto && !["CLONE","APOPTOSIS","FITNESS","SLEEP"].includes(action)) return null;
  return { ...step, transition, veto: Boolean(veto), operand };
}

export function portOf(text) {
  const [, side, name, key = "1"] = /^(INPUT|OUTPUT|SIGNAL)(?:\(([^)]+)\))?(?:\[(.+)\])?$/.exec(text);
  return { side: side === "OUTPUT" ? "output" : "input", name, key };
}
