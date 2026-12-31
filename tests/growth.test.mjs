import test from "node:test";
import assert from "node:assert/strict";
import { compileSource } from "../src/cellc/compile.mjs";
import { connect, createCell, openThreads, runLiving, runStimulatedCell } from "../src/cellc/cell.mjs";
import { prepareExecution, restoreExecution } from "../src/cellc/run.mjs";

function program(source) {
  const records=compileSource(source);
  const cells=openThreads(connect(records.map(createCell),records.entry,records.routes));
  const loaded={cells};
  const execution=prepareExecution(loaded);
  const {machine,deliver}=execution;
  return {cells,machine,execution,get:name=>machine.names.get(name),
    start:()=>runLiving(cells,null,deliver,records.entry),
    send:(name,value)=>deliver(machine.names.get(name),name,value)};
}
const topology=p=>p.get("T").placeCells.flatMap(c=>c.entanglements.output.flatMap(o=>
  (o.passages??[]).map(e=>c.name+(e.feedback?".":">")+e.to.name))).sort();
const base=(order,extra="")=>`[T](${order}) = (A),(B)
${extra}
[S]({Kernel: OUTPUT = INPUT; SLEEP;})
[R]({Kernel: OUTPUT = INPUT; SLEEP;})
[S] =>+() [T]
[R] =>-() [T]`;
const add=names=>[...names].map(n=>"[T] =>+ ("+n+")").join("\n");

test("innesto a caldo e ripristino A B",async()=>{
  const p=program("[A]({Kernel: INPUT; OUTPUT = 1; SLEEP;})\n[B]({Kernel: OUTPUT = INPUT; SLEEP;})\n"+base("1..+..k..2"));
  const run=async value=>{
    await runStimulatedCell(p.get("T"),null,p.execution.deliver);
    assert.equal(p.machine.read(p.get("B"),"OUTPUT"),value);
  };
  await run("1");
  await p.send("S","7");
  await run("7");
  await p.send("R","1");
  assert.deepEqual(topology(p),["A>B"]);
  await run("1");
});

test("k-1, rimozione relativa ed esplicita, anche dopo ripristino",async()=>{
  const p=program(base("1..+..k-1..2",add("GHIJG")+"\n[Q]({Kernel: OUTPUT = INPUT; SLEEP;})\n[Q] =>-(G) [T]"));
  assert.deepEqual(topology(p),["A>H","G>B","H>I","I>J","J>G"]);
  const restored=restoreExecution(JSON.parse(JSON.stringify(await p.execution.freeze())),{autonomous:false});
  restored.thaw();
  const q={get:name=>restored.machine.names.get(name)};
  await restored.deliver(q.get("R"),"R","1");
  assert.deepEqual(topology(q),["A>H","G>B","H>I","I>G"]);
  await restored.deliver(q.get("Q"),"Q","1");
  assert.deepEqual(topology(q),["A>H","H>I","I>B"]);
});

test("k-2 e offset oltre la lunghezza, distacco in compilazione",()=>{
  assert.deepEqual(topology(program(base("1..+..k-2..2",add("GHIJK")))),["A>I","G>B","H>G","I>J","J>K","K>H"]);
  assert.deepEqual(topology(program(base("1..+..k-99..2",add("GHI")+"\n[T] =>-()\n[T] =>-(G)"))),["A>H","H>B"]);
});

test("ramo vuoto, ingressi indipendenti e FIFO preesistente",async()=>{
  const p=program(base("1..(2..3,4..5,+),6").replace("(A),(B)","(A),(B),(C),(D),(E),(F)"));
  const f=p.get("F"), inputs=()=>f.entanglements.input.map(i=>i.from.name);
  assert.deepEqual(inputs(),["C","E"]);
  const fifo=f.runtime.input[1].fifo;
  fifo.push("42");
  await p.send("S","7");
  assert.deepEqual(inputs(),["C","E",p.get("T").places.at(-1)]);
  await p.send("R","1");
  assert.deepEqual(inputs(),["C","E"]);
  assert.deepEqual(f.runtime.input[1].fifo,["42"]);
});

test("ordini diversi, una sola G e due percorsi distinti",()=>{
  const p=program(base("1..(2..+..k..3,4..+..k-1..5)..6",add("GHI")).replace("(A),(B)","(A),(B),(C),(D),(E),(F)"));
  assert.deepEqual(topology(p),["A>B","A>D","B>G","C>F","D>H","E>F","G>E","G>H","H>I","H>I","I>C","I>G"]);
  assert.equal(p.get("G").entanglements.input.length,2);
});
test("feedback sul primo membro del sotto-ordinatore",async()=>{
  const p=program(base("1..(+..k.)..2",add("GH")));
  assert.deepEqual(topology(p),["A>G","G>H","H.G"]);
  await p.send("R","1");
  assert.deepEqual(topology(p),["A>G","G.G"]);
  await p.send("R","1");
  assert.deepEqual(topology(p),["A>B"]);
});

test("il bypass ripristinato conserva INPUT e inoltra OUTPUT già pieno",async()=>{
  const p=program("[A]({Kernel: SLEEP;})\n[B]({Kernel: SLEEP;})\n"+base("1..+..k..2",add("G")));
  const a=p.get("A"), b=p.get("B"), g=p.get("G"), m=p.machine;
  for (const [cell,side,values] of [[a,"output",["30","40"]],[b,"input",["10","20"]],[g,"input",["50"]],[g,"output",["60"]]])
    for (const v of values) m.enqueue(cell.runtime[side][0],v,cell,side);
  await p.send("R","1");
  await p.execution.drain();
  assert.deepEqual(m.fifoData(a.runtime.output[0]),[]);
  assert.deepEqual(m.fifoData(b.runtime.input[0]),["10","20","30","40"]);
  assert.deepEqual(m.fifoData(g.runtime.input[0]),["50"]);
  assert.deepEqual(m.fifoData(g.runtime.output[0]),["60"]);
});

test("ADDRESS conserva entrambe le code anche con sgancio prima della consegna",async()=>{
  const p=program("[A]({Kernel: SLEEP;})\n[B]({Kernel: SLEEP;})");
  const a=p.get("A"), b=p.get("B"), m=p.machine;
  const connectTo=address=>m.rewire(a,"ADDRESS(OUTPUT[1])",address);
  connectTo(b.runtime.address);
  m.enqueue(b.runtime.input[0],"10",b,"INPUT");
  m.enqueue(a.runtime.output[0],"20",a,"OUTPUT");
  connectTo(null);
  m.enqueue(a.runtime.output[0],"30",a,"OUTPUT");
  connectTo(b.runtime.address);
  connectTo(null);
  await p.execution.drain();
  assert.deepEqual(m.fifoData(a.runtime.output[0]),["20","30"]);
  assert.deepEqual(m.fifoData(b.runtime.input[0]),["10"]);
  connectTo(b.runtime.address);
  await p.execution.drain();
  assert.deepEqual(m.fifoData(b.runtime.input[0]),["10","20","30"]);
  assert.deepEqual(m.fifoData(a.runtime.output[0]),[]);
});

for (const [operator,remaining] of [["=>-()",["H","J"]],["=->()",["I","J"]]]) {
  test(operator+" distingue posizione relativa e testa su rami condivisi",async()=>{
    for (const [left,right] of [["k","k-1"],["k-1","k"]]) {
      const order=`1..(2..+..${left}..3,4..+..${right}..5)..6`;
      const source=base(order,add("GHIJ")+"\n[T] =>-(G)").replace("(A),(B)","(A),(B),(C),(D),(E),(F)");
      const compiled=program(source+"\n[T] "+operator);
      assert.deepEqual(compiled.get("T").places.slice(6),remaining);
      const live=program(source.replace("[R] =>-()", "[R] "+operator));
      await live.send("R","1");
      assert.deepEqual(live.get("T").places.slice(6),remaining);
      assert.deepEqual(topology(live),topology(compiled));
      assert.equal(topology(live).filter(e=>e===remaining.join(">")).length,2);
    }
  });
}
test("=->() segue la testa logica anche prima del distacco di G",()=>{
  const p=program(base("1..+..k-1..2",add("GHIJ")+"\n[T] =->()"));
  assert.deepEqual(topology(p),["A>I","G>B","I>J","J>G"]);
});
test("=->() sulla sequenza predefinita e sulla sequenza vuota",async()=>{
  const p=program("[T] = (A),(B)\n[R]({Kernel: OUTPUT = INPUT; SLEEP;})\n[R] =->() [T]");
  await p.send("R","1");
  assert.deepEqual(p.get("T").places,["B"]);
  await p.send("R","1");
  await p.send("R","1");
  assert.deepEqual(p.get("T").places,[]);
});

test("la sequenza torna a inviare dopo il distacco della testa e lo svuotamento",async()=>{
  const p=program("[S]({Kernel: OUTPUT = INPUT; SLEEP;})\n[R]({Kernel: OUTPUT = INPUT; SLEEP;})\n[B]({Kernel: OUTPUT = INPUT; SLEEP;})\n[S] =>+() [T] = [B]\n[R] =->() [T] = [B]");
  await p.send("S","10");
  await p.send("S","20");
  await p.send("R","1");
  assert.equal(p.machine.read(p.get("B"),"OUTPUT"),"20");
  await p.send("R","1");
  await p.send("S","30");
  assert.equal(p.machine.read(p.get("B"),"OUTPUT"),"30");
});

test("=>-() usa l'offset massimo e scollega I da entrambi i rami",async()=>{
  for (const [left,right] of [["k-1","k-2"],["k-2","k-1"]]) {
    const order=`1..(2..+..${left}..3,4..+..${right}..5)..6`;
    const source=base(order,add("GHIJ")+"\n[T] =>-(H)").replace("(A),(B)","(A),(B),(C),(D),(E),(F)");
    const live=program(source);
    assert.deepEqual(topology(live),["A>B","A>D","B>I","C>F","D>I","E>F","G>C","G>E","I>J","I>J","J>G","J>G"]);
    const expected=["A>B","A>D","B>J","C>F","D>J","E>F","G>C","G>E","J>G","J>G"];
    const compiled=program(source+"\n[T] =>-()");
    assert.deepEqual(topology(compiled),expected);
    // Older checkpoints cached the first declared offset.
    live.get("T").growth.primary=1;
    await live.send("R","1");
    assert.deepEqual(topology(live),expected);
    assert.equal(live.get("I").entanglements.input.length,0);
    assert.equal(live.get("I").entanglements.output.length,0);
  }
});

test("=+>() inserisce in testa anche dopo un checkpoint",async()=>{
  const p=program(base("1..+..k-1..2").replace("[S] =>+()", "[S] =+>()"));
  await p.send("S","10");
  const restored=restoreExecution(JSON.parse(JSON.stringify(await p.execution.freeze())),{autonomous:false});
  restored.thaw();
  const t=restored.machine.names.get("T"), first=t.places[2];
  await restored.deliver(restored.machine.names.get("S"),"S","20");
  assert.equal(t.places[3],first);
  assert.deepEqual(topology({get:()=>t}),["A>"+t.places[2],t.places[2]+">"+first,first+">B"].sort());
});
