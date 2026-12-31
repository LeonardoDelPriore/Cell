import {deviceText} from "../src/cellc/device-text.mjs";
import {stream} from "../src/cellc/numbers.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {compileSource,dreamFromBackup,filesFor} from "../src/cellc/compile.mjs";
import {createCell,debugDream} from "../src/cellc/cell.mjs";
import {loadProgram,prepareExecution} from "../src/cellc/run.mjs";
import {instantOf,timeAt,ticks} from "../src/cellc/time.mjs";

function setup(source,now) {
  const cell = createCell(compileSource(source)[0]);
  const {deliver} = prepareExecution({cells:[cell]},undefined,{machine:{now},instruction:()=>{}});
  return () => deliver(cell,cell.name,null);
}

test("CIVIL viene caricata da Time.cell e si può ridefinire localmente",()=>{
  assert.throws(()=>compileSource("[A]({Kernel: OUTPUT = CIVIL(TIME, 'UTC');})"), /non ammessa/);
  const source = "[R](1..n) = (CIVIL)";
  const cells = compileSource(source);
  const code = cells.find(c=>c.name==="CIVIL").opcode;
  assert.ok(code.every(line=>!line.includes("LOOKUP")));
  assert.ok(code.some(line=>line.includes("FILTER (FOR VALUE[0] <=")));
  assert.ok(code.includes("FOR LAST"));
  assert.ok(code.some(line=>line.startsWith("CONCAT ")));
  assert.throws(()=>compileSource("[A]({Kernel: READ INPUT richiesta; LOOKUP locale IANA richiesta;})"), /tabella sconosciuta/);
  const localFiles = new Map([["CIVIL.cell","[CIVIL]({Kernel: OUTPUT = INPUT;})"]]);
  assert.deepEqual(compileSource(source,{localFiles}).find(c=>c.name==="CIVIL").opcode,["OUTPUT = INPUT"]);
});

test("CIVIL legge le transizioni già presenti nel Dream prima del primo stimolo",async()=>{
  const record = compileSource("[Time]").find(c=>c.name==="CIVIL");
  const dream = dreamFromBackup(filesFor(record)["CIVIL.CBK"]);
  const cell = createCell({...record,dream});
  const {deliver,machine} = prepareExecution({cells:[cell]});
  const data = machine.readMemory(cell,["0"]);
  assert.ok(data.rows["Europe/Rome"].length > 100);
  assert.equal(data.aliases["US/Eastern"],"America/New_York");
  assert.match(debugDream(cell.areas.Dream)[0].output,/tzdata\.json/);
  machine.writeMemory(cell,["0","rows","Test/Cell"],[["0",900,0,"TEST"]]);
  await deliver(cell,"Time",{TIME:timeAt(ticks(0)),ZONE:"Test/Cell"});
  assert.deepEqual(machine.dequeue(cell.runtime.output[0]).TEXT,stream("00:15:00 TEST"));
  assert.equal(machine.readMemory(cell,["0","rows","Test/Cell","0","1"]),900);
  assert.equal(data.rows["Test/Cell"],undefined);
});

test("Dream JSON incorporato nel CBK, indipendente dal file originale",()=>{
  const source = `[A]({Dream: 0 = JSON 'dati.json'; 1 = {"a":"x;y"}; 2 = JSON [3,null];}{Kernel: OUTPUT = DREAM[0];})`;
  const localFiles = new Map([["dati.json",'{"n":12}']]);
  const [record] = compileSource(source,{localFiles});
  localFiles.clear();
  const restored = dreamFromBackup(filesFor(record)["A.CBK"]);
  assert.deepEqual(restored.map(row=>row.output),[{n:12},{a:"x;y"},[3,null]]);
  assert.ok(restored.every(row=>row.memoria));
  assert.throws(()=>compileSource(source),/dati Dream non disponibili/);
  assert.throws(()=>compileSource(source,{localFiles:new Map([["dati.json","!"]])}),/JSON del Dream non valido/);
  assert.throws(()=>compileSource(source.replace("dati.json","../dati.json")),/dato dream non ammesso/);
});

test("CIVIL calcola il calendario gregoriano, i cambi di data e gli scarti frazionari",async()=>{
  const cell = createCell(compileSource("[Time]").find(c=>c.name==="CIVIL"));
  const {deliver,machine} = prepareExecution({cells:[cell]});
  const send = async request => {
    await deliver(cell,"Time",request);
    assert.equal(cell.runtime.output[0].fifo.length,1);
    return machine.dequeue(cell.runtime.output[0]);
  };
  const convert = (date,zone) => send({TIME:timeAt(ticks(Date.parse(date))),ZONE:zone});
  for (const [iso,zone,date,clock] of [
    ["1900-03-01T00:00:00Z","UTC","1900-03-01","00:00:00"],
    ["1969-12-31T23:59:59.999Z","UTC","1969-12-31","23:59:59"],
    ["1970-01-01T00:00:00Z","UTC","1970-01-01","00:00:00"],
    ["2000-02-29T23:59:59Z","UTC","2000-02-29","23:59:59"],
    ["2000-03-01T00:00:00Z","UTC","2000-03-01","00:00:00"],
    ["2024-02-28T23:00:00Z","Europe/Rome","2024-02-29","00:00:00"],
    ["2025-12-31T23:30:45Z","Asia/Kathmandu","2026-01-01","05:15:45"],
    ["2026-01-01T01:00:00Z","US/Eastern","2025-12-31","20:00:00"],
    ["2100-03-01T00:00:00Z","UTC","2100-03-01","00:00:00"]
  ]) {
    const result = await convert(iso,zone);
    assert.equal([result.YEAR,result.MONTH,result.DAY].map(deviceText).join("-"),date,iso);
    assert.deepEqual(result.CLOCK,stream(clock),iso);
  }
  assert.equal(await convert("2026-01-01T00:00:00Z","Unknown"),null);
  assert.equal(await send(null),null);
});

test("orologio.cell attraversa i due cambi italiani del 2026 senza cambiare l'orologio di sistema",async t=>{
  const source = readFileSync(new URL("../examples/orologio.cell",import.meta.url),"utf8");
  const dir = mkdtempSync(join(tmpdir(),"cell-orologio-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const graph = loadProgram(source,dir);
  let ms;
  const frames = [], requests = [];
  const {deliver,machine} = prepareExecution(graph,undefined,{
    machine:{now:()=>ms},instruction:()=>{},
    output:(_cell,_line,value)=>frames.push(value.text),
    trace:e=>{if(e.kind==="cell" && e.cell.name==="CIVIL") requests.push(e.stimulus);}
  });
  const sample = () => deliver(machine.names.get("Orologio"),"Orologio",null);
  for (const [iso,expected] of [
    ["2026-03-29T00:59:59Z","01:59:59 CET"],
    ["2026-03-29T01:00:00Z","03:00:00 CEST"],
    ["2026-10-25T00:59:59Z","02:59:59 CEST"],
    ["2026-10-25T01:00:00Z","02:00:00 CET"]
  ]) {
    ms = Date.parse(iso);
    await sample();
    assert.deepEqual(requests.at(-1).ZONE,stream("Europe/Rome"));
    assert.deepEqual(requests.at(-1).TIME,timeAt(ticks(ms)));
    assert.equal(frames.at(-1),expected);
    const count = frames.length;
    ms += 250;
    await sample();
    assert.equal(frames.length,count);
  }
  assert.equal(frames.length,4);
  assert.equal(requests.length,8);
});

test("TIME, DURATION e riporto di ERA al perielio",async()=>{
  const start = Date.parse("2026-01-03T17:15:38Z");
  const sample = setup(`[A]({Kernel:
    DREAM[0] = TIME;
    SUB DREAM[1], DREAM[0], DURATION(1);
    SUB DREAM[2], DREAM[0], DREAM[1];
    ADD DREAM[3], DREAM[1], DREAM[2];
    OUTPUT = DOMAIN(DREAM[3]); OUTPUT = DOMAIN(DREAM[2]);
    OUTPUT = DREAM[1][ERA]; OUTPUT = DREAM[1][YEAR]; OUTPUT = DREAM[3];
    OUTPUT = TIME[ELAPSED]; OUTPUT = MACHINE[TIME][RESOLUTION]; OUTPUT = MACHINE[TIME][ACCURACY];
  })`,()=>start);
  assert.deepEqual((await sample()).branches.map(x=>x.output),
    ["TIME","DURATION","3429","999999",{ERA:"3430",YEAR:"0",ELAPSED:"0"},"0",String(ticks(1)),null]);
});

test("confine biologico, ricostruzione esatta e intervalli orbitali variabili",()=>{
  const zero = instantOf({ERA:"0",YEAR:"0",ELAPSED:"0"});
  const before = timeAt(zero-1n);
  assert.equal(before.ERA,"-1");
  assert.equal(before.YEAR,"999999");
  assert.equal(instantOf(before),zero-1n);
  const orbit = year=>instantOf({ERA:"3430",YEAR:String(year),ELAPSED:"0"});
  assert.notEqual(orbit(1)-orbit(0),orbit(2)-orbit(1));
  const error = ticks(1000)*5391247n - 10n**50n;
  assert.ok(error >= -2695623n && error <= 2695623n);
});
