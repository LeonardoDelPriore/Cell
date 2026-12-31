import {executableCode,decodeValue,encodeValue} from "../src/cellc/cell1.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCell,connect,openThreads,runStimulatedCell} from "../src/cellc/cell.mjs";
import {compileSource} from "../src/cellc/compile.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";
import {parseAction} from "../src/cellc/expressions.mjs";

test("FILTER KEY esamina anche FIFO vuote e scollegate e consuma solo INPUT espliciti", async ()=>{
  // The native fixture has Owner at ID 1. Node assigns the first ID from 0.
  const source=readFileSync(new URL("../native/tests/connector-keys.cell",import.meta.url),"utf8")
    .replaceAll("INPUT(1)","INPUT(0)");
  const r=compileSource(source);
  const cells=openThreads(connect(r.map(createCell),r.entry,r.routes));
  const {machine,deliver}=prepareExecution({cells});
  const owner=machine.names.get("Owner"),reader=machine.names.get("Reader");
  for (const [k,values] of [["1",["11","99"]],["BYTE(1)",["12"]],["1000",[]]]) {
    const {channel}=machine.port(owner,"INPUT["+k+"]");
    for (const v of values) machine.enqueue(channel,v,owner,"INPUT["+k+"]");
  }
  assert.equal(machine.read(reader,"ADDRESS(INPUT(Owner)[777])"),null);
  assert.equal(machine.read(reader,"OUTPUT(999)[1]"),null);
  await runStimulatedCell(reader,null,deliver);
  const row=n=>machine.read(reader,"DREAM["+n+"]");
  assert.deepEqual([0,1,2,3,5,6,7,8].map(row),["3","2","2","1","1","2","99","3"]);
  assert.deepEqual(row(4),{type:"cell-number",domain:"BYTE",value:"1"});
  assert.equal(machine.read(owner,"SIGNAL[1]"),"99");
  assert.equal(machine.read(owner,"SIGNAL[BYTE(1)]"),"12");
  assert.equal(machine.read(owner,"SIGNAL[1000]"),null);
  assert.equal(machine.read(owner,"AVAILABLE(INPUT[1])"),"0");
});
test("FILTER KEY seleziona chiavi di connettori e Dream",()=>{
  assert.equal(parseAction("FOR DREAM[1] FILTER KEY (FOR KEY > 0)").keysOnly,true);
  assert.equal(parseAction("FOR SIGNAL FILTER KEY"),null);
  assert.equal(parseAction("FOR INPUT FILTER KEY (INPUT[FOR KEY] > 10)").keysOnly,true);
  assert.equal(parseAction("FOR OUTPUT(12) FILTER KEY").keysOnly,true);
});
test("CELL/1 conserva il libro dei connettori e la lettura per ID",()=>{
  const code="FOR OUTPUT(CELLID) FILTER KEY (ADDRESS(OUTPUT[FOR KEY]) == NULL) ORDER (FOR KEY DESC); FOR NEXT; OUTPUT = OUTPUT(CELLID)[FOR KEY]; SLEEP;";
  const packet={type:"cell-code",code};
  assert.deepEqual(executableCode(decodeValue(encodeValue(packet))),packet);
});

test("CELL/1 conserva le istruzioni dei libri e la FIFO locale",()=>{
  const code="DREAM[3] = FIFO(DREAM[3]); OUTPUT 3[1] = 21; FOR INPUT 3; FOR DOWN; FOR NEXT; FOR UP; FOR OUTPUT[2] FILTER (FOR VALUE > 1) ORDER (FOR VALUE DESC); DREAM[4] = FOR; SLEEP;";
  const packet={type:"cell-code",code};
  assert.deepEqual(executableCode(decodeValue(encodeValue(packet))),packet);
  const fifo={type:"cell-fifo",channels:[{key:"BYTE(1)",items:[null,"23",{x:"5"}],last:{x:"5"},signal:"10"}]};
  assert.deepEqual(decodeValue(encodeValue(fifo)),fifo);
});

test("CELL/1 trasporta criteri multipli, campi e proiezioni",()=>{
  for (const code of [
    "FOR DREAM[1] ORDER (FOR VALUE[2] ASC, ABS(FOR VALUE[3]) DESC, FOR KEY MIDDLE); SLEEP;",
    "FOR OUTPUT FILTER KEY ORDER (DOMAIN(FOR KEY) ASC, FOR KEY DESC); SLEEP;",
    "FOR INPUT[7] ORDER (REAL(FOR VALUE) DESC, IMAG(FOR VALUE) ASC); SLEEP;"
  ]) {
    const packet={type:"cell-code",code};
    assert.deepEqual(executableCode(decodeValue(encodeValue(packet))),packet);
  }
});
