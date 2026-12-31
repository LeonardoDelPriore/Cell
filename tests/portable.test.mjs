import {deviceText} from "../src/cellc/device-text.mjs";
import {stream} from "../src/cellc/numbers.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell,connect,openThreads} from "../src/cellc/cell.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";
import {genomeOf,materialize} from "../src/cellc/genome.mjs";
import {encodeValue,decodeValue,executableCode} from "../src/cellc/cell1.mjs";

function machineOf(source) {
  const r=compileSource(source);
  const cells=openThreads(connect(r.map(createCell),r.entry,r.routes));
  return prepareExecution({cells}).machine;
}
const wire=x=>decodeValue(encodeValue(x));
test("CELL/1 reconstructs shared membership, typed ports, Kernel keys and collective Dream",()=>{
  const machine=machineOf(`
[B]({Kernel: INPUT; SLEEP;}{Kernel: SLEEP;})
[L](1..n)=(B)
[R](1..n)=(B)
[System](1..n)=[L],[R]`);
  const root=machine.names.get("System");
  const packet=genomeOf(root,true);
  const b=packet.genome.members[0];
  const byte={type:"cell-number",domain:"BYTE",value:"1"};
  b.kernelKeys=["1",byte];
  b.input=["1",byte];
  const anomaly={type:"cell-number",domain:null,value:"1",anomaly:{1:{code:"DIVISION_BY_ZERO"}}};
  b.dream=[{input:"1",output:anomaly},{input:"BYTE(1)",output:"22"}];
  packet.genome.members.at(-1).dream=[{input:"8",output:"91"}];
  const bytes=encodeValue(packet);
  assert(!bytes.includes(Buffer.from("System")));
  const payload=decodeValue(bytes);
  assert.deepEqual(encodeValue(payload),bytes);
  let i=0;
  const copy=materialize(payload,"=>+[]",()=>"Local"+(++i));
  const [left,right]=copy.root.placeCells;
  assert.equal(left.placeCells[0],right.placeCells[0]);
  assert.equal(copy.root.areas.Dream[0].output,"91");
  const first=copy.members[0];
  assert.deepEqual(first.dream[0].output,anomaly);
  assert.deepEqual(first.dream.map(x=>x.input),["1","BYTE(1)"]);
  assert.deepEqual(first.kernelKeys,["1",byte]);
  assert.deepEqual(first.input,["1",byte]);
});
test("CELL/1 decodes the portable Kernel instructions of every common example",()=>{
  for (const name of readFileSync("native/examples.txt","utf8").trim().split(/\r?\n/).concat("clone-dream","clone-input","bridge","cicli-remoti","kernel-remoti")) {
    const machine=machineOf(readFileSync("examples/"+name+".cell","utf8"));
    for (const cell of machine.names.values()) {
      if (cell.ordinatore) continue;
      const decoded=executableCode(wire(genomeOf(cell,true)));
      assert.equal(decoded.genome.members[0].device??null,cell.device??null,name);
      assert.equal(decoded.genome.members[0].opcode.length,cell.genotype.length,name);
    }
  }
});
test("CELL/1 conserva i blocchi STREAM nel Dream e nel codice del Kernel",()=>{
  for (const text of ["Pippo","è🌍","","123","a;b"]) {
    const input=stream(text);
    const packet=encodeValue(input);
    assert.equal(packet[0],42);
    const result=decodeValue(packet);
    assert.deepEqual(result,input);
    assert.equal(deviceText(result),text);
    const source="[A]({Kernel: DREAM[1] = '"+text+"'; SLEEP;})";
    const cell=machineOf(source).names.get("A");
    const code=executableCode(wire(genomeOf(cell,true))).genome.members[0].opcode;
    assert.ok(code.join(" ").includes("'"+text+"'"));
  }
});

test("CELL/1 mantiene i riferimenti ai Kernel separati dal loro codice",()=>{
  const code="WAIT STATE(KERNEL[BYTE(2)]) == WAITING; SLEEP KERNEL[2]; WAKE KERNEL[BYTE(2)]; OUTPUT = PREVIOUS STATE(KERNEL[2]); OUTPUT = NEXT STATE(KERNEL[2]);";
  const decoded=executableCode(wire({type:"cell-code",code}));
  assert.equal(decoded.code,code.replace("WAITING","8"));
});

test("CELL/1 preserva gli operandi di CLONE senza risolverli in compilazione",()=>{
  for (const arg of ["'🌍2'","DREAM[1]","INPUT[2]","SIGNAL[2]","BYTE(2)","NULL"]) {
    const code="CLONE "+arg+"; SLEEP;";
    const decoded=executableCode(wire({type:"cell-code",code}));
    assert.equal(decoded.code,code);
  }
});

test("CELL/1 distingue veti persistenti, comandi espliciti e NOT aritmetico",()=>{
  const code="NOT CLONE; NOT FITNESS; NOT APOPTOSIS; NOT SLEEP; NOT MIGRATION; CLONE; FITNESS; APOPTOSIS; NOT DREAM[1];";
  assert.equal(executableCode(wire({type:"cell-code",code})).code,code);
});

test("CELL/1 rejects unknown instructions and invalid membership before attachment",()=>{
  const packet=genomeOf(machineOf("[A]({Kernel: SLEEP;})\n[T](1..n)=(A)").names.get("T"),true);
  packet.genome.members.at(-1).places=[99];
  assert.throws(()=>encodeValue(packet),/membro/);
  const raw=encodeValue({type:"cell-code",code:"SLEEP;"});
  const i=raw.indexOf(Buffer.from([5,0,1,9]));
  assert(i>0);
  raw[i+3]=255;
  let created=0;
  assert.throws(()=>materialize(decodeValue(raw),"=>+()",()=>String(++created)),/primitiva/);
  assert.equal(created,0);
});

test("CELL/1 conserva le posizioni dei simboli e le sorgenti della raccolta",()=>{
  const text=machineOf("[Parola] = ('a,éa')");
  const image=executableCode(wire(genomeOf(text.names.get("Parola"),true))).genome;
  const places=image.members.at(-1).places;
  assert.equal(places.length,4);
  assert.equal(places[0],places[3]);
  assert.deepEqual(places.map(i=>image.members[i].opcode[0]),["('a')","(',')","('é')","('a')"]);
  const network=machineOf("[Rete](n-1=n) = (4),(8),(+)");
  const collection=executableCode(wire(genomeOf(network.names.get("Rete"),true))).genome;
  assert.equal(collection.members.at(-1).places.length,3);
});
