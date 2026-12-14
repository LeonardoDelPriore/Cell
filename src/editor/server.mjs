import http from "node:http";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import { setTimeout } from "node:timers/promises";
import path from "node:path";
import { createCell } from "../cellc/cell.mjs";
import { compileSource, symbolSequence } from "../cellc/compile.mjs";
import { runProgram, runSession } from "../cellc/run.mjs";

const examples = new URL("../../examples/", import.meta.url);
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/editor.css", ["editor.css", "text/css"]],
  ["/editor.mjs", ["editor.mjs", "text/javascript"]],
  ["/cell-logo.svg", ["../../assets/logo.svg", "image/svg+xml"]],
]);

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

function snapshot(cell) {
  const members = cell.placeCells?.map((place) => place.areas.Kernel.find((step) => step.function === "CARATTERE")?.value);
  const symbols = cell.ordinatore === "1..n" && members && members.every((value) => value !== undefined)
    ? members : symbolSequence(cell.genotype);
  return {
    name: cell.name,
    device: cell.device,
    places: cell.places.slice(),
    ordering: cell.ordinatore,
    symbols,
    kernel: cell.genotype.slice(),
    fitness: cell.areas.Fitness,
    dream: structuredClone(cell.areas.Dream),
    stimulus: cell.stimulus,
    lastKey: cell.lastKey,
    starts: cell.thread?.starts.length ?? 0,
    cached: cell.cache ?? false,
  };
}

const keyboardSessions = new Map();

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
  const controller = new AbortController();
  const id = randomUUID();
  let queue;
  let sentGraph = false;
  const debug = settings.debug !== false;
  const close = () => {
    controller.abort();
    queue?.close();
    keyboardSessions.delete(id);
  };
  response.once("close", close);
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
  });
  const send = (message) => {
    if (!response.destroyed) response.write(JSON.stringify(message) + "\n");
  };
  try {
    const data = await execute(settings, {
      signal: controller.signal,
      debug,
      openKeyboard(initial) {
        if (controller.signal.aborted) throw controller.signal.reason;
        queue = keyboardQueue(initial);
        keyboardSessions.set(id, queue);
        return queue;
      },
      graph(cells, links) {
        sentGraph = true;
        send(debug ? { type: "graph", cells, links, keyboard: queue ? id : null }
          : { type: "ready", keyboard: queue ? id : null });
      },
      event(event) {
        if (!debug || sentGraph) send({ type: "event", event });
      },
      closeKeyboard() { queue?.close(); },
    });
    if (debug && !sentGraph) send({ type: "result", data });
    send({ type: "complete", duration: data.duration });
  } catch (error) {
    if (!controller.signal.aborted) send({ type: "error", error: error.message });
  } finally {
    close();
    response.end();
  }
}

function kernelLabel(step) {
  if (step.function === "WAIT OUTPUT") return `IF OUTPUT(${step.source}) == ${step.value} : OUTPUT = ${step.output}`;
  if (step.function === "CONDITION") {
    const value = step.value === "\b" ? "BACKSPACE" : "('" + step.value + "')";
    return [step.spelling, step.source, step.operator, value, ": OUTPUT =", step.output].join(" ");
  }
  if (step.function === "OUTPUT") return "OUTPUT = " + step.output;
  return [step.function, step.target, step.source].filter(Boolean).join(" ");
}

async function execute({ source, inputs = [], events = [] }, stream) {
  if (typeof source !== "string" || !Array.isArray(inputs) || !Array.isArray(events)) throw Error("Richiesta non valida.");
  if (inputs.length > 100 || events.length > 100) throw Error("Sono ammessi al massimo 100 stimoli per tipo.");
  const records = compileSource(source);
  const timeline = [];
  const started = performance.now();
  function record(event) {
    stream?.signal.throwIfAborted();
    if (stream?.debug === false) {
      if (event.kind === "output") stream.event(event);
      return;
    }
    if (timeline.length >= 10_000) {
      stream?.closeKeyboard();
      throw Error("La traccia ha raggiunto 10.000 eventi.");
    }
    const timed = { ...event, at: performance.now() - started };
    timeline.push(timed);
    stream?.event(timed);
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
  try {
    await runProgram(source, directory, undefined, {
      events: liveKeyboard ? stream.openKeyboard(events) : events,
      onLoad(loaded) {
        if (stream?.debug === false) {
          stream.graph();
          return;
        }
        cells = loaded.cells.map(snapshot);
        for (const cell of loaded.cells) {
          for (const bond of [...cell.entanglements.input, ...cell.entanglements.output]) {
            registerBond(bond);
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
        stream?.graph(cells, links);
      },
      trace(event) {
        stream?.signal.throwIfAborted();
        if (stream?.debug === false) return;
        if (event.kind === "bond") {
          record({ kind: "bond", link: bondIds.get(event.bond), from: event.bond.from?.name, to: event.bond.to?.name, stimulus: event.stimulus });
        } else if (event.kind === "growth") {
          record({
            kind: "growth", operation: event.operation, to: event.cell.name, stimulus: event.stimulus,
            state: snapshot(event.cell), symbol: event.symbol && snapshot(event.symbol),
            added: event.added.map(registerBond), removed: event.removed.map((bond) => bondIds.get(bond)),
          });
        } else if (event.kind === "kernel") {
          record({ kind: "kernel", to: event.cell.name, detail: kernelLabel(event.step) });
        } else if (event.kind === "send") {
          record({ kind: "send", link: sendIds.get(event.cell.name + "/" + event.target.name), from: event.cell.name, to: event.target.name, stimulus: event.stimulus });
        } else {
          record({ kind: event.kind, to: event.cell.name, tissue: event.tissue, stimulus: event.stimulus, state: snapshot(event.cell) });
        }
      },
      async instruction(step, channel, stimulus) {
        if (step.function === "DELAY") {
          const duration = Number(step.time);
          record({ kind: "delay", detail: channel, stimulus: duration });
          await setTimeout(duration, undefined, { signal: stream?.signal });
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
    await fs.rm(directory, { recursive: true, force: true });
  }
}

const host = "127.0.0.1";
const port = Number(process.argv[2] ?? 4174);
const server = http.createServer(async (request, response) => {
  try {
    const expectedHost = host + ":" + server.address().port;
    if (request.headers.host !== expectedHost || (request.headers.origin && request.headers.origin !== "http://" + expectedHost)) {
      return reply(response, { error: "Origine non ammessa." }, 403);
    }
    const url = new URL(request.url, "http://" + expectedHost);
    if (request.method === "GET" && assets.has(url.pathname)) {
      const [file, type] = assets.get(url.pathname);
      response.writeHead(200, {
        "Content-Type": type + "; charset=utf-8",
        "Content-Security-Policy": "default-src 'self'; style-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      });
      return response.end(await fs.readFile(new URL(file, import.meta.url)));
    }
    if (request.method === "GET" && url.pathname === "/api/examples") {
      const list = (await fs.readdir(examples, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(".cell")).map((entry) => entry.name).sort();
      const name = url.searchParams.get("name");
      if (!name) return reply(response, list);
      if (!list.includes(name)) return reply(response, { error: "Esempio non trovato." }, 404);
      return reply(response, { source: await fs.readFile(new URL(encodeURIComponent(name), examples), "utf8") });
    }
    if (request.method === "POST" && request.headers["content-type"] === "application/json") {
      if (url.pathname === "/api/studio/run") return streamRun(response, await body(request));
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
});
server.listen(port, host, () => process.stdout.write("Editor Cell: http://" + host + ":" + server.address().port + "\n"));
