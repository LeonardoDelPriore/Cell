import {CPU_MARGIN_US,measureTrial} from "./fitness-cpu.mjs";
import {isDeepStrictEqual} from "node:util";
import {createCell} from "./cell.mjs";
import {kernelSteps,readRegister} from "./kernel.mjs";
import {anomalous,arithmetic} from "./numbers.mjs";
import {encodeValue} from "./cell1.mjs";

function literal(step) {
  if (step.op==="add-stream") return 0;
  if (step.op!=="assign" || !/^(?:-?\d+|\(-?\d+\))$/.test(step.source)) return;
  const n=Number(step.source.replace(/[()]/g,""));
  if (Number.isSafeInteger(n)) return n;
}

// An effect is a barrier. Never call a driver, resolve an address or read a
// live FIFO in a trial. At each position match either the exact instruction
// or the complete register delta, independently for each relative Kernel key.
function localStep(s,known) {
  if (literal(s)!==undefined) return true;
  if (s.op==="mul") return known.has(s.name) && known.has(s.source);
  if (!s.arithmetic || s.guard || !["ADD","SUB","MUL"].includes(s.function) ||
      !s.target.startsWith("@") || !known.has(s.target.slice(1))) return false;
  return [s.operand,s.addend].every(t=>t?.startsWith("@")
    ? known.has(t.slice(1)) : literal({op:"assign",source:t})!==undefined);
}

function replayLanes(lanes,pending) {
  let steps=0,memory=0,barriers=0,tested=0;
  for (const {lines} of lanes)
    memory+=encodeValue({type:"cell-code",code:lines.join("; ")+";"}).length;
  const started=process.cpuUsage();
  const journal=[];
  for (const {code,lines} of lanes) {
    const regs=new Map(), events=[];
    journal.push(events);
    let live=0,peak=0;
    for (const [i,s] of code.entries()) {
      steps++;
      if (!localStep(s,regs)) {
        events.push(lines[i]);
        regs.clear();
        live=0;
        barriers++;
        continue;
      }
      const key=s.name??s.target.slice(1);
      if (regs.has(key)) live-=encodeValue(regs.get(key)).length;
      const read=t=>t.startsWith("@") ? readRegister(regs,t.slice(1)) : t;
      for (const op of kernelSteps([s],regs)) {
        if (!op.arithmetic) throw new Error("Non-local operation");
        regs.set(key,arithmetic(op.function,read(op.operand),read(op.addend)));
      }
      const value=readRegister(regs,key);
      if (anomalous(value) || !Number.isSafeInteger(Number(value))) throw new Error("Unsafe register");
      const data=encodeValue(value);
      events.push([key,data.toString("base64")]);
      tested++;
      live+=data.length;
      peak=Math.max(peak,live);
    }
    memory+=peak;
  }
  const elapsed=process.cpuUsage(started);
  return {journal,barriers,tested,metrics:{steps,cpu:elapsed.user+elapsed.system,memory,fifo:pending*steps}};
}

function evolveConcurrent(parent) {
  const parts=[[]];
  for (const line of parent.genotype) {
    // Code itself may be observable as data. Lifecycle queries only read state.
    const operands=line.replace(/\b(?:STATE\(|WAKE |SLEEP )KERNEL\[/g,"");
    if (/\bCELL\b|\bKERNEL\[/.test(operands)) return null;
    if (line==="BEGIN KERNEL") parts.push([]);
    else parts.at(-1).push(line);
  }
  if (parts.length!==parent.kernels.length) return null;
  const lanes=parts.map((lines,k)=>({lines,code:parent.kernels[k]}));
  if (lanes.some(l=>l.code.length!==l.lines.length)) return null;
  const replacements=lanes.map(l=>fold(l.code,l.lines));
  if (!replacements.some(Boolean)) return null;
  const report={kernels:parts.length,variants:1,backlog:backlog(parent),tested:0,
    before:0,after:0,accepted:false};
  const proposed=lanes.map((l,k)=>{
    const lines=replacements[k];
    if (!lines) return l;
    const code=createCell({name:parent.name,opcode:lines}).kernels[0];
    return {code,lines};
  });
  const a=measureTrial(()=>replayLanes(lanes,report.backlog)), b=measureTrial(()=>replayLanes(proposed,report.backlog));
  const accepted=a.tested>0 && isDeepStrictEqual(a.journal,b.journal) &&
    improves(b.metrics,a.metrics);
  const best=accepted ? b.metrics : a.metrics;
  Object.assign(report,{tested:a.tested,barriers:a.barriers,baseline:a.metrics,best,
    before:a.metrics.steps,after:best.steps,accepted});
  if (!accepted) return {report};
  return {report,opcode:proposed.flatMap(({lines},k)=>k ? ["BEGIN KERNEL",...lines] : lines),
    changed:replacements.map(Boolean)};
}

function fold(code,lines) {
  const known=new Map(), result=lines.slice();
  let changed=false;
  for (const [i,s] of code.entries()) {
    if (!localStep(s,known)) { known.clear(); continue; }
    const n=literal(s);
    if (n!==undefined) known.set(s.name,n);
    else if (s.op==="mul" || (s.arithmetic && ["ADD","SUB","MUL"].includes(s.function))) {
      const read=t=>t.startsWith("@") ? known.get(t.slice(1)) : literal({op:"assign",source:t});
      const name=s.name??s.target.slice(1);
      const left=s.op==="mul" ? known.get(s.name) : read(s.operand);
      const right=s.op==="mul" ? known.get(s.source) : read(s.addend);
      const value=s.function==="ADD" ? left+right : s.function==="SUB" ? left-right : left*right;
      if (known.has(name) && Number.isSafeInteger(value)) {
        result[i]="= "+name+", ("+value+")";
        known.set(name,value);
        changed=true;
      } else known.delete(name);
    } else known.clear();
  }
  return changed ? result : null;
}

function compact(code,lines) {
  const written=new Set(), dead=new Set();
  for (let i=code.length-1;i>=0;--i) {
    const s=code[i];
    if (literal(s)===undefined) written.clear();
    else if (s.op==="assign" && written.has(s.name)) dead.add(i);
    else written.add(s.name);
  }
  return dead.size ? lines.filter((_,i)=>!dead.has(i)) : null;
}

function product(code,lines) {
  const [loop,mul,next,out]=code.slice(-4);
  if (loop?.op!=="for" || !/^(?:1|\(1\))$/.test(loop.start) || mul.op!=="mul" ||
      next.op!=="next" || next.name!==loop.name || mul.source!==loop.name ||
      mul.name===loop.name || out.output!=="@"+mul.name ||
      [mul.name,loop.name].includes(loop.limit) ||
      !code.slice(2,-4).every(s=>["add-stream","assign","mul"].includes(s.op))) return;
  const result=lines.slice();
  result[result.length-4]="FOR ["+loop.name+"], (2), "+loop.limit;
  return result;
}

function candidates(parent) {
  const variants=[];
  for (const pass of [fold,compact,product]) {
    for (const base of [parent,...variants]) {
      const opcode=pass(base.kernels[0],base.genotype);
      if (!opcode) continue;
      const child=createCell({name:parent.name,opcode});
      if (child.memoizable) variants.push(child);
    }
  }
  return variants;
}

function backlog(parent) {
  let total=0;
  for (const ports of [parent.runtime.input,parent.runtime.output])
    for (const channel of ports) if (channel)
      total+=channel.bytes;
  return total;
}

// No live I/O, clock, shared memory or Machine callbacks during replay.
function evaluate(cell,rows,pending) {
  const bytes=encodeValue({type:"cell-code",code:cell.genotype.join("; ")+";"}).length;
  let steps=0,peak=0,fifo=0;
  let waiting=pending+rows.reduce((n,r)=>n+encodeValue(r.input).length,0);
  const started=process.cpuUsage();
  for (const {input,output} of rows) {
    if (!Number.isSafeInteger(Number(input)) || anomalous(output)) return;
    const memory=new Map(), before=steps;
    function count(step) {
      if (step.function!=="READ INPUT" && ++steps>100000) throw new RangeError("Fitness trial budget");
      let size=bytes;
      for (const v of memory.values()) {
        if (anomalous(v)) throw new Error("Anomaly in trial");
        size+=encodeValue(v).length;
      }
      peak=Math.max(peak,size);
    }
    function read(token) {
      if (/^@\w+$/.test(token)) return readRegister(memory,token.slice(1));
      if (/^-?\d+$/.test(token)) return token;
      throw new Error("Unsupported operand in trial");
    }
    let answer;
    for (const s of kernelSteps(cell.kernels[0].slice(1),memory,input,count)) {
      if (s.function==="OUTPUT") answer=read(s.output);
      else if (s.arithmetic && !s.guard && s.target.startsWith("@")) {
        memory.set(s.target.slice(1),arithmetic(s.function,read(s.operand),s.addend && read(s.addend)));
        count(s);
      } else return;
    }
    if (answer==null || !encodeValue(answer).equals(encodeValue(output))) return;
    fifo+=(steps-before+1)*waiting;
    waiting-=encodeValue(input).length;
  }
  const elapsed=process.cpuUsage(started);
  return {steps,cpu:elapsed.user+elapsed.system,memory:peak,fifo};
}

export function improves(a,b) {
  return a.steps<=b.steps && a.memory<=b.memory && a.fifo<=b.fifo &&
    a.cpu<=b.cpu+Math.floor(b.cpu/4)+CPU_MARGIN_US &&
    (a.steps<b.steps || a.memory<b.memory || a.fifo<b.fifo);
}

export function evolveKernel(parent,requested=false) {
  if ((!requested && (!parent.areas.Fitness || parent.runtime.disabled.includes("FITNESS"))) ||
      parent.areas.Fitness?.Mutation?.length || parent.areas.Kernel.length>1024) return null;
  if (!parent.memoizable) {
    try { return evolveConcurrent(parent); }
    catch { return null; }
  }
  if (parent.genotype.length!==parent.kernels[0].length) return null;
  const report={tested:0,before:0,after:0,accepted:false};
  try {
    const variants=candidates(parent);
    if (!variants.length) return null;
    report.variants=variants.length;
    report.backlog=backlog(parent);
    const rows=parent.areas.Dream.filter(r=>!r.memoria && r.fissato && r.output!=null);
    if (!rows.length) return {report};
    const baseline=measureTrial(()=>evaluate(parent,rows,report.backlog));
    if (!baseline) return {report};
    report.tested=rows.length;
    let best=baseline,opcode;
    for (const variant of variants) {
      try {
        const trial=measureTrial(()=>evaluate(variant,rows,report.backlog));
        if (trial && improves(trial,baseline) && improves(trial,best)) {
          best=trial;
          opcode=variant.genotype;
        }
      } catch {
        // An invalid variant cannot prevent evaluation of the next one.
      }
    }
    Object.assign(report,{before:baseline.steps,after:best.steps,accepted:!!opcode,baseline,best});
    return {report,opcode};
  } catch {
    return {report};
  }
}
