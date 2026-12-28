import https from "node:https";
import { MachineRegistry, LiveProgram } from "./programs.mjs";
const registry = new MachineRegistry(process.argv.slice(3), process.env.CELL_MACHINE || "local");
import http from "node:http";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import { setTimeout } from "node:timers/promises";
import path from "node:path";
import { createCell, debugDream } from "./cell.mjs";
import { compileSource, symbolSequence } from "./compile.mjs";
import { runProgram, runSession } from "./run.mjs";

function reply(response, data, status = 200) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

async function body(request) {
  let text = "";
  request.setEncoding("utf8");
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 200_000) throw Error("Il sorgente supera il limite dell'editor.");
  }
  return JSON.parse(text);
}

function displayCode(line) {
  return line.replace(/JSON@([A-Za-z0-9_-]+)/g, (_, data) => Buffer.from(data,"base64url").toString());
}

function snapshot(cell) {
  const members = cell.placeCells?.map((place) => place.areas.Kernel.find((step) => step.function === "CARATTERE")?.value);
  const symbols = cell.ordinatore === "1..n" && members && members.every((value) => value !== undefined)
    ? members : symbolSequence(cell.genotype);
  return {
    name: cell.name,
    tissueIndex: cell.tissueIndex,
    cellIndex: cell.cellIndex,
    parentId: cell.parentId,
    replicaOf: cell.replicaOf,
    runtime: cell.runtime && {
      state: cell.runtime.state, previous: cell.runtime.previous, next: cell.runtime.next,
      kernels: cell.runtime.kernels.map(({state,previous,next},i) => ({index:cell.kernelKeys[i],state,previous,next})),
      machine: cell.runtime.machine, version: cell.runtime.version, weight: cell.runtime.weight,
      ports: ["input", "output"].flatMap(side => cell.runtime[side].flatMap((port, i) => port ? [{
        label: side.toUpperCase() + "[" + port.key + "]", depth: port.remoteDepth ?? port.fifo.length, last: port.last,
        bytes:port.remoteBytes ?? port.bytes, pressure:port.remotePressure ?? port.pressure,
        peer: cell.entanglements[side][i]?.[side === "input" ? "from" : "to"]?.name,
      }] : [])),
    },
    device: cell.device,
    places: cell.places.slice(),
    ordering: cell.ordinatore,
    symbols,
    kernel: cell.genotype.map(displayCode),
    fitness: cell.areas.Fitness,
    dream: debugDream(cell.areas.Dream),
    dreamStats: cell.dreamStats?.checks ? structuredClone(cell.dreamStats) : undefined,
    stimulus: cell.stimulus,
    lastKey: cell.lastKey,
    starts: cell.thread?.startCount ?? cell.thread?.starts.length ?? 0,
    cached: cell.cache ?? false,
  };
}

const keyboardSessions = new Map();
const subscriptions = new Map();
function subscribe(response, selection) {
  const token = randomUUID();
  subscriptions.set(token, selection);
  response.once("close", () => subscriptions.delete(token));
  return token;
}

function keyboardQueue(initial) {
  const backlog = initial.slice();
  let wake;
  let closed = false;
  return {
    add(event) {
      if (closed || backlog.length >= 256) return false;
      backlog.push(event);
      wake?.();
      return true;
    },
    close() {
      closed = true;
      backlog.length = 0;
      wake?.();
    },
    async *[Symbol.asyncIterator]() {
      while (!closed) {
        if (backlog.length) {
          yield backlog.shift();
        } else {
          await new Promise((resolve) => { wake = resolve; });
          wake = undefined;
        }
      }
    },
  };
}

async function streamRun(response, settings) {
  const debug = settings.debug !== false;
  const selected = debug ? await registry.select(settings.machines) : new Set();
  if (response.destroyed) return;
  const program = new LiveProgram(String(settings.name || "programma.cell").slice(0,100));
  const controller = new AbortController();
  const id = program.id = randomUUID();
  program.stop = () => {
    controller.abort();
    program.keyboard?.close();
  };
  let failure;
  try {
    const data = await execute(settings, {
      signal: controller.signal,
      observing: machine => program.observing(machine),
      openKeyboard(initial) {
        program.keyboard = keyboardQueue(initial);
        keyboardSessions.set(id, program.keyboard);
        return program.keyboard;
      },
      graph(cells, links, snapshotNow) {
        program.graph(cells, links);
        program.snapshot = snapshotNow;
        registry.programs.set(id, program);
        if (!response.destroyed) {
          program.attach(response, selected, debug && subscribe(response, selected), {debug, control:true});
        }
      },
      event(event) { program.publish(event); },
      closeKeyboard() { program.keyboard?.close(); },
    });
    if (!response.headersSent && !response.destroyed) {
      response.writeHead(200, {"Content-Type":"application/x-ndjson; charset=utf-8"});
      const frames = debug ? [{type:"result",data}] : data.timeline.filter(e => e.kind === "output").map(event => ({type:"event",event}));
      response.end([...frames, {type:"complete",duration:data.duration}].map(frame => JSON.stringify(frame) + "\n").join(""));
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      failure = error;
      if (!response.headersSent && !response.destroyed) throw error;
    }
  } finally {
    program.keyboard?.close();
    keyboardSessions.delete(id);
    registry.programs.delete(id);
    program.finish(failure);
  }
}
function kernelLabel(step) {
  if (step.text) return displayCode(step.text);
  if (step.function === "WAIT OUTPUT") return `IF OUTPUT(${step.source}) == ${step.value} : OUTPUT = ${step.output}`;
  if (step.function === "CONDITION") {
    const value = step.value === "\b" ? "BACKSPACE" : "('" + step.value + "')";
    return [step.spelling, step.source, step.operator, value, ": OUTPUT =", step.output].join(" ");
  }
  if (step.function === "OUTPUT") return "OUTPUT = " + step.output;
  return [step.function, step.target, step.source].filter(Boolean).join(" ");
}

async function execute({ source, libraries = [], inputs = [], events = [] }, stream) {
  if (typeof source !== "string" || !Array.isArray(inputs) || !Array.isArray(events)) throw Error("Richiesta non valida.");
  if (inputs.length > 100 || events.length > 100) throw Error("Sono ammessi al massimo 100 stimoli per tipo.");
  if (!Array.isArray(libraries)) throw Error("Elenco librerie non valido.");
  const localFiles = new Map();
  for (const file of libraries) {
    if (typeof file?.name !== "string" || !/^[\w+-]+\.(?:cell|json)$/.test(file.name) || typeof file.source !== "string")
      throw Error("Libreria locale non valida.");
    if (localFiles.has(file.name)) throw Error("Libreria duplicata: " + file.name);
    localFiles.set(file.name,file.source);
  }
  const records = compileSource(source, {localFiles});
  const timeline = [];
  const started = performance.now();
  const hosts = new Map();
  function record(event) {
    stream?.signal.throwIfAborted();
    if (event.state?.runtime) hosts.set(event.state.name, event.state.runtime.machine);
    event.machine ??= hosts.get(event.to) ?? hosts.get(event.from) ?? registry.local.id;
    event.fromMachine ??= hosts.get(event.from);
    if (stream && !numeric) {
      stream.event(event);
      return;
    }
    if (timeline.length >= 10_000) {
      stream?.closeKeyboard();
      throw Error("La traccia ha raggiunto 10.000 eventi.");
    }
    const timed = { ...event, at: performance.now() - started };
    timeline.push(timed);
  }

  const numeric = records.find((cell) => cell.opcode.some((line) => line.startsWith("Line Input #1")));
  if (numeric) {
    if (!inputs.length || inputs.some((value) => !/^-?\d+$/.test(value) || Math.abs(Number(value)) > 1000)) {
      throw Error("Inserisci stimoli interi tra -1000 e 1000 per il programma numerico.");
    }
    const cells = records.map(createCell).map(snapshot);
    const working = cells.find((cell) => cell.name === numeric.name);
    const links = [
      { id: 0, from: null, to: numeric.name, tissue: numeric.name, label: "INPUT #1" },
      { id: 1, from: numeric.name, to: null, tissue: numeric.name, label: "OUTPUT" },
    ];
    const session = runSession(numeric, inputs);
    for (const [index, trace] of session.traces.entries()) {
      record({ kind: "bond", link: 0, to: numeric.name, stimulus: trace.stimolo });
      const state = { ...working, dream: session.history[index], stimulus: trace.stimolo, starts: index + 1, cached: trace.scelta === "dream" };
      record({ kind: "cell", to: numeric.name, stimulus: trace.stimolo, state, detail: trace.scelta + " · " + trace.passi + " passi · " + trace.decisione, members: trace.tessuto });
      if (trace.output !== "") record({ kind: "output", link: 1, from: numeric.name, stimulus: trace.output, detail: "Uscita numerica" });
    }
    for (const member of session.tissue) {
      if (!cells.some((cell) => cell.name === member.name)) cells.push(snapshot(createCell(member)));
    }
    return { cells, links, timeline };
  }

  if (records.some(cell => cell.meta.includes("device NATURAL"))) {
    events = [...inputs.map(value => ({type:"NATURAL", value})), ...events];
    if (!events.some(event => event.type === "NATURAL")) throw Error("Inserisci almeno un numero naturale.");
  }
  const liveKeyboard = stream && records.some((cell) => cell.meta.includes("device KEYBOARD"));
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "cell-editor-"));
  const links = [];
  const bondIds = new Map();
  const sendIds = new Map();
  let cells;
  let initialLinkCount;
  function registerBond(bond) {
    if (bondIds.has(bond)) return links[bondIds.get(bond)];
    const id = links.length;
    const link = { id, from: bond.from?.name ?? null, to: bond.to?.name ?? null, tissue: bond.tissue, label: bond.synapse };
    bondIds.set(bond, id);
    links.push(link);
    return link;
  }
  const bridge = registry.bridge.session((cell, frame) => {
    const state = snapshot(cell);
    const runtime = state.runtime;
    Object.assign(runtime, {machine:frame.machine, version:frame.version, state:frame.state,
      previous:frame.previous, next:frame.next});
    for (const side of ["input", "output"]) {
      frame[side].forEach((port, i) => {
        if (!port) return;
        const label = side.toUpperCase() + "[" + (port.key ?? i + 1) + "]";
        let slot = runtime.ports.find(p => p.label === label);
        if (!slot) runtime.ports.push(slot = {label});
        Object.assign(slot, port);
      });
    }
    state.dream = frame.dream;
    if (frame.kernels) runtime.kernels = frame.kernels;
    if (frame.genotype) state.kernel = frame.genotype.map(displayCode);
    record({kind:frame.kind, to:cell.name, machine:frame.machine, stimulus:frame.stimulus,
      detail:frame.detail ?? (frame.step && kernelLabel(frame.step)), state});
  }, stream?.observing);
  try {
    await registry.inventory();
    await runProgram(source, directory, undefined, {
      localFiles,
      machine: { bridge, id:registry.local.id },
      events: liveKeyboard ? stream.openKeyboard(events) : events,
      onLoad(loaded) {
        for (const cell of loaded.cells) hosts.set(cell.name, cell.runtime.machine);
        cells = loaded.cells.map(snapshot);
        for (const cell of loaded.cells) {
          for (const bond of [...cell.entanglements.input, ...cell.entanglements.output]) {
            for (const path of bond.passages ?? [bond]) registerBond(path);
          }
          for (const step of cell.areas.Kernel.filter((instruction) => instruction.function === "SEND")) {
            const key = cell.name + "/" + step.target;
            if (sendIds.has(key)) continue;
            const id = links.length;
            sendIds.set(key, id);
            links.push({ id, from: cell.name, to: step.target, label: step.function });
          }
        }
        initialLinkCount = links.length;
        stream?.graph(cells, links, () => loaded.cells.map(snapshot));
      },
      trace(event) {
        stream?.signal.throwIfAborted();
        if (event.kind === "cell" && event.cell.runtime.machine !== registry.local.id) return;
        if (event.kind === "bond") {
          record({ kind: "bond", machine:event.bond.to?.runtime.machine ?? event.bond.from?.runtime.machine, fromMachine:event.bond.from?.runtime.machine, link: bondIds.get(event.bond), from: event.bond.from?.name, to: event.bond.to?.name, stimulus: event.stimulus });
        } else if (event.kind === "clone" || event.kind === "rewire") {
          const removed = bondIds.has(event.bond) ? [bondIds.get(event.bond)] : [];
          bondIds.delete(event.bond);
          const bonds = event.bond ? [event.bond] : [...event.cell.entanglements.input, ...event.cell.entanglements.output];
          record({ kind: "growth", operation: event.kind, to: event.cell.name, detail: event.kind,
            state: snapshot(event.cell), added: bonds.filter(Boolean).map(registerBond), removed });
        } else if (event.kind === "growth") {
          record({
            kind: "growth", operation: event.operation, to: event.cell.name, stimulus: event.stimulus,
            state: snapshot(event.cell), symbol: event.symbol && snapshot(event.symbol),
            created: event.created?.map(cell=>snapshot(cell)),
            added: event.added.map(registerBond), removed: event.removed.map((bond) => bondIds.get(bond)),
          });
        } else if (event.kind === "kernel") {
          record({ kind: "kernel", to: event.cell.name, detail: kernelLabel(event.step) });
        } else if (event.kind === "send") {
          record({ kind: "send", link: sendIds.get(event.cell.name + "/" + event.target.name), from: event.cell.name, to: event.target.name, stimulus: event.stimulus });
        } else {
          record({ kind: event.kind, detail: event.detail, to: event.cell.name, tissue: event.tissue, stimulus: event.stimulus, state: snapshot(event.cell) });
        }
      },
      async instruction(step, channel, stimulus, signal) {
        if (step.function === "DELAY") {
          const duration = Number(step.time);
          record({ kind: "delay", detail: channel, stimulus: duration });
          await setTimeout(duration, undefined, { signal: signal ?? stream?.signal });
        }
        if (step.function === "WRITE") record({ kind: "output", detail: "VIDEO", stimulus });
        if (step.function === "SOUND") record({ kind: "output", detail: "AUDIO · " + channel, stimulus: step.hz });
        if (step.function === "CLOSE") record({ kind: "output", detail: "AUDIO · " + channel, stimulus: "OFF" });
      },
      output(cell, channel, stimulus) {
        record({ kind: "output", from: cell.name, detail: cell.device + (cell.device === "AUDIO" ? " · " + channel : ""), stimulus });
      },
      signal: stream?.signal,
      onFailure: () => stream?.closeKeyboard(),
    });
    return { cells, links, initialLinkCount, timeline, duration: performance.now() - started };
  } finally {
    await bridge.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
}

const host = process.env.CELL_HOST || "127.0.0.1";
const port = Number(process.argv[2] ?? 5182);
const token = process.env.CELL_TOKEN;
const loopback = ["127.0.0.1","localhost","::1"].includes(host);
const tls = process.env.CELL_CERT && process.env.CELL_KEY;
if (!loopback && (!tls || !token)) {
  throw new Error("Per l'ascolto in rete impostare CELL_CERT, CELL_KEY e CELL_TOKEN.");
}
const origins = new Set((process.env.CELL_ORIGINS ?? "").split(",").filter(Boolean));
const listener = async (request, response) => {
  try {
    const origin = request.headers.origin;
    if (origin && !origins.has(origin) && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) {
      return reply(response, {error:"Origine non ammessa."}, 403);
    }
    if (loopback && !token && !["127.0.0.1","localhost","[::1]"].some(name =>
      request.headers.host === name + ":" + server.address().port)) {
      return reply(response, {error:"Host non ammesso."}, 403);
    }
    if (origin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Methods","GET, POST, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers","Content-Type, Authorization");
    }
    if (request.method === "OPTIONS") { response.writeHead(204); return response.end(); }
    if (token && request.headers.authorization !== "Bearer " + token) {
      return reply(response, {error:"Token della Cell Machine richiesto o errato."}, 401);
    }
    const url = new URL(request.url, "http://localhost");
    if (request.method === "GET" && url.pathname === "/api/machines") {
      return reply(response, await registry.inventory());
    }
    if (request.method === "POST" && request.headers["content-type"] === "application/json") {
      if (url.pathname === "/api/studio/run") return await streamRun(response, await body(request));
      if (url.pathname === "/api/studio/attach") {
        const { program, machines, control:requestControl } = await body(request);
        const selected = await registry.select(machines);
        const running = registry.programs.get(program);
        if (!running) return reply(response, {error:"Il programma è terminato."}, 404);
        return running.attach(response, selected, subscribe(response, selected), {control:requestControl === true});
      }
      if (url.pathname === "/api/studio/subscriptions") {
        const { subscription, machines } = await body(request);
        const selection = subscriptions.get(subscription);
        if (!selection) return reply(response, {error:"Debug terminato."}, 404);
        const next = machines.length ? await registry.select(machines) : new Set();
        selection.clear();
        for (const id of next) selection.add(id);
        return reply(response, {machines:[...selection]});
      }
      if (url.pathname === "/api/studio/stop") {
        const { program } = await body(request);
        const running = registry.programs.get(program);
        if (!running) return reply(response, {error:"Programma già terminato."}, 404);
        running.stop();
        return reply(response, {ok:true});
      }
      if (url.pathname === "/api/studio/key") {
        const { session, key } = await body(request);
        const queue = keyboardSessions.get(session);
        if (!queue) return reply(response, { error: "Tastiera non attiva." }, 404);
        if (typeof key !== "string" || [...key].length !== 1) return reply(response, { error: "Atteso un carattere." }, 400);
        if (!queue.add({ type: "KEYBOARD", value: key })) return reply(response, { error: "Coda tastiera piena o chiusa." }, 409);
        return reply(response, { ok: true });
      }
    }
    if (request.method === "POST" && url.pathname === "/api/run" && request.headers["content-type"] === "application/json") {
      return reply(response, await execute(await body(request)));
    }
    return reply(response, { error: "Risorsa non trovata." }, 404);
  } catch (error) {
    return reply(response, { error: error.message }, 400);
  }
};
const server = tls
  ? https.createServer({cert:await fs.readFile(process.env.CELL_CERT), key:await fs.readFile(process.env.CELL_KEY)}, listener)
  : http.createServer(listener);
server.listen(port, host, () => console.log("Cell Machine", registry.local.id, (tls ? "https" : "http") + "://" + host + ":" + server.address().port));

// Optional public directory. It has no reference to program sessions,
// execution handlers, source code or debug streams.
if (process.env.CELL_PUBLIC_PORT) {
  const publicHost = process.env.CELL_PUBLIC_HOST || "127.0.0.1";
  const publicPort = Number(process.env.CELL_PUBLIC_PORT);
  const control = process.env.CELL_CONTROL_URL;
  if (control) {
    const url = new URL(control);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
      throw Error("CELL_CONTROL_URL richiede un URL HTTPS privo di credenziali.");
  }
  const machines = [{machine:registry.local.id, version:registry.local.version}];
  const directory = http.createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (request.method !== "GET" || !["/", "/api/machines"].includes(request.url))
      return reply(response, {error:"Risorsa non pubblica."}, 404);
    return reply(response, {discovery:true, machines, control});
  });
  directory.listen(publicPort, publicHost, () =>
    console.log("Cell Machine public", "http://" + publicHost + ":" + directory.address().port));
}
