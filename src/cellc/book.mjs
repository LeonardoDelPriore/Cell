import { stream, arithmetic, compare, display, domains, numericConstant, typed, treeData } from "./numbers.mjs";
import { lookup } from "./structure.mjs";
import { CellError } from "./error.mjs";

function keyValue(key) {
  if (typeof key==="string" && /^STREAM\("(?:[^"\\]|\\.)*"\)$/.test(key))
    return stream(JSON.parse(key.slice(7,-1)));
  if (key === "NULL") return null;
  if (domains.includes(key.split("(")[0]) && key.endsWith(")")) {
    try { return numericConstant(key); }
    catch (error) { if (!(error instanceof CellError)) throw error; }
  }
  return key;
}

function compareValues(a,b) {
  if (a == null || b == null) return Number(a == null) - Number(b == null);
  try {
    const less = compare("<",a,b);
    if (less !== null) return less ? -1 : compare(">",a,b) ? 1 : 0;
  } catch (error) {
    if (!(error instanceof CellError)) throw error;
  }
  const left = String(display(a)), right = String(display(b));
  return left < right ? -1 : left > right ? 1 : 0;
}

// Sort ties by the remaining criteria before traversing from the centre.
function ordered(rows,sort,level = 0) {
  if (level === sort.length || rows.length < 2) return rows;
  const direction = sort[level].direction;
  const cmp = (a,b) => compareValues(a.values[level],b.values[level]);
  rows.sort((a,b) => direction === "DESC" ? cmp(b,a) : cmp(a,b));
  if (level + 1 < sort.length) {
    const groups = [];
    for (let i=0, j; i<rows.length; i=j) {
      j = i + 1;
      while (j < rows.length && !cmp(rows[i],rows[j])) j++;
      groups.push(ordered(rows.slice(i,j),sort,level+1));
    }
    rows = groups.flat();
  }
  if (direction !== "MIDDLE") return rows;
  const middle = Math.floor((rows.length-1)/2);
  const sign = rows.length % 2 ? -1 : 1;
  return rows.map((_,i) => rows[middle + sign * (i%2 ? 1 : -1) * Math.ceil(i/2)]);
}

// A book belongs to one invocation. Only paths and selected keys survive
// construction. Dream writes replace branches, so never cache their objects.
export class Book {
  levels = [];
  constructor(machine,cell) {
    this.machine = machine;
    this.cell = cell;
  }
  get level() { return this.levels.at(-1); }
  get key() { return this.level?.keys[this.level.index]; }
  path(field,read) {
    if (this.level?.snapshot) return null;
    return this.indexPath(field,read);
  }
  indexPath(field,read) {
    if (this.key === undefined || this.level.keysOnly) return null;
    const suffix = field.slice("FOR VALUE".length);
    return [...this.level.path,this.key,...(suffix ? this.machine.memoryTarget("DREAM"+suffix,read) : [])];
  }
  read(field,read) {
    const level = this.level;
    if (field === "FOR COUNT") return String(level?.keys.length ?? 0);
    if (field === "FOR POSITION") return this.key === undefined ? null : String(level.index+1);
    if (field === "FOR KEY") return this.key === undefined ? null : keyValue(this.key);
    if (level?.keysOnly) {
      if (field==="FOR") return Object.fromEntries(level.keys.map(k=>[k,keyValue(k)]));
      return field==="FOR VALUE" && this.key!==undefined ? keyValue(this.key) : null;
    }
    if (field === "FOR") {
      if (!level) return null;
      return structuredClone(Object.fromEntries(level.keys.map(key =>
        [key,this.get([...level.path,key])])));
    }
    const path = this.indexPath(field,read);
    return path && this.get(path);
  }
  get(path) {
    return this.level?.snapshot ? (lookup(this.level.snapshot,path) ?? null) : this.machine.readMemory(this.cell,path);
  }
  open(step,read) {
    const source=step.operand;
    if (/^(INPUT|OUTPUT)/.test(source)) {
      const {keys,snapshot}=this.machine.connectorBook(this.cell,source,read,step.keysOnly);
      this.levels=[{keysOnly:step.keysOnly,keys,snapshot,path:[],index:0}];
    } else {
      const nested=source==="FOR VALUE";
      const snapshot=nested && this.level?.snapshot;
      const path=nested ? this.indexPath(source,read) : source==="DREAM" ? [] : this.machine.memoryTarget(source,read);
      this.levels=[];
      if (!path) return;
      const bank=snapshot ? lookup(snapshot,path) : this.machine.readMemory(this.cell,path);
      if (bank?.type==="cell-fifo") {
        const keys=bank.channels.map(c=>c.key);
        this.levels=[{keys,index:0,path:[],snapshot:step.keysOnly ? undefined :
          Object.fromEntries(bank.channels.map(c=>[c.key,Object.fromEntries(c.items.map((v,i)=>[i+1,structuredClone(v)]))]))}];
      } else this.descend(path,snapshot);
      this.level.keysOnly=step.keysOnly;
    }
    const level = this.level;
    if (!step.filter && !step.sort.length) return;
    const selected = [];
    for (const [index,key] of level.keys.entries()) {
      level.index = index;
      if (!this.machine.matches(this.cell,step.filter,read)) continue;
      const values = step.sort.map(({field}) => {
        const fn = /^(ABS|REAL|IMAG)\((.+)\)$/.exec(field);
        if (!fn) return read(field);
        const value = read(fn[2]);
        return value == null ? null : arithmetic(fn[1],value);
      });
      selected.push({key,values});
    }
    level.keys = ordered(selected,step.sort).map(row => row.key);
    level.index = 0;
  }
  descend(path,snapshot=this.level?.snapshot) {
    const data = treeData(snapshot ? lookup(snapshot,path) : this.machine.readMemory(this.cell,path));
    const keys = data && typeof data === "object" && !typed(data) ? Object.keys(data) : [];
    this.levels.push({path,keys,snapshot,index:0});
  }
  move(action) {
    const level = this.level;
    if (!level) return;
    switch (action) {
      case "FIRST": level.index = 0; break;
      case "LAST": level.index = level.keys.length-1; break;
      case "NEXT": level.index = Math.min(level.keys.length,level.index+1); break;
      case "PREVIOUS": level.index = Math.max(-1,level.index-1); break;
      case "DOWN": if (!level.keysOnly && this.key !== undefined) this.descend([...level.path,this.key]); break;
      case "UP": if (this.levels.length > 1) this.levels.pop(); break;
    }
  }
}
