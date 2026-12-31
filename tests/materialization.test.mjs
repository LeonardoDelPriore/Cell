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

test("=>+ include la trama una volta, 42 rimane nella FIFO finale",async()=>{
  const p=program("[A]({Kernel: INPUT; OUTPUT = 42;})\n[B]({Kernel: OUTPUT = INPUT;})\n[C]({Kernel: OUTPUT = INPUT;})\n[RETE] = (A),(B),(C)\n[GENERATORE] =>+ [RETE]\n[GENERATORE] =>+ [RETE]");
  await p.start();
  assert.deepEqual(p.get("GENERATORE").places,["RETE"]);
  assert.equal(p.get("GENERATORE").ordinatore,"1..n");
  assert.deepEqual(p.machine.fifoData(p.get("C").runtime.output[0]),["42"]);
  assert.equal(p.cells.length,5);
});

test("=>+() ignora NULL e congela scalari, domini e strutture indipendenti",async()=>{
  const p=program("[S]({Kernel: OUTPUT = INPUT; SLEEP;})\n[S] =>+() [T]");
  await p.send("S",null);
  const target=p.get("T");
  assert.equal(target.places.length,0);
  assert.equal(target.runtime.input[0].fifo.length,0);
  const value={data:{x:"42"}};
  const typed={type:"cell-number",domain:"BYTE",value:"9"};
  for (const data of ["42",typed,value,"0"]) await p.send("S",data);
  value.data.x="changed";
  const expected=["42",typed,{data:{x:"42"}},"0"];
  assert.equal(target.places.length,4);
  for (const [i,cell] of target.placeCells.entries()) {
    assert.deepEqual(p.machine.read(cell,"DREAM[0]"),expected[i]);
    await p.send(cell.name,null);
    assert.deepEqual(p.machine.read(cell,"OUTPUT"),expected[i]);
  }
});

test("=>+[] richiede cellule già costruite, ogni coppia crea una trama distinta",async()=>{
  for (const [op,n] of [["=>+[]",0],["=>+() =>+[]",3]]) {
    const p=program("[S]({Kernel: OUTPUT = INPUT; SLEEP;})\n[S] "+op+" [T]");
    for (const v of ["10","20","30"]) await p.send("S",v);
    const tissue=p.get("T");
    assert.equal(tissue.places.length,n);
    assert.equal(new Set(tissue.places).size,n);
    if (!n) continue;
    assert.deepEqual(tissue.placeCells.map(t=>t.placeCells[0].areas.Dream[0].output),["10","20","30"]);
    const state=JSON.parse(JSON.stringify(await p.execution.freeze()));
    const restored=restoreExecution(state,{autonomous:false});
    restored.thaw();
    const t=restored.machine.names.get("T");
    await runStimulatedCell(t,null,restored.deliver);
    assert.equal(restored.machine.read(t.placeCells[2].placeCells[0],"OUTPUT"),"30");
  }
});

test("OUTPUT = CELL conserva i Kernel e il Dream senza copiare SIGNAL o FIFO",async()=>{
  const p=program("[Madre]({Kernel: INPUT; DREAM[0] = SIGNAL; OUTPUT = CELL; SLEEP;}{Kernel: SLEEP;})\n[Madre] =>+() [Colonia]");
  await p.send("Madre","42");
  const child=p.get("Colonia").placeCells[0], parent=p.get("Madre");
  // INPUT and INPUT[1] have identical Dictionary operands.
  for(const key of parent.kernelKeys)
    assert.deepEqual(p.machine.read(child,"KERNEL["+key+"]"),p.machine.read(parent,"KERNEL["+key+"]"));
  assert.equal(child.kernels.length,2);
  assert.equal(child.parentId,parent.parentId);
  assert.equal(child.runtime.origin,parent.runtime.origin);
  assert.notEqual(child.runtime.address,parent.runtime.address);
  assert.equal(child.runtime.state,"BIRTH");
  assert.equal(p.machine.read(child,"SIGNAL"),null);
  assert.equal(p.machine.read(child,"DREAM[0]"),"42");
  p.machine.writeMemory(parent,"DREAM[0]","10");
  assert.equal(p.machine.read(child,"DREAM[0]"),"42");
  assert.ok(child.runtime.output.every(channel=>channel.fifo.length===0));
});

test("KERNEL[2] trasferisce soltanto il codice selezionato",async()=>{
  const p=program("[Madre]({Kernel: OUTPUT = KERNEL[2]; SLEEP;}{Kernel: OUTPUT = 42; SLEEP;})\n[Madre] =>+() [Colonia]");
  await p.send("Madre",null);
  const child=p.get("Colonia").placeCells[0];
  assert.deepEqual(child.genotype,["OUTPUT = 42","SLEEP"]);
  await p.send(child.name,"1");
  assert.equal(p.machine.read(child,"OUTPUT"),"42");
});

for (const op of ["()=>","[]=>"]) test(op+" applica la regola del Dream a tutti i livelli",async()=>{
  const p=program("[A]({Kernel: INPUT; OUTPUT = DREAM[0]; SLEEP;})\n[Modulo](1..n)=(A)\n[Sistema](1..n)=[Modulo]\n[Trasporto]({Kernel: OUTPUT = INPUT; SLEEP;})\n[Sistema] "+op+" [Trasporto]\n[Trasporto] =>+[] [Ricezione]");
  for(const name of ["A","Modulo","Sistema"]) p.machine.writeMemory(p.get(name),"DREAM[0]",name);
  await p.start();
  const copy=p.get("Ricezione").placeCells[0], module=copy.placeCells[0], a=module.placeCells[0];
  assert.equal(p.machine.read(copy,"DREAM[0]"),op==="[]=>"?"Sistema":null);
  assert.equal(p.machine.read(module,"DREAM[0]"),op==="[]=>"?"Modulo":null);
  assert.equal(p.machine.read(a,"DREAM[0]"),"A");
  assert.equal(p.machine.read(p.get("Modulo"),"DREAM[0]"),"Modulo");
  await runStimulatedCell(p.get("Ricezione"),null,p.execution.deliver);
  assert.equal(p.machine.read(a,"OUTPUT"),"A");
  assert.equal(p.get("A").runtime.deliveries,0);
});

test("una trama dinamica si può ritrasmettere a ogni inserimento",async()=>{
  const p=program("[S]({Kernel: OUTPUT = INPUT; SLEEP;})\n[S] =>+() =>+[] [T]\n[T] []=> [Canale]\n[Canale] =>+[] [Destinazione]");
  for (const value of ["10","20"]) await p.send("S",value);
  const copies=p.get("Destinazione").placeCells;
  assert.deepEqual(copies.map(t=>t.places.length),[1,2]);
  assert.equal(copies[1].placeCells[1].placeCells[0].areas.Dream[0].output,"20");
  assert.notEqual(copies[0].placeCells[0],copies[1].placeCells[0]);
});

test("il distacco dinamico mantiene in vita la cellula e lascia gli altri posti",async()=>{
  const p=program("[A]({Kernel: OUTPUT = INPUT; SLEEP;})\n[B]({Kernel: OUTPUT = INPUT; SLEEP;})\n[A] =>+() [T]\n[B] =>-() [T]");
  await p.send("A","1");
  await p.send("A","2");
  const second=p.get("T").placeCells[1];
  await p.send("B",null);
  assert.equal(p.get("T").places.length,2);
  await p.send("B","8");
  assert.equal(p.get("T").places.length,1);
  assert.equal(p.get(second.name),second);
  assert.equal(second.runtime.retired,false);
  await runStimulatedCell(p.get("T"),null,p.execution.deliver);
  assert.equal(p.machine.read(p.get("T").placeCells[0],"OUTPUT"),"1");
});

test("due sottotrame trasportate conservano una sola istanza condivisa",async()=>{
  const p=program(`[A]({Kernel: SLEEP;})
[B]({Kernel: SLEEP;})
[G]({Kernel: SLEEP;})
[Sinistra](1..+..k-1..2) = (A),(B)
[Sinistra] =>+ (G)
[Destra](1..n) = (A)
[Radice](n) = [Sinistra],[Destra]
[Canale]({Kernel: OUTPUT = INPUT; SLEEP;})
[Radice] []=> [Canale]
[Canale] =>+[] [Ricezione]`);
  p.machine.writeMemory(p.get("A"),"DREAM[0]","11");
  await p.start();
  const copy=p.get("Ricezione").placeCells[0];
  const [left,right]=copy.placeCells;
  assert.equal(left.placeCells[0],right.placeCells[0]);
  assert.notEqual(left.placeCells[0],p.get("A"));
  assert.deepEqual(left.growth,p.get("Sinistra").growth);
  p.machine.writeMemory(p.get("A"),"DREAM[0]","88");
  assert.equal(p.machine.read(right.placeCells[0],"DREAM[0]"),"11");
});
