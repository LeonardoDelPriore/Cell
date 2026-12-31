import { isTime, instantOf, timeAt } from "./time.mjs";
import { CellError } from "./error.mjs";
import { randomUUID } from "node:crypto";

const widths = { BIT:1, BYTE:8, INT:32, UINT:32, INT8:8, INT16:16, INT32:32, INT64:64,
  UINT8:8, UINT16:16, UINT32:32, UINT64:64 };
export const domains = [...Object.keys(widths),"DURATION","DECIMAL","FLOAT","DOUBLE","RATIONAL","BOOL","CHAR","IMAGINARY","COMPLEX"];
export const literal = String.raw`(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|0[xX][0-9a-fA-F]+|0[bB][01]+|TRUE|FALSE)`;
const castPattern = new RegExp("^(" + domains.join("|") + ")\\((.*)\\)$");
const decimal = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/;
const limit = 10000;
export function typed(x) {
  return x?.type === "cell-number" && typeof x.value === "string" &&
    (x.domain === null || domains.includes(x.domain));
}
export const stream = text => ({type:"cell-stream",data:Object.fromEntries(
  Array.from(text,(value,i)=>[i+1,{type:"cell-number",domain:"CHAR",value}]))});
export const isStream = x => x?.type==="cell-stream" && x.data != null && typeof x.data==="object";
export const display = x => typed(x) ? x.value : x;
export const wrappedTree = x => x?.type === "cell-tree" && x.data != null && typeof x.data === "object" && x.anomaly != null;
export const treeData = x => wrappedTree(x) || isStream(x) ? x.data : x;
export const anomalous = x => (typed(x) || wrappedTree(x) || isStream(x)) && x.anomaly != null;

// Top first. At a join, visit shared history once, even after a FIFO or
// bridge has copied the frames. Identical operations are separate events.
export function withAnomalies(value,...collections) {
  if (value == null) return value;
  const refs = [...new Set([anomaliesOf(value),...collections].filter(Boolean))];
  if (!refs.length) return value;
  let anomaly = refs[0];
  if (refs.length > 1) {
    const seen = new Set(), frames = [];
    for (const ref of refs.reverse()) for (const entry of Object.values(ref).reverse()) {
      const event = entry.event ?? entry;
      if (seen.has(event)) continue;
      seen.add(event);
      frames.push(entry);
    }
    anomaly = Object.freeze(Object.fromEntries(frames.reverse().map((frame,i)=>[i+1,frame])));
  }
  if (isStream(value)) return {...value,anomaly};
  if (typeof value === "object" && !typed(value)) return {type:"cell-tree",data:treeData(value),anomaly};
  return typed(value) ? {...value,anomaly} :
    {type:"cell-number",domain:null,value:String(value),anomaly};
}

export const anomaliesOf = x => anomalous(x) ? x.anomaly : null;
function numericFault(op,left,right,origin,code) {
  const frame = Object.freeze({event:randomUUID(),code,operation:op,...origin,
    left:clearAnomaly(left),right:clearAnomaly(right)});
  return withAnomalies(frame.left,Object.freeze({1:frame}),anomaliesOf(left),anomaliesOf(right));
}

function zeroDivisor(op,left,right,origin) {
  return numericFault(op,left,right,origin,op === "MOD" ? "MODULO_BY_ZERO" : "DIVISION_BY_ZERO");
}

// A value outside its requested range keeps the first operand and its history.
// Grammar errors and operations without a defined width remain diagnostics.
function checkedResult(op,left,right,origin,compute) {
  try {
    return withAnomalies(compute(),anomaliesOf(left),anomaliesOf(right));
  } catch (error) {
    if (!(error instanceof NumericRangeError)) throw error;
    return numericFault(op,left,right,origin,"OUT_OF_RANGE");
  }
}

export function clearAnomaly(value) {
  if (!anomalous(value)) return value;
  if (wrappedTree(value)) return value.data;
  const {anomaly,...clean} = value;
  if (isStream(clean)) return clean;
  return clean.domain == null && !isComplex(clean) && !clean.value.includes("/") ? clean.value : clean;
}

export function spelling(x) {
  // Resolve textual JSON property names without changing the Dream value.
  if (isStream(x)) {
    const key=Object.values(x.data).map(ch=>ch.value).join("");
    return /^(?:[-+]?\d|NULL$|[A-Z0-9]+\()/.test(key) ? "STREAM("+JSON.stringify(key)+")" : key;
  }
  if (!typed(x) || !x.domain) return display(x);
  if (x.domain === "COMPLEX") return "COMPLEX(" + x.real + "," + x.imag + ")";
  if (x.domain === "IMAGINARY") return "IMAGINARY(" + x.imag + ")";
  return x.domain + "(" + (x.domain === "CHAR" ? x.value.codePointAt(0) : x.value.replace("/",",")) + ")";
}

function fraction(x, op) {
  const raw = display(x);
  if (typed(x) && x.domain === "CHAR") return [BigInt(raw.codePointAt(0)),1n];
  if (raw === "TRUE" || raw === true) return [1n,1n];
  if (raw === "FALSE" || raw === false) return [0n,1n];
  if (typeof raw === "string" && /^-?\d+\/\d+$/.test(raw)) {
    const [n,d] = raw.split("/").map(BigInt);
    if (!d) throw new CellError("divisione per zero");
    return [n,d];
  }
  const m = ["number","string"].includes(typeof raw) && decimal.exec(raw);
  if (!m) throw new CellError(op + " richiede valori numerici");
  const scale = (m[3]?.length ?? 0) - Number(m[4] ?? 0);
  if (Math.abs(scale) > limit || m[2].length > limit) throw new CellError("numero troppo grande");
  const n = BigInt(m[1] + m[2] + (m[3] ?? ""));
  return scale < 0 ? [n * 10n ** BigInt(-scale),1n] : [n,10n ** BigInt(scale)];
}

function exact(n,d) {
  if (d === 1n) return String(n);
  let a = n < 0n ? -n : n, b = d;
  while (b) [a,b] = [b,a%b];
  n /= a;
  d /= a;
  if (d === 1n) return String(n);
  let rest = d, places = 0;
  while (rest % 2n === 0n || rest % 5n === 0n) {
    if (rest % 2n === 0n) rest /= 2n;
    if (rest % 5n === 0n) rest /= 5n;
    if (++places > limit) throw new CellError("risultato troppo grande");
  }
  if (rest !== 1n) return n + "/" + d;
  const digits = String((n < 0n ? -n : n) * 10n ** BigInt(places) / d).padStart(places+1,"0");
  return (n < 0n ? "-" : "") + digits.slice(0,-places) + "." + digits.slice(-places);
}

class NumericRangeError extends CellError {}

function floating(number,domain) {
  const rounded = domain === "FLOAT" ? Math.fround(number) : number;
  if (!Number.isFinite(rounded)) throw new NumericRangeError(domain + " fuori intervallo");
  return {type:"cell-number",domain,value:String(rounded)};
}

function quotient(n,d) {
  const text = exact(n,d);
  return text.includes("/") ? Number(n) / Number(d) : Number(text);
}

function result(n,d,domain) {
  if (!d) throw new CellError("divisione per zero");
  if (d < 0n) { n = -n; d = -d; }
  let value;
  if (Object.hasOwn(widths,domain)) {
    const wrap = domain.startsWith("INT") ? BigInt.asIntN : BigInt.asUintN;
    value = String(wrap(widths[domain],n/d));
  } else if (domain === "DURATION") value = String(n/d);
  else if (domain === "BOOL") value = n ? "TRUE" : "FALSE";
  else if (domain === "CHAR") {
    const point = Number(n/d);
    if (point < 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff))
      throw new NumericRangeError("CHAR fuori intervallo Unicode");
    value = String.fromCodePoint(point);
  } else if (domain === "FLOAT" || domain === "DOUBLE") {
    return floating(quotient(n,d),domain);
  } else {
    value = exact(n,d);
    if (value.length > limit) throw new CellError("risultato troppo grande");
    if (domain === "DECIMAL" && value.includes("/")) throw new NumericRangeError("DECIMAL richiede un decimale finito");
    if (!domain && !value.includes("/")) return value;
  }
  return {type:"cell-number",domain:domain ?? null,value};
}

const isComplex = x => typed(x) && typeof x.imag === "string";
export const isCellCode = x => x?.type === "cell-code" && typeof x.code === "string";
const domainOf = x => (isCellCode(x) || (x?.type==="cell1-wire" && x.domain===6) || (x?.type==="cell-code" && x.genome?.version===1)) ? "CELL_CODE" : typed(x) ? x.domain : isTime(x) ? "TIME" : null;
const boolean = value => result(value ? 1n : 0n,1n,"BOOL");
const scalarText = value => exact(...fraction(value,"COMPLEX"));
const components = x => isComplex(x) ? [x.real,x.imag] : [scalarText(x),"0"];

function complex(real,imag,domain) {
  real = scalarText(real);
  imag = scalarText(imag);
  if (domain === "IMAGINARY" && real !== "0") domain = null;
  if (domain !== "IMAGINARY" && domain !== "COMPLEX") {
    if (imag === "0") return result(...fraction(real));
    domain = null;
  }
  const value = (real === "0" ? "" : real + (imag.startsWith("-") ? "" : "+")) + imag + "i";
  return {type:"cell-number",domain,real,imag,value};
}

function integerRoot(n) {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (x + n/x) / 2n;
    if (next >= x) return x;
    x = next;
  }
}

function complexOp(op,left,right,domain) {
  const [a,b] = components(left);
  const add = (x,y) => arithmetic("ADD",x,y);
  const sub = (x,y) => arithmetic("SUB",x,y);
  const mul = (x,y) => arithmetic("MUL",x,y);
  const norm = (x,y) => add(mul(x,x),mul(y,y));
  if (op === "REAL" || op === "IMAG") return result(...fraction(op === "REAL" ? a : b));
  if (op === "CONJ") return complex(a,sub("0",b),domain);
  if (op === "NEG" || op === "NOT") return complex(sub("0",a),sub("0",b),domain);
  if (op === "ABS") {
    const [n,d] = fraction(norm(a,b));
    const p = integerRoot(n), q = integerRoot(d);
    if (p*p === n && q*q === d) return result(p,q);
    return floating(Math.hypot(quotient(...fraction(a)),quotient(...fraction(b))),"DOUBLE");
  }
  const [c,d] = components(right);
  if (op === "ADD") return complex(add(a,c),add(b,d),domain);
  if (op === "SUB") return complex(sub(a,c),sub(b,d),domain);
  if (op === "MUL" || op === "DIV") {
    if (domainOf(left) === "IMAGINARY" && domainOf(right) === "IMAGINARY") domain = null;
    if (op === "MUL") return complex(sub(mul(a,c),mul(b,d)),add(mul(a,d),mul(b,c)),domain);
    const denominator = norm(c,d);
    const div = x => arithmetic("DIV",x,denominator);
    return complex(div(add(mul(a,c),mul(b,d))),div(sub(mul(b,c),mul(a,d))),domain);
  }
  throw new CellError(op + " non definita sui complessi");
}

export const comparisons = {EQ:"==",NE:"!=",GT:">",LT:"<",GE:">=",LE:"<="};
export function compare(operator,left,right) {
  if (isTime(left) && isTime(right)) return compare(operator,String(instantOf(left)),String(instantOf(right)));
  const equality = operator === "==" || operator === "!=";
  if (isStream(left) && typed(right) && right.domain==="CHAR") right=stream(right.value);
  if (isStream(right) && typed(left) && left.domain==="CHAR") left=stream(left.value);
  if (isStream(left) && typeof right==="string") right=stream(right);
  if (isStream(right) && typeof left==="string") left=stream(left);
  if (isStream(left) && isStream(right)) {
    if (!equality) return null;
    const keys=Object.keys(left.data), other=Object.keys(right.data);
    const same=keys.length===other.length && keys.every((k,i)=>
      k===other[i] && compare("==",left.data[k],right.data[k]));
    return same === (operator==="==");
  }
  if (isComplex(left) || isComplex(right)) {
    if (!equality) return null;
    let equal = false;
    if (left != null && right != null) {
      try {
        const [a,b] = components(left), [c,d] = components(right);
        equal = sameNumber(a,c) && sameNumber(b,d);
      } catch (error) { if (!(error instanceof CellError)) throw error; }
    }
    return equal === (operator === "==");
  }
  if (equality) {
    const equal = left === right || (left != null && right != null &&
      ((typeof display(left) !== "object" && String(display(left)) === String(display(right))) ||
       sameNumber(left,right)));
    return equal === (operator === "==");
  }
  if (left == null || right == null) return null;
  const [a,b] = fraction(left,operator), [c,d] = fraction(right,operator);
  const delta = a*d - c*b;
  return operator === ">" ? delta > 0n : operator === "<" ? delta < 0n :
    operator === ">=" ? delta >= 0n : delta <= 0n;
}

function integer(x,op) {
  const [n,d] = fraction(x,op);
  if (n%d || (domainOf(x) && !Object.hasOwn(widths,x.domain) && x.domain !== "BOOL"))
    throw new CellError(op + " richiede interi");
  return n/d;
}

function shift(op,left,right) {
  const n = integer(left,op), count = integer(right,op);
  const domain = domainOf(left);
  if (count < 0n) throw new CellError("spostamento negativo");
  if (op === "SHL" || op === "SHR") {
    if (count > 33000n) throw new CellError("spostamento troppo grande");
    return result(op === "SHL" ? n << count : n >> count,1n,domain);
  }
  if (!Object.hasOwn(widths,domain)) throw new CellError(op + " richiede larghezza esplicita");
  const bits = BigInt(widths[domain]), raw = BigInt.asUintN(widths[domain],n);
  const k = op === "ROL" ? count % bits : bits - count % bits;
  return result((raw << k) | (raw >> (bits-k)),1n,domain);
}

export function arithmetic(op,left,right,origin) {
  if ((op === "DIV" || op === "MOD") && compare("==",right,"0")) return zeroDivisor(op,left,right,origin);
  return checkedResult(op,left,right,origin,()=>calculate(op,left,right,origin));
}

function calculate(op,left,right,origin) {
  if (op === "CONCAT") {
    const symbols=x=>Object.values(isStream(x) ? x.data : stream(String(display(x))).data);
    const data=Object.fromEntries([...symbols(left),...symbols(right)].map((ch,i)=>[i+1,ch]));
    return {type:"cell-stream",data};
  }
  if (Object.hasOwn(comparisons,op)) {
    const flag = compare(comparisons[op],left,right);
    return flag == null ? null : boolean(flag);
  }
  const x = domainOf(left), y = domainOf(right);
  if (x === "TIME" || y === "TIME") {
    if (x === "TIME" && y === "TIME" && op === "SUB")
      return result(instantOf(left)-instantOf(right),1n,"DURATION");
    if (x === "TIME" && y === "DURATION" && (op === "ADD" || op === "SUB"))
      return timeAt(instantOf(left)+(op === "ADD" ? 1n : -1n)*BigInt(right.value));
    if (x === "DURATION" && y === "TIME" && op === "ADD")
      return timeAt(instantOf(right)+BigInt(left.value));
    return null;
  }
  const domain = x && y && x !== y ? null : x ?? y;
  if (isComplex(left) || isComplex(right)) return complexOp(op,left,right,domain);
  if (["SHL","SHR","ROL","ROR"].includes(op)) return shift(op,left,right);
  if (["AND","OR","XOR"].includes(op)) {
    const l = integer(left,op), r = integer(right,op);
    return result(op === "AND" ? l & r : op === "OR" ? l | r : l ^ r,1n,domain);
  }
  const [a,b] = fraction(left,op);
  if (op === "REAL" || op === "CONJ") return left;
  if (op === "IMAG") return "0";
  if (op === "ABS") return result(a < 0n ? -a : a,b,null);
  if (op === "NOT" && x === "BOOL") return boolean(!a);
  if (op === "NOT" && Object.hasOwn(widths,x)) return result(~(a/b),1n,x);
  if (op === "NEG" || op === "NOT") return result(-a,b,x);
  const [c,d] = fraction(right,op);
  if (domain === "FLOAT" || domain === "DOUBLE") {
    const round = domain === "FLOAT" ? Math.fround : Number;
    const l = round(quotient(a,b)), r = round(quotient(c,d));
    if (!r && (op === "DIV" || op === "MOD")) return zeroDivisor(op,left,right,origin);
    switch (op) {
      case "ADD": return floating(l+r,domain);
      case "SUB": return floating(l-r,domain);
      case "MUL": return floating(l*r,domain);
      case "DIV": return floating(l/r,domain);
      case "MOD": return floating(l%r,domain);
    }
  }
  switch (op) {
    case "ADD": return result(a*d+c*b,b*d,domain);
    case "SUB": return result(a*d-c*b,b*d,domain);
    case "MUL": return result(a*c,b*d,domain);
    case "DIV": return result(a*d,b*c,domain);
    case "MOD":
      if (!c) throw new CellError("resto per zero");
      return result((a*d) % (b*c),b*d,domain);
    default: throw new CellError("primitiva aritmetica sconosciuta");
  }
}

export function numericExpression(text,read,origin) {
  if (text.startsWith("ANOMALY(")) {
    const end = text.lastIndexOf(")");
    let ref = anomaliesOf(read(text.slice(8,end)));
    for (const [,key] of text.slice(end+1).matchAll(/\[(\w+)\]/g)) {
      if (!ref || !Object.hasOwn(ref,key)) return null;
      ref = ref[key];
    }
    return ref;
  }
  if (text.startsWith("DOMAIN(")) {
    const value=read(text.slice(7,-1));
    if (isStream(value)) return "STREAM";
    if (typed(value)) return value.domain;
    if (Array.isArray(value)) return "LIST";
    return domainOf(value) ?? (value?.type==="cell-fifo" ? "FIFO" : value && typeof value==="object" ? "DREAM" : null);
  }
  if (text === "TRUE" || text === "FALSE") return result(text === "TRUE" ? 1n : 0n,1n,"BOOL");
  if (/^0(?:[xX][\da-fA-F]+|[bB][01]+)$/.test(text)) return String(BigInt(text));
  const cast = castPattern.exec(text);
  if (!cast) return undefined;
  const [,domain,body] = cast;
  let depth = 0, quoted = false, split = -1;
  for (let i=0;i<body.length;i++) {
    if (body[i] === "'") quoted = !quoted;
    if (quoted) continue;
    if (body[i] === "(") depth++;
    if (body[i] === ")") depth--;
    if (!depth && body[i] === ",") { split = i; break; }
  }
  const arg = read((split < 0 ? body : body.slice(0,split)).trim());
  const other = split < 0 ? undefined : read(body.slice(split+1).trim());
  return checkedResult("CAST",arg,other,origin,()=>castValue(domain,body,split,arg,other,origin));
}

function castValue(domain,body,split,arg,other,origin) {
  if ((domain === "COMPLEX" && split < 0) || (domain === "IMAGINARY" && split >= 0))
    throw new CellError("numero di componenti errato per " + domain);
  if (domain === "IMAGINARY") return complex("0",arg,domain);
  if (domain === "COMPLEX") return complex(arg,other,domain);
  if (domain === "CHAR" && body.startsWith("'")) {
    const chars=isStream(arg) ? Object.values(arg.data) : [];
    if (chars.length===1) return chars[0];
    throw new CellError("CHAR richiede un solo simbolo Unicode");
  }
  if (isStream(arg) && domain==="DECIMAL")
    arg=Object.values(arg.data).map(c=>c.value).join("");
  const [a,b] = fraction(arg,domain);
  if (split < 0) return result(a,b,domain);
  const [c,d] = fraction(other,domain);
  if (!c) return zeroDivisor(domain,arg,other,origin);
  return result(a*d,b*c,domain);
}

export function sameNumber(left,right) {
  try {
    const [a,b] = fraction(left), [c,d] = fraction(right);
    return a*d === b*c;
  } catch { return false; }
}

const scalar = new RegExp("^" + literal + "$");
export function numericConstant(text,line) {
  function read(arg) {
    if (/^-?\d+\/\d+$/.test(arg)) return result(...fraction(arg));
    if (/^RATIONAL\(-?\d+,\s*-?\d+\)$/.test(arg)) return numericExpression(arg,read);
    if (!scalar.test(arg)) throw new CellError("riga " + line + ": dato dream non ammesso: " + text);
    return numericExpression(arg,read) ?? arg;
  }
  if (/^-?\d+\/\d+$/.test(text)) return result(...fraction(text));
  const pair = /^(?:(-?\d+(?:\.\d+|\/\d+)?)(?=[+-]))?([+-]?\d+(?:\.\d+|\/\d+)?)i$/.exec(text);
  if (pair) return complex(pair[1] ?? "0",pair[2].replace(/^\+/,""),null);
  if (text.includes(",") && !/^(?:RATIONAL|COMPLEX|IMAGINARY)\(/.test(text))
    throw new CellError("riga " + line + ": dato dream non ammesso: " + text);
  return numericExpression(text,read) ?? read(text);
}
