import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {createInterface} from "node:readline";
import {setTimeout as delay} from "node:timers/promises";
import {readFile, readdir} from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const example = name => readFile(path.join(root, "examples", name + ".cell"), "utf8");

async function service(script, args = [], env = {}) {
  const child = spawn(process.execPath, [script, "0", ...args], {cwd:root, windowsHide:true,
    env:{...process.env, CELL_HOST:"127.0.0.1", CELL_MACHINE:"local", CELL_TOKEN:"", CELL_CERT:"", CELL_KEY:"", CELL_PUBLIC_PORT:"", ...env}});
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  const exit = once(child, "exit");
  child.stderr.pipe(process.stderr);
  const close = async () => { if (child.exitCode == null) child.kill(); await exit; };
  const address = async () => {
    const {value} = await lines.next();
    assert.ok(value, "server non avviato");
    return value.split(" ").at(-1);
  };
  return {url:await address(), address, close};
}

async function post(url, method, data) {
  const res = await fetch(url + "/api/studio/" + method, {method:"POST",
    headers:{"Content-Type":"application/json"}, body:JSON.stringify(data), signal:AbortSignal.timeout(25000)});
  if (!res.ok) throw new Error(await res.text());
  return res;
}

async function* stream(url, method, data) {
  const response = await post(url, method, data);
  let text = "";
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    const lines = text.split("\n");
    text = lines.pop();
    for (const line of lines) {
      const message = JSON.parse(line);
      if (message.type === "error") throw Error(message.error);
      yield message;
    }
  }
}

async function first(url, method, data) {
  for await (const frame of stream(url, method, data)) return frame;
  assert.fail("nessun grafo iniziale");
}

const inventory = async url => (await fetch(url + "/api/machines")).json();

test("Studio: il progetto può ridefinire (+) solo nella propria esecuzione", async t => {
  const machine = await service("src/cellc/server.mjs");
  t.after(machine.close);
  const source = "[R](1..n) = (1),(+)\n= [R] = [VIDEO-TEXT]";
  async function display(libraries) {
    const outputs = [];
    for await (const frame of stream(machine.url,"run",{source,libraries,debug:false})) {
      if (frame.type === "event") outputs.push(frame.event.stimulus.text);
    }
    return outputs;
  }
  assert.deepEqual(await display([{name:"+.cell",source:"[+]({Kernel: OUTPUT = 99; SLEEP;})"}]),["99"]);
  assert.deepEqual(await display([]),["1"]);
  await assert.rejects(display([{name:"../+.cell",source:""}]),/Libreria locale/);
});

test("Studio distingue dominio, ultimo valore e profondità delle uscite in debug", async t => {
  const machine = await service("src/cellc/server.mjs");
  t.after(machine.close);
  const source = await example("canali");
  let ports;
  for await (const frame of stream(machine.url,"run",{source,debug:true,machines:["local"]})) {
    const state = frame.event?.state;
    if (state?.name === "Canali") ports = state.runtime.ports;
  }
  const channel = label => ports.find(port=>port.label===label);
  assert.equal(channel("OUTPUT[BYTE(1)]").depth,2);
  assert.equal(channel("OUTPUT[BYTE(1)]").last,"30");
  assert.equal(channel("OUTPUT[INT(1)]").depth,1);
  assert.equal(channel("OUTPUT[INT(1)]").last,"20");
  assert.equal(channel("OUTPUT[1]").last,"1");
});

test("il Dream cresce a Studio spento, un altro client si ricollega allo stesso programma", {timeout:30000}, async t => {
  const machine = await service("src/cellc/server.mjs");
  t.after(machine.close);
  const studio = await service("src/editor/server.mjs");
  t.after(studio.close);
  const {source} = await (await fetch(studio.url + "/api/examples?name=continuita.cell")).json();
  const {program} = await first(machine.url, "run", {source, name:"continuita.cell"});
  await studio.close();
  const read = async () => {
    const graph = await first(machine.url, "attach", {program});
    assert.equal(graph.program, program);
    return Number(graph.cells.find(c => c.name === "+").dream[0].output);
  };
  const before = await read();
  await delay(2250);
  const after = await read();
  assert.ok(after > before, before + " -> " + after);
  const second = await service("src/editor/server.mjs");
  t.after(second.close);
  assert.equal((await fetch(second.url)).status, 200);
  assert.equal((await inventory(machine.url)).programs[0].id, program);
  assert.ok(await read() >= after);
  await post(machine.url,"stop",{program});
  await delay(80);
  assert.equal((await inventory(machine.url)).programs.length, 0);
});

test("l'indirizzo pubblico espone solo identità e versione", async t => {
  const machine = await service("src/cellc/server.mjs", [], {CELL_PUBLIC_PORT:"0",CELL_PUBLIC_HOST:"127.0.0.1",CELL_TOKEN:"test-only"});
  t.after(machine.close);
  const directory = await machine.address();
  assert.equal((await fetch(machine.url + "/api/machines")).status, 401);
  assert.deepEqual(await inventory(directory), {discovery:true, machines:[{machine:"local",version:"0.4.0-beta.1"}]});
  assert.equal((await fetch(directory + "/api/studio/run", {method:"POST"})).status, 404);
});

test("esempi reali sulla Cell Machine indipendente", {timeout:60000}, async t => {
  const machine = await service("src/cellc/server.mjs", ["M2","M3"]);
  t.after(machine.close);
  const url = machine.url;
  const expectations = {
    "json-storage": [], // No file is bound to the server session.
    "keyboard-video": ["a","b"],
    "dispositivi": ["a","a","b","b","10,20"],
    "fattoriale": ["120"],
    "fitness": ["60"],
    "fitness-concorrente": ["42"],
    "fitness-rete": ["42"],
    "fitness-live": ["15"],
    "fitness-distribuita": ["15"],
    ...JSON.parse(await readFile(path.join(root,"tests/fixtures/core-0.3.json"),"utf8")),
    "hello-cell": ["Hello","Helloa","Hello"],
    "ciclo-continuo": ["42","42","42","42","42"],
    "orologio": 2,
    "contatore": ["0"],
    "contatore-autonomo": ["1","2","3","4","5"],
    "clone-dream": ["M2","77"],
    "clone-input": ["M2"],
    "cicli-remoti": ["1","2","3","4"],
    "kernel-remoti": ["10","1","2","3"],
    "indirizzi": 1, "repliche": 6, "bridge": 6, "brilla": 30, "continuita": 2,
  };
  const files = await readdir(path.join(root, "examples"));
  for (const file of files.filter(f => f.endsWith(".cell"))) {
    const name = file.slice(0, -5);
    await t.test(name, async () => {
      const source = await example(name);
      const events = [];
      if (/KEYBOARD/.test(source)) events.push({type:"KEYBOARD", value:name === "hello-cell" ? "a\b" :
        ["bridge","repliche"].includes(name) ? "+abcde" : "ab"});
      if (name === "dispositivi") events.push({type:"MOUSE",value:"10,20"});
      const outputs = [], audio = new Map();
      const expected = expectations[name];
      let program;
      try {
        for await (const message of stream(url,"run",{source,name,events,inputs:["5"],debug:false})) {
          if (message.type === "ready") program = message.program;
          if (message.type === "complete") {program = null; break;}
          if (message.type !== "event") continue;
          const {stimulus, detail} = message.event;
          outputs.push(stimulus?.text ?? stimulus);
          if (name === "brilla") audio.set(detail, (audio.get(detail) ?? 0) + 1);
          if ((events.length || ["brilla","continuita","orologio","ciclo-continuo"].includes(name)) && outputs.length >= (expected.length ?? expected)) break;
        }
        if (Array.isArray(expected)) assert.deepEqual(outputs,expected);
        else assert.equal(outputs.length, expected);
        if (name === "orologio") {
          for (const text of outputs) assert.match(text,/^\d\d:\d\d:\d\d CES?T$/);
          assert.notEqual(outputs[0],outputs[1]);
        }
        if (name === "brilla") {
          assert.ok(audio.get("AUDIO · MELODIA") >= 23);
          assert.ok(audio.get("AUDIO · ACCOMPAGNAMENTO") >= 6);
        }
        if (name === "continuita") assert.deepEqual(outputs, ["1","2"]);
        if (name === "indirizzi") assert.match(outputs[0], /^[a-f0-9-]{36}$/);
        if (name === "bridge") assert.deepEqual(new Set(outputs), new Set(["local","M2"]));
        if (name === "repliche") assert.equal(new Set(outputs).size, 2);
      } finally {
        if (program && (await inventory(url)).programs.some(item => item.id === program)) await post(url,"stop",{program});
      }
    });
  }
});
