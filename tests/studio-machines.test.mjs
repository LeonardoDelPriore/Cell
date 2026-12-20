import test from "node:test";
import assert from "node:assert/strict";
import { StudioMachines, LiveProgram } from "../src/editor/machines.mjs";
import { EventEmitter } from "node:events";
import { createCell } from "../src/cellc/cell.mjs";
import { Machine } from "../src/cellc/machine.mjs";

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
