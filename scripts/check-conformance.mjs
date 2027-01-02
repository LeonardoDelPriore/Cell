// Differential checks. Keep source modules and mutable Node build files apart.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync} from "node:fs";
import {basename,join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {compileSource} from "../src/cellc/compile.mjs";
import {runProgram} from "../src/cellc/run.mjs";
import {getEntry,numberKey,ordinal,readDictionary,writeDictionary} from "../src/cellc/dictionary.mjs";
import {decodeValue} from "../src/cellc/cell1.mjs";
import {spelling,typed} from "../src/cellc/numbers.mjs";

const cli=resolve(process.argv[2] ?? "build/native/cell04");
const run=(...args)=>execFileSync(cli,args,{windowsHide:true,timeout:15000,encoding:"utf8",stdio:"pipe"});
const read=file=>readDictionary(readFileSync(file),{file:true});
const at=(node,i)=>getEntry(node,numberKey(i));
const pairs=node=>node?.pairs ?? [];
const nativeValue=node=>decodeValue(writeDictionary(node));
const key=node=>spelling(nativeValue(node));
const tag=(node,i)=>getEntry(node,{...numberKey(i),domain:16});
const states=["","BIRTH","RUNNING","SLEEP","CLONING","MIGRATION","FITNESS","APOPTOSIS","WAITING"];

// Event UUIDs, physical addresses and host clocks are local to the Machine.
// Compare ordered anomaly causes and operands, including the domain of each.
function nativeDatum(node) {
  const clean={...node,anomaly:undefined};
  const faults=pairs(node.anomaly).map(([,row])=>[
    tag(row,4).bytes.toString(),tag(row,5).bytes.toString(),
    nativeDatum(tag(row,1)),nativeDatum(tag(row,2))
  ]);
  return [spelling(nativeValue(clean)),faults];
}
function jsDatum(value) {
  const faults=Object.values(value?.anomaly ?? {}).map(a=>[
    a.code,a.operation,jsDatum(a.left),jsDatum(a.right)
  ]);
  return [typed(value) && !value.domain ? value.value : spelling(value),faults];
}
function nativeState(cell) {
  const entries=(field,convert)=>pairs(at(cell,field)).map(([k,v])=>[key(k),convert(v)]);
  const queues=field=>entries(field,q=>pairs(q).map(([,v])=>nativeDatum(v))).filter(([,q])=>q.length);
  return {kernels:entries(29,frame=>states[ordinal(at(frame,16))]),
    dream:entries(6,nativeDatum),input:queues(19),output:queues(20),
    signal:entries(21,nativeDatum),last:entries(22,nativeDatum)};
}
function jsState(machine,cell) {
  const queues=side=>{
    const {keys,snapshot}=machine.connectorBook(cell,side,undefined,false);
    return keys.map(k=>[k,Object.values(snapshot[k]).map(jsDatum)]).filter(([,q])=>q.length);
  };
  const last=side=>cell.runtime[side].filter(p=>p.last!=null)
    .map(p=>[spelling(p.key),jsDatum(p.last)]);
  return {kernels:cell.runtime.kernels.flatMap((slot,i)=>cell.implicit && !cell.kernels[i].length
      ? [] : [[spelling(cell.kernelKeys[i]),slot.state]]),
    dream:cell.areas.Dream.map(row=>[row.input,jsDatum(row.output)]),
    input:queues("INPUT"),output:queues("OUTPUT"),signal:last("input"),last:last("output")};
}
const cases=[
  {name:"duplicate ordered index",source:"a = 1\nb = 1\n[a](1..n) = (X)\n[b](1..n) = (Y)",reject:true},
  {name:"automatic index",source:"[T](1..n) = (A)\n= [0]",cells:1,tissues:1},
  {name:"reserved zero",source:"Zero = 0\n[Zero] = ('Z')\n[Next] = ('A')\n= [1]",cells:2,tissues:2},
  {name:"duplicate tissue index",source:"a = 1\nb = 1\n[a] = ('a')\n[b] = ('b')",reject:true},
  {name:"distinct direct outputs",source:"[S]({Kernel: INPUT; OUTPUT = 1; OUTPUT[2] = 2; SLEEP;})\n[A]({Kernel: OUTPUT = INPUT; SLEEP;})\n[B]({Kernel: OUTPUT = INPUT; SLEEP;})\n[S] = [A]\n[S] = [B]",state:["S","A","B"]},
  {name:"shared direct root",source:"[A]({Kernel: OUTPUT = 17; SLEEP;})\n[A] = [B]\n[A] = [C]",state:["A","cell0","cell1"]},
  {name:"nested input",source:"[A]({Kernel: INPUT; OUTPUT = 5; SLEEP;})\n[B]({Kernel: READ INPUT v; OUTPUT = SIGNAL; SLEEP;})\n[Outer](1..n) = (B)\n[A] = [Outer]\n[B] = [End]",state:["A","B","cell0"]},
  {name:"two kernels",source:"[X]({Kernel: INPUT; DREAM[1] = 4; SLEEP;}{Kernel: WAIT DREAM[1] == 4; OUTPUT = DREAM[1]; SLEEP;})\n= [X]",state:["X"]},
  {name:"unconnected null",source:"[X]({Kernel: INPUT; OUTPUT = NULL; OUTPUT = 42; OUTPUT = NULL; SLEEP;})\n= [X]",state:["X"]},
  {name:"dream and clone of branch",source:"[X]({Kernel: INPUT; DREAM[1][2] = 77; DREAM[2] = DREAM[1]; DREAM[1][2] = 8; OUTPUT = DREAM[2][2]; SLEEP;})\n= [X]",state:["X"]},
  {name:"unicode stream",source:"[X]({Kernel: INPUT; DREAM[1] = 'aé'; OUTPUT = DREAM[1][2]; SLEEP;})\n= [X]",state:["X"]},
  {name:"two distinct domains",source:"[X]({Kernel: INPUT; DREAM[BYTE(1)] = 9; DREAM[1] = 10; OUTPUT[1] = 10; OUTPUT[BYTE(1)] = 9; SLEEP;})\n= [X]",state:["X"]},
  {name:"anomaly stack",source:"[X]({Kernel: INPUT; DIV DREAM[1], 6, 0; DIV DREAM[1], 0; SLEEP;})\n= [X]",state:["X"]},
  {name:"implicit first stimulus",source:"[A]({Kernel: OUTPUT = 17; SLEEP;})\n[A] = [B]",state:["A","cell0"]},
  {name:"explicit passive",source:"[T](1..n) = (A),(B)\n= [T]",state:["A","B"]},
  {name:"anonymous repeated symbol",source:"[T] = ('abac')",cells:3,tissues:1},
  {name:"system sum",source:"[T](1..n) = (+)\n= [T]",state:["+"]},
  {name:"library member",source:"[R](1..n) = (Lib)\n= [R]",files:{"Lib.cell":"[Lib]({Kernel: INPUT; OUTPUT = 21; SLEEP;})"},state:["Lib"]},

  {name:"implicit members",source:"[Rete](1..n) = (Nuova),(Altra)",cells:2,tissues:1},
  {name:"one shared member",source:"[Rete](1..n) = (A),(B),(A)\n[Seconda](1..n) = (A),(C)",cells:3,tissues:2,
    membership:[[0,1,0],[0,2]]},
  {name:"case sensitive",source:"[T](1..n) = (Voce),(voce)",cells:2,tissues:1},
  {name:"bare label",source:"(Nuova)\n[Nuova]\n[Altra]",cells:2,tissues:2},
  {name:"implicit tissue",source:"[Vuota]",cells:1,tissues:1},
  {name:"alias",source:"Prima = 101\nalias = 101\n[Prima] = ('X')\n= [alias]",cells:1,tissues:1},
  {name:"numeric alias",source:"Prima = 101\n[Prima] = ('X')\n= [101]",cells:1,tissues:1},
  {name:"local lowercase",source:"[Strumento]\n= [Strumento]",files:{"strumento.cell":"[Strumento]({Kernel: INPUT; OUTPUT = 42; SLEEP;})"},state:["Strumento"]},
  {name:"local before system",source:"[T](1..n) = (+)\n= [T]",files:{"+.cell":"[+]({Kernel: INPUT; OUTPUT = 77; SLEEP;})"},state:["+"]},
  {name:"missing export",source:"[Modulo]",files:{"Modulo.cell":"[Altro]({Kernel: SLEEP;})"},reject:true},
  {name:"invalid module",source:"[Modulo]",files:{"Modulo.cell":"[Modulo]({Kernel: ???;})"},reject:true},
  {name:"duplicate constant",source:"nume = 3\nnume = 4\n[X]",reject:true},
  {name:"typed FIFO",source:"[A]({Kernel: INPUT; DREAM[1] = BYTE(7); OUTPUT[BYTE(1)] = DREAM[1]; OUTPUT[BYTE(1)] = 9; OUTPUT[1000] = 45; SLEEP;})\n= [A]",state:["A"]},
  {name:"anomaly",source:"[A]({Kernel: DIV DREAM[1], 4, 0; OUTPUT = DREAM[1]; SLEEP;})\n= [A]",state:["A"]},
  {name:"open input",source:"[A]({Kernel: INPUT; OUTPUT = 17; SLEEP;})\n= [A] = [Nuova]",state:["A","cell0"]},
  {name:"signal",source:"[A]({Kernel: INPUT; OUTPUT = 23; SLEEP;})\n[B]({Kernel: READ INPUT x; DREAM[2] = SIGNAL; OUTPUT = SIGNAL; SLEEP;})\n= [A] = [B]",state:["A","B"]},
];
// Optional extra scenarios are local trusted Cell programs, just like examples.
for (const file of process.argv.slice(3)) cases.push(...JSON.parse(readFileSync(file,"utf8")));
const dir=mkdtempSync(join(tmpdir(),"cell-conformance-"));
function compare(label,actual,expected) {
  assert.deepStrictEqual(actual,expected,label+"\nC: "+JSON.stringify(actual)+"\nJS: "+JSON.stringify(expected));
}
async function check(spec) {
  const {name,source,files={},reject,cells,tissues,state,membership}=spec;
  const root=mkdtempSync(join(dir,"case-")), file=join(root,"main.cell");
  const binary=join(root,"program.cellg"), snapshot=join(root,"machine.state");
  for (const [module,text] of Object.entries(files)) {
    assert.ok(module===basename(module) && /^[\w+-]+\.cell$/.test(module));
    writeFileSync(join(root,module),text);
  }
  writeFileSync(file,source);
  const js=()=>compileSource(source,{sourcePath:file});
  const c=()=>run("compile",file,binary,".");
  if (reject) {
    assert.throws(js);
    assert.throws(c,e=>e.status===1 && /Compilation failed/.test(e.stderr));
    return;
  }
  c();
  const program=read(binary), records=js();
  const groups=records.filter(r=>r.tissueIndex!=null);
  if (cells!=null) {
    assert.equal(pairs(at(program,2)).length,cells,"native cell count");
    assert.equal(records.length-groups.length,cells,"JS cell count");
    assert.equal(pairs(at(program,3)).length,tissues,"native tissue count");
    assert.equal(groups.length,tissues,"JS tissue count");
  }
  if (membership) {
    function layout(rows) {
      const ids=new Map();
      return rows.map(row=>row.map(id=>{
        if (!ids.has(id)) ids.set(id,ids.size);
        return ids.get(id);
      }));
    }
    const graph=pairs(at(program,3)).map(([,t])=>pairs(at(t,8)).map(([,v])=>ordinal(v)));
    const places=groups.map(r=>r.opcode.filter(s=>s.startsWith("=(")));
    assert.deepEqual(layout(graph),membership);
    assert.deepEqual(layout(places),membership);
  }
  if (!state) return;
  const result=await runProgram(source,join(root,"build"),undefined,{sourcePath:file,signal:AbortSignal.timeout(15000)});
  run("run",binary,snapshot,"500");
  const image=read(snapshot),instances=at(image,13);
  assert.equal(pairs(instances).length,state.length);
  const selected=state.map(label=>result.cells.find(c=>c.name===label));
  assert.ok(selected.every(Boolean),"missing Node cell in "+name);
  assert.equal(new Set(selected).size,state.length);
  assert.equal(result.cells.filter(c=>!c.ordinatore).length,state.length);
  const edges=pairs(at(image,26)).map(([,edge])=>[
    state[ordinal(at(edge,10))-1],state[ordinal(at(edge,11))-1]
  ]);
  const incoming=selected.flatMap(c=>c.entanglements.input
    .filter(b=>b?.from && selected.includes(b.from)).map(b=>[b.from.name,c.name]));
  compare(name+" routes",edges.sort(),incoming.sort());
  for(const [i,label] of state.entries()) {
    const cell=selected[i];
    const actual=nativeState(at(instances,i+1)),expected=jsState(result.machine,cell);
    // A missing cache entry reads as NULL. Never apply this to FIFO items:
    // a queued NULL must still occupy its position.
    for(const field of ["signal","last"]) {
      const keys=new Set([...actual[field],...expected[field]].map(([k])=>k));
      for(const row of [actual,expected]) {
        const cache=new Map(row[field]);
        row[field]=Array.from(keys,k=>[k,cache.get(k) ?? jsDatum(null)]);
      }
    }
    compare(label,actual,expected);
  }
}
let failed=0;
try {
  for (const spec of cases) {
    try { await check(spec); console.log("OK",spec.name); }
    catch(error) { failed++; console.error("FAIL",spec.name,error.message.slice(0,600)); }
  }
  let count=0;
  for (const folder of ["examples","native/examples"]) {
    for(const entry of readdirSync(folder).filter(n=>n.endsWith(".cell"))) {
      const sourcePath=resolve(folder,entry);
      try {
        compileSource(readFileSync(sourcePath,"utf8"),{sourcePath});
        run("compile",sourcePath,join(dir,"sample.cellg"),".");
        count++;
      } catch(error) { failed++; console.error("FAIL",entry,error.message.slice(0,240)); }
    }
  }
  console.log(cases.length,"scenarios;",count,"examples compiled by both engines;",failed,"failures");
  if (failed) process.exitCode=1;
} finally { rmSync(dir,{recursive:true,force:true}); }
