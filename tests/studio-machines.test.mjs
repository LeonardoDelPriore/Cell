import test from "node:test";
import assert from "node:assert/strict";
import { StudioMachines, LiveProgram } from "../src/editor/machines.mjs";
import { EventEmitter } from "node:events";
import { createCell } from "../src/cellc/cell.mjs";
import { Machine } from "../src/cellc/machine.mjs";
import { compileSource } from "../src/cellc/compile.mjs";

test("una replica segnala WAIT, prosegue al nuovo stimolo e cicla dopo la risposta", {timeout:8000}, async t => {
  const {bridge} = new StudioMachines(["M2"]);
  bridge.spawn("M2");
  t.after(()=>bridge.close());
  const b = createCell(compileSource(`[B]({Kernel:
    IF AVAILABLE(INPUT) == 0 : SLEEP;
    IF DREAM[1] == NULL : INPUT;
    IF DREAM[1] == NULL : DREAM[1] = 0;
    WAIT AVAILABLE(INPUT) > 0;
    ADD DREAM[1], 1;
    OUTPUT = DREAM[1];
    IF DREAM[1] == 3 : SLEEP;
  })`)[0]);
  new Machine([b],{id:"M2"});
  const signal = AbortSignal.timeout(6000);
  const values = [];
  let wake,done;
  const waiting = new Promise(resolve=>{wake=resolve;});
  const idle = new Promise(resolve=>{done=resolve;});
  await bridge.install("M2",b,signal,event=>{
    if (event.type === "output") values.push(event.value);
    // The autonomous first cycle may sleep before the first delivery.
    if (event.type === "idle" && values.length) done();
  });
  const first = bridge.deliver(b,0,"a",signal,undefined,wake);
  await waiting;
  const second = await bridge.deliver(b,0,"b",signal);
  assert.deepEqual(second.outputs,[]);
  assert.deepEqual((await first).outputs,["1"]);
  await idle;
  assert.deepEqual(values,["2","3"]);
});

test("fermare il programma cancella il timer della replica e libera il worker", {timeout:8000}, async t=>{
  const {bridge} = new StudioMachines(["M2"]);
  bridge.spawn("M2");
  t.after(()=>bridge.close());
  const cell = createCell({name:"Clock",opcode:["DELAY 60000","OUTPUT = 1"]});
  new Machine([cell],{id:"M2"});
  const controller = new AbortController();
  const events = [];
  await bridge.install("M2",cell,controller.signal,event=>events.push(event.type));
  assert.deepEqual(events,["busy"]);
  controller.abort();
  assert.equal((await bridge.describe("M2")).cells,0);
  assert.equal(bridge.streams.size,0);
  assert.deepEqual(events,["busy"]);
});

test("Studio interroga il runtime e isola le sessioni sullo stesso worker", async () => {
  const registry = new StudioMachines(["M2"]);
  const {bridge} = registry;
  bridge.spawn("M2", "123456");
  try {
    const {machines} = await registry.inventory();
    assert.equal(machines[1].version, "123456");
    assert.equal(machines[1].machine, "M2");
    assert.ok(machines[1].states.BIRTH);
    await assert.rejects(registry.select(["unknown"]));
    const events = [];
    let subscribed = true;
    const debug = bridge.session((cell, frame) => events.push(frame), () => subscribed);
    const other = bridge.session();
    const make = () => {
      const cell = createCell({name:"Receiver", opcode:["OUTPUT = INPUT"]});
      new Machine([cell], {id:"M2"});
      return cell;
    };
    const a = make(), b = make();
    await Promise.all([debug.install("M2", a), other.install("M2", b)]);
    await Promise.all([debug.deliver(a, 0, "A"), other.deliver(b, 0, "B")]);
    assert.ok(events.some(e => e.kind === "kernel" && e.machine === "M2"));
    assert.deepEqual(events.filter(e => e.kind === "fifo").map(e => e.stimulus), ["A"]);
    subscribed = false;
    const count = events.length;
    assert.deepEqual((await debug.deliver(a, 0, "C")).outputs, ["C"]);
    assert.equal(events.length, count);
    await debug.close();
    assert.equal((await bridge.describe("M2")).cells, 1);
    await other.close();
    assert.equal((await bridge.describe("M2")).cells, 0);
  } finally { await bridge.close(); }
});

test("l'osservatore riceve il grafo attuale e solo le nuove propagazioni selezionate", () => {
  const frames = [];
  const response = Object.assign(new EventEmitter(), {
    writeHead() {}, write(text) { frames.push(JSON.parse(text)); }, end() {},
  });
  const program = new LiveProgram("test.cell");
  program.graph([{name:"A"}], []);
  program.publish({kind:"cell", machine:"M2", state:{name:"A", starts:3}});
  program.attach(response, new Set(["M2"]), "test");
  assert.equal(frames[0].cells[0].starts, 3);
  assert.ok(program.observing("M2"));
  program.publish({kind:"kernel", machine:"local"});
  program.publish({kind:"bond", fromMachine:"M2", machine:"local"});
  program.publish({kind:"kernel", machine:"M2"});
  assert.deepEqual(frames.slice(1).map(f => f.event.kind), ["bond","kernel"]);
  response.emit("close");
  assert.equal(program.observing("M2"), false);
});

test("la replica ciclica emette senza consegne, timer o modifiche al Dream",{timeout:8000},async t=>{
  const {bridge}=new StudioMachines(["M2"]);
  bridge.spawn("M2");
  t.after(()=>bridge.close());
  const cell=createCell(compileSource("[A]({Kernel: OUTPUT = 42;})")[0]);
  new Machine([cell],{id:"M2"});
  const controller=new AbortController();
  const values=[];
  let finish;
  const enough=new Promise(resolve=>{finish=resolve;});
  await bridge.install("M2",cell,controller.signal,event=>{
    if (event.type==="output" && values.push(event.value)===5) finish();
  });
  await enough;
  controller.abort();
  assert.deepEqual(values.slice(0,5),Array(5).fill("42"));
  assert.equal((await bridge.describe("M2")).cells,0);
});
