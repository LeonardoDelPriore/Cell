import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readDictionary,writeDictionary,getEntry,putEntry,deleteEntry,numberKey,sequence} from "../src/cellc/dictionary.mjs";
import {encodeValue,decodeValue,executableCode} from "../src/cellc/cell1.mjs";
import {arities} from "../src/cellc/operands.mjs";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell,connect,openThreads} from "../src/cellc/cell.mjs";
import {Bridge} from "../src/cellc/bridge.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";

test("la replica trasporta solo i nomi esterni richiesti dal Genome",async()=>{
  const records=compileSource("[Source]({Kernel: SLEEP;})\n[Receiver]({Kernel: IF OUTPUT(Source) == 1 : OUTPUT = 2; SLEEP;})");
  const cells=openThreads(connect(records.map(createCell),records.entry,records.routes));
  const {machine}=prepareExecution({cells});
  const bridge=new Bridge();
  bridge.send=async (_,message)=>message;
  const message=await bridge.session().install("M2",machine.names.get("Receiver"),undefined,undefined,undefined,machine.bindings);
  assert.deepEqual(message.names,[[machine.bindings.get("Source"),"Source"]]);
  assert.ok(executableCode(message.genome,new Map(message.names)).genome.members[0].opcode);
  assert.ok(!encodeValue(message.genome).includes(Buffer.from("Source")));
});

const map=(...values)=>({domain:4,pairs:values.map((v,i)=>[numberKey(i+1),v])});
const byte=n=>({...numberKey(n),domain:2});
const code=text=>readDictionary(encodeValue({type:"cell-code",code:text}));
test("CELL/1: C e Node condividono le cardinalità di ogni primitiva",()=>{
  const header=readFileSync("native/operands.inc","utf8");
  const rules=[...header.matchAll(/CELL_ARITY\((\d+), (\d+), (-?\d+)\)/g)].map(m=>m.slice(1).map(Number));
  assert.deepEqual(rules,arities);
  for(const [op,min,max] of arities){
    const ref=n=>({domain:13,pairs:[[{...numberKey(op),domain:5},map(...Array(n).fill(numberKey(1)))]]});
    const valid=ref(min);
    const nested=()=>code("SLEEP;").pairs[0][1];
    if([1,8,16].includes(op)) valid.pairs[0][1].pairs[0][1]=nested();
    if(op===8) valid.pairs[0][1].pairs[1][1]=nested();
    const bytes=writeDictionary(valid);
    assert.deepEqual(writeDictionary(readDictionary(bytes)),bytes);
    if(min) assert.throws(()=>writeDictionary(ref(min-1)));
    if(max!==-1) assert.throws(()=>writeDictionary(ref(max+1)));
  }
});

test("ordine naturale, chiavi composte, domini a 64 bit e anomalie indipendenti",()=>{
  const value=map(),marked={...byte(1),anomaly:map(numberKey(7))};
  putEntry(value,numberKey(9),numberKey(10));
  putEntry(value,marked,numberKey(11));
  putEntry(value,numberKey(1),numberKey(12));
  putEntry(value,map(byte(2)),{domain:0xffffffffffffffffn,bytes:Buffer.from([1,0,9])});
  putEntry(value,byte(1),{...numberKey(88),anomaly:map(byte(7),byte(6))});
  const data=writeDictionary(value,{file:true});
  const tree=readDictionary(data,{file:true});
  assert.deepEqual(writeDictionary(tree,{file:true}),data);
  assert.deepEqual(tree.pairs.map(([k])=>k.domain),[1,2,1,4]);
  assert.equal(getEntry(tree,byte(1)).anomaly.pairs.length,2);
  assert.equal(tree.pairs[1][0].anomaly.pairs.length,1);
  assert.equal(getEntry(tree,map(byte(2))).domain,0xffffffffffffffffn);
  deleteEntry(tree,byte(1)); putEntry(tree,byte(1),numberKey(15));
  assert.deepEqual(tree.pairs.map(([k])=>k.domain),[1,1,4,2]);
  tree.pairs.push([marked,byte(9)]);
  assert.throws(()=>writeDictionary(tree));
});

test("mutazione di un operando senza sorgente e rifiuto di riferimenti malformati",()=>{
  const root=code("IF INPUT == 1 : OUTPUT = 7; SLEEP;");
  const [first]=sequence(root,6);
  const [,body]=sequence(first.pairs[0][1]);
  const operands=body.pairs[0][1];
  putEntry(operands,numberKey(2),byte(42));
  const packet=decodeValue(writeDictionary(root));
  assert.equal(executableCode(packet).code,"IF INPUT[1] == 1 : OUTPUT = BYTE(42); SLEEP;");
  operands.pairs[0][0]=byte(1);
  assert.throws(()=>writeDictionary(root));
  assert.throws(()=>decodeValue(Buffer.from([6,0,2,0,0])));
  assert.throws(()=>decodeValue(Buffer.from([4,0,0])));
});

test("RNA letterale trasporta il codice annidato nel dominio CODE",()=>{
  const bytes=encodeValue({type:"RNA",code:"OUTPUT = 42; SLEEP;"});
  const data=decodeValue(bytes);
  assert.equal(data.type,"RNA");
  assert.equal(data.code.domain,6);
  assert.equal(executableCode(data.code).code,"OUTPUT = 42; SLEEP;");
  assert.ok(!bytes.includes(Buffer.from("OUTPUT =")));
});

test("un letterale contenente punto e virgola resta un solo operando",()=>{
  const text="OUTPUT = 'è;🪐'; SLEEP;";
  assert.equal(executableCode(decodeValue(writeDictionary(code(text)))).code,text);
});

test("CELL, KERNEL e RNA usano Dictionary anche nel processo di origine",()=>{
  const records=compileSource("[S]({Dream: 1 = 'a;b';}{Kernel: CLONE DREAM[1]; SLEEP;})");
  const cells=openThreads(connect(records.map(createCell),records.entry,records.routes));
  const {machine}=prepareExecution({cells});
  const cell=machine.names.get("S");
  for(const value of [machine.read(cell,"CELL"),machine.read(cell,"KERNEL[1]"),machine.read(cell,"RNA(KERNEL[1])").code]){
    assert.equal(value.domain,6);
    const tree=readDictionary(encodeValue(value));
    assert.equal(tree.domain,6);
    assert.ok(tree.pairs.length);
    assert.deepEqual(writeDictionary(tree),encodeValue(value));
  }
});
