import test from "node:test";
import assert from "node:assert/strict";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell} from "../src/cellc/cell.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";

async function run(body, input=null, machine={}) {
  const cell = createCell(compileSource("[A]({Kernel: "+body+"})")[0]);
  const outputs = [], alarms = [];
  const runtime = prepareExecution({cells:[cell]},undefined,{
    signal:AbortSignal.timeout(5000),machine,
    trace(event) {
      if (event.kind === "fifo") outputs.push(event.stimulus);
      if (event.kind === "wait-alarm") alarms.push([event.cell.runtime.state,event.stimulus]);
    }
  });
  await runtime.deliver(cell,"A",input);
  return {outputs,alarms,cell};
}

test("FOR rispetta l'ordine nativo e distingue NULL, limiti e collezione vuota", async () => {
  const {outputs} = await run(`
    DREAM[0] = INPUT; FOR DREAM[0]; OUTPUT = FOR KEY; OUTPUT = FOR VALUE;
    OUTPUT = FOR POSITION; FOR PREVIOUS; OUTPUT = FOR POSITION;
    FOR NEXT; OUTPUT = FOR KEY; FOR LAST; OUTPUT = FOR KEY;
    FOR NEXT; OUTPUT = FOR VALUE; FOR PREVIOUS; OUTPUT = FOR KEY;
    FOR FIRST; OUTPUT = FOR KEY; FOR DREAM[9]; OUTPUT = FOR COUNT; OUTPUT = FOR POSITION;
  `,{z:null,a:2});
  assert.deepEqual(outputs,["z",null,"1",null,"z","a",null,"a","z","0",null]);
});

for (const expected of [[4,3,5,2,6,1,7],[3,4,2,5,1,6]]) {
  test("MIDDLE su "+expected.length+" elementi",async()=>{
    const data = Object.fromEntries(expected.map((x,i)=>[i,String(x)]));
    const {outputs} = await run("DREAM[1] = INPUT; FOR DREAM[1] ORDER (FOR VALUE MIDDLE); "+
      "OUTPUT = FOR VALUE; FOR NEXT; ".repeat(expected.length),data);
    assert.deepEqual(outputs,expected.map(String));
  });
}

test("chiavi con dominio, filtro stabile, copia e modifica diretta",async()=>{
  const {outputs} = await run(`
    DREAM[0][BYTE(1)] = 20; DREAM[0][1] = 15; DREAM[0][2] = 1;
    FOR DREAM[0] FILTER (FOR VALUE > 10) ORDER (FOR VALUE DESC);
    OUTPUT = FOR KEY; DREAM[9] = FOR; FOR VALUE = 3; ADD FOR VALUE, 2;
    DREAM[0][3] = 90; OUTPUT = FOR COUNT; OUTPUT = FOR VALUE;
    OUTPUT = DREAM[9][BYTE(1)]; OUTPUT = DREAM[9][2]; FOR NEXT; OUTPUT = FOR VALUE;
  `);
  assert.deepEqual(outputs,[{type:"cell-number",domain:"BYTE",value:"1"},"2","5","20",null,"15"]);
});

test("ORDER composto, DOWN e UP conservano il cursore del livello padre",async()=>{
  const {outputs} = await run(`
    DREAM[1] = INPUT;
    FOR DREAM[1] FILTER (FOR VALUE[eta] >= 18) ORDER (FOR VALUE[nome] ASC, FOR VALUE[eta] DESC);
    OUTPUT = FOR KEY; FOR DOWN; OUTPUT = FOR COUNT; FOR UP;
    ADD FOR VALUE[eta], 1; OUTPUT = FOR VALUE[eta]; FOR NEXT; OUTPUT = FOR KEY;
  `,{a:{nome:"B",eta:22},b:{nome:"A",eta:20},c:{nome:"A",eta:32},d:{nome:"A",eta:10}});
  assert.deepEqual(outputs,["c","2","33","b"]);
});

test("WAIT conserva i riferimenti e segnala l'attesa senza fermare la cellula",async()=>{
  const {outputs,alarms} = await run(`
    DREAM[1][10] = 7; DREAM[1][20] = 8; FOR DREAM[1]; FOR NEXT;
    WAIT FOR VALUE == 42; OUTPUT = FOR POSITION; OUTPUT = FOR VALUE;
    WAIT DREAM[2] == 1; OUTPUT = FOR KEY; OUTPUT = FOR VALUE;
  }{Kernel:
    WAIT STATE(KERNEL[1]) == WAITING; OUTPUT = FOR POSITION;
    DELAY 30; DREAM[1][20] = 42; DELAY 10; DREAM[1] = 0; DREAM[2] = 1;
  `, null,{waitAlarmMs:15});
  assert.deepEqual(outputs,[null,"2","42","20",null]);
  assert.deepEqual(alarms,[["RUNNING",15]]);
});

test("il compilatore rifiuta navigazione e ordinatori non definiti",()=>{
  for (const instruction of ["FOR COUNT = 5","FOR MIDDLE","FOR DREAM[1] ORDER (FOR VALUE RANDOM)","FOR DREAM[1] FILTER (FOR VALUE)"])
    assert.throws(()=>compileSource("[A]({Kernel: "+instruction+";})"),/non ammessa/);
});

test("FOR INPUT conserva NULL e domini senza consumare o modificare SIGNAL", async ()=>{
  const {outputs}=await run(`
    FOR INPUT;
    FOR DOWN;
    OUTPUT = FOR COUNT;
    OUTPUT = AVAILABLE(INPUT);
    OUTPUT = SIGNAL;
    DREAM[0] = INPUT;
    OUTPUT = AVAILABLE(INPUT);
    OUTPUT = FOR VALUE;
    FOR UP;
    OUTPUT = FOR COUNT;
    SLEEP;
  `,{x:42});
  assert.deepEqual(outputs,["1","1",null,"0",{x:42},"1"]);
});

test("la conversione conserva i canali, la copia DREAM e le cache sono indipendenti",async ()=>{
  const {outputs}=await run(`
    DREAM[7][1] = 15;
    DREAM[7][2] = NULL;
    DREAM[7] = FIFO(DREAM[7]);
    IF DOMAIN(DREAM[7]) == FIFO : OUTPUT = 1;
    FOR INPUT 7[1] FILTER KEY;
    OUTPUT = FOR COUNT;
    FOR DREAM[7];
    IF DOMAIN(FOR) == DREAM : OUTPUT = 2;
    FOR DOWN;
    DREAM[8] = FOR;
    OUTPUT = INPUT 7[1];
    DREAM[8][1] = 99;
    OUTPUT = SIGNAL 7[1];
    OUTPUT = AVAILABLE(INPUT 7[1]);
    OUTPUT = INPUT 7[1];
    OUTPUT = SIGNAL 7[1];
    OUTPUT = AVAILABLE(INPUT 7[1]);
    SLEEP;
  `);
  assert.deepEqual(outputs,["1","2","2","15","15","1",null,null,"0"]);
});
