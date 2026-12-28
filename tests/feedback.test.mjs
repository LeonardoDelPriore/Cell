import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {runProgram} from "../src/cellc/run.mjs";

const source = `
[a]({Kernel: OUTPUT = 7; SLEEP;})
[b]({Kernel: OUTPUT = INPUT; SLEEP;})
[c]({Kernel: OUTPUT = INPUT; SLEEP;})
[d]({Kernel: IF INPUT == 7 : OUTPUT = 8; SLEEP;})
[e]({Kernel: OUTPUT = INPUT; SLEEP;})
[f]({Kernel: OUTPUT = INPUT; SLEEP;})
[A](1..n) = [a], [b], [c]
[B](1..n) = [d], [e], [f]`;

async function observe(t, code, limit = 30) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cell-feedback-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const calls = [], returns = [];
  const stop = new AbortController();
  const done = new Error("end of trace");
  let graph;
  try {
    await runProgram(code, dir, undefined, {
      signal:AbortSignal.any([stop.signal, AbortSignal.timeout(2000)]),
      onLoad(loaded) { graph = loaded.cells; },
      trace(event) {
        if (event.bond?.feedback) returns.push([event.bond.from.name, event.bond.to.name, event.stimulus]);
        if (event.kind === "cell") {
          calls.push([event.cell.name, event.stimulus]);
          if (calls.length >= limit) stop.abort(done);
        }
      },
    });
  } catch (error) {
    if (error !== done) throw error;
  }
  return {calls, returns, graph};
}

for (const [ordering, path] of [["2..3.", "bcbcb"], ["n..n-1.", "cbcbc"]]) {
  test(ordering + " torna al primo posto della sequenza locale", async t => {
    const {calls, returns} = await observe(t, `
[a]({Kernel: OUTPUT = 1; SLEEP;})
[b]({Kernel: OUTPUT = 2; SLEEP;})
[c]({Kernel: OUTPUT = 3; SLEEP;})
[RETE] (${ordering}) = (a),(b),(c)
= [RETE]`, 5);
    assert.equal(calls.map(([name]) => name).join(""), path);
    assert.deepEqual(returns.map(([from,to]) => from + to), [path.slice(1,3), path.slice(1,3)]);
  });
}

test("il punto in un ramo lascia proseguire solo le altre uscite", async t => {
  const {calls, returns, graph} = await observe(t, `
[a]({Kernel: OUTPUT = 7; SLEEP;})
[b]({Kernel: IF INPUT == 7 : OUTPUT = 8; SLEEP;})
[c]({Kernel: OUTPUT = INPUT; SLEEP;})
[d]({Kernel: OUTPUT = 9; SLEEP;})
[e]({Kernel: OUTPUT = INPUT; SLEEP;})
[f]({Kernel: OUTPUT = INPUT; SLEEP;})
[RETE](1..(2..3.,4..5)..6) = (a),(b),(c),(d),(e),(f)
= [RETE]`);
  assert.deepEqual(returns, [["c","b","8"]]);
  assert.deepEqual(calls.filter(([n]) => "abc".includes(n)).map(([n]) => n), ["a","b","c","b"]);
  assert.deepEqual(calls.filter(([n]) => "def".includes(n)), [["d","7"],["e","9"],["f","9"]]);
  assert.equal(graph.find(c => c.name === "b").runtime.input.length, 1);
});

for (const start of ["", "= "]) {
  test(start + "[A] = [B] = . torna al primo ingresso di A", async t => {
    const {calls, returns} = await observe(t, source + "\n" + start + "[A] = [B] = .", 13);
    assert.equal(calls.map(([name]) => name).join(""), "abcdefabcdefa");
    assert.deepEqual(returns, [["f","a","8"],["f","a","8"]]);
  });
}

test("[B] = . riusa il primo ingresso di B, senza un nuovo avvio di A", async t => {
  const {calls, returns, graph} = await observe(t, source + "\n= [A] = [B]\n[B] = .");
  assert.equal(calls.map(([name]) => name).join(""), "abcdefd");
  assert.deepEqual(returns, [["f","d","8"]]);
  const d = graph.find(cell => cell.name === "d");
  assert.equal(d.runtime.input.length, 1);
  assert.deepEqual(d.runtime.input[0].fifo, []);
  assert.equal(d.runtime.input[0].last, "8");
});

test("[B](n) consegna ogni ritorno a d, e, f sui loro ingressi", async t => {
  const parallel = source.replace("[B](1..n)", "[B](n)")
    .replace("[e]({Kernel: OUTPUT = INPUT;", "[e]({Kernel: INPUT;")
    .replace("[f]({Kernel: OUTPUT = INPUT;", "[f]({Kernel: INPUT;");
  const {calls, returns, graph} = await observe(t, parallel + "\n= [A] = [B]\n[B] = .");
  assert.deepEqual(calls.slice(3,6).sort(), [["d","7"],["e","7"],["f","7"]]);
  assert.deepEqual(calls.slice(6).sort(), [["d","8"],["e","8"],["f","8"]]);
  assert.deepEqual(returns.sort(), [["d","d","8"],["d","e","8"],["d","f","8"]]);
  assert.equal(graph.find(cell => cell.name === "c").runtime.output.length, 1);
});

test("due uscite parallele inviano ciascuna il proprio valore a tutti gli ingressi", async t => {
  const parallel = source.replace("[B](1..n)", "[B](n)")
    .replace("[e]({Kernel: OUTPUT = INPUT;", "[e]({Kernel: IF INPUT == 7 : OUTPUT = 9;")
    .replace("[f]({Kernel: OUTPUT = INPUT;", "[f]({Kernel: INPUT;");
  const {calls, returns, graph} = await observe(t, parallel + "\n[A] = [B]\n[B] = .");
  assert.deepEqual(returns.sort(), [
    ["d","d","8"],["d","e","8"],["d","f","8"],
    ["e","d","9"],["e","e","9"],["e","f","9"],
  ]);
  for (const name of ["d","e","f"]) {
    assert.deepEqual(calls.filter(([id]) => id === name).map(([,v]) => v).sort(), ["7","8","9"]);
    assert.deepEqual(graph.find(c => c.name === name).runtime.input[0].fifo, []);
  }
});

test("il primo elemento di B può essere una trama con più ingressi", async t => {
  const nested = source.replace("[B](1..n) = [d], [e], [f]", "[Inizio](n) = [d], [e]\n[B](1..n) = [Inizio], [f]")
    .replace("[e]({Kernel: OUTPUT = INPUT;", "[e]({Kernel: INPUT;");
  const {calls, returns} = await observe(t, nested + "\n[A] = [B]\n[B] = .");
  assert.deepEqual(returns.sort(), [["f","d","8"],["f","e","8"]]);
  assert.equal(calls.filter(([name]) => name === "a").length, 1);
  assert.equal(calls.filter(([name]) => name === "f").length, 1);
});

test("il punto di una catena di tre trame torna alla prima della riga", async t => {
  const {calls, returns} = await observe(t, source + "\n[g]({Kernel: OUTPUT = INPUT; SLEEP;})\n[C](1..n) = [g]\n[A] = [B] = [C] = .", 8);
  assert.deepEqual(returns, [["g","a","8"]]);
  assert.equal(calls.map(([name]) => name).join(""), "abcdefga");
});
