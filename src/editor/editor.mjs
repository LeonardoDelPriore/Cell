const get = (id) => document.getElementById(id);
const source = get("source");
const example = get("example");
const graph = get("nodes");
const stage = get("stage");
const canvas = get("edges");
const events = get("event-list");
const tabs = get("inspector-tabs");
const inspection = get("inspection");
const slider = get("step");

let fileName = "programma.cell";
let result = { cells: [], links: [], timeline: [] };
let cells = new Map();
let visibleLinks = [];
let graphRevision = -1;
let positions = new Map();
let rows = [];
let cursor = 0;
let selected = null;
let tissue = "";
let tab = "dream";
let timer;
let playing = false;
let connection;
let recording = false;
let debugging = true;
const liveVoices = new Map();
let keyboardSession;
let keyTail = Promise.resolve();
const activeCurves = new Map();
const pulses = new Map();
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let audioContext;
let timedTrace = false;
let clockOrigin;
let endTime;
let audioError = "";
const voices = new Map();

function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value !== undefined) item.textContent = value;
  if (className) item.className = className;
  return item;
}

function control(value, action, className) {
  const button = element("button", value, className);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function status(message, error = false) {
  const item = get("status");
  item.textContent = message;
  item.classList.toggle("error", error);
}

function valueOf(value) {
  if (value?.type === "cell-number" && value.anomaly) {
    const {anomaly,...clean} = value;
    const stack = Object.values(anomaly).map((item,index) => {
      const origin = item.cell ? item.cell + " KERNEL[" + item.kernel + "] " : "";
      const operands = item.left === undefined ? "" : " (" + valueOf(item.left) + ", " + valueOf(item.right) + ")";
      return "[" + (index + 1) + "] " + origin + item.operation + operands + " · " + item.code;
    });
    return valueOf(clean) + " · " + stack.join(" ← ");
  }
  if (value?.type === "cell-number" && value.domain === "COMPLEX") return "COMPLEX(" + value.real + ", " + value.imag + ")";
  if (value?.type === "cell-number" && value.domain === "IMAGINARY") return "IMAGINARY(" + value.imag + ")";
  if (value?.type === "cell-number") return value.domain ? value.domain + "(" + value.value + ")" : value.value;
  if (value?.type === "pixels") return value.width + " × " + value.height + " px · " + value.text;
  if (value === "\b") return "Backspace";
  if (value === undefined) return "—";
  if (value === null) return "NULL";
  if (value === "") return '""';
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

let endpoint = localStorage.getItem("cell.endpoint") || "http://127.0.0.1:5182";
let accessToken = "";
let activeProgram;
get("endpoint").value = endpoint;
function endpointURL(text) {
  const value = text.trim();
  const plain = /^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(value) || /:80(?:\/|$)/.test(value);
  const url = new URL(value.includes("://") ? value : (plain ? "http://" : "https://") + value);
  if (!["http:","https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw Error("Indica un IP con porta o un URL HTTP o HTTPS.");
  return url.href.replace(/\/$/, "");
}

function machineFetch(path, options = {}, url = endpoint, token = accessToken) {
  const headers = new Headers(options.headers);
  if (token) {
    const target = new URL(url);
    if (target.protocol !== "https:" && !["localhost","127.0.0.1","[::1]"].includes(target.hostname)) {
      throw Error("Per inviare il token a una macchina remota usa HTTPS.");
    }
    headers.set("Authorization", "Bearer " + token);
  }
  return fetch(url + path, { ...options, headers, redirect:"error", credentials:"omit", cache:"no-store" });
}

get("endpoint").addEventListener("input", () => { get("access-token").value = ""; });
get("endpoint-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (recording) return machineStatus("Scollega la sessione prima di cambiare server.", true);
  try {
    const url = endpointURL(get("endpoint").value);
    const token = get("access-token").value.trim();
    const response = await machineFetch("/api/machines", {signal:AbortSignal.timeout(6000)}, url, token);
    const inventory = await response.json();
    if (!response.ok || !inventory.machines?.length) throw Error(inventory.error || "Server Cell Machine non riconosciuto.");
    if (inventory.discovery) {
      return machineStatus(inventory.machines.map(m => "MACHINE " + m.machine + " · VERSION " + m.version).join(", ") +
        ". Controllo HTTPS · " + (inventory.control || "token richiesto"));
    }
    endpoint = url;
    accessToken = token;
    get("access-token").value = "";
    get("endpoint").value = endpoint;
    localStorage.setItem("cell.endpoint", endpoint);
    optedOut.clear();
    await refreshMachines();
  } catch (error) {
    machineStatus("Connessione non riuscita. " + error.message, true);
  }
});

async function request(path, options) {
  const response = path.startsWith("/api/examples") ? await fetch(path, options)
    : await machineFetch(path, {signal:AbortSignal.timeout(6000), ...options});
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

const connected = new Set();
const optedOut = new Set();
let subscription;
let watching = false;

function machineStatus(message, failed = false) {
  get("machine-status").textContent = message;
  get("machine-status").classList.toggle("error", failed);
}

async function refreshMachines() {
  const button = get("refresh-machines");
  button.disabled = true;
  try {
    const data = await request("/api/machines");
    if (data.discovery) throw Error("Indirizzo pubblico. Per il debug collega il server HTTPS.");
    const chosen = data.machines.filter(m => m.online && !optedOut.has(m.machine)).map(m => m.machine);
    if (subscription && (connected.size !== chosen.length || chosen.some(id => !connected.has(id)))) {
      await request("/api/studio/subscriptions", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({subscription, machines:chosen}),
      });
    }
    connected.clear();
    chosen.forEach(id => connected.add(id));
    renderTransport();
    const list = get("machine-list");
    list.replaceChildren();
    for (const {machine, version, online, states, transport, error,monitor,monitorUrl,blockchain,checkpoint} of data.machines) {
      const row = element("div", undefined, "machine-row" + (online ? "" : " offline"));
      const details = element("div");
      details.append(element("strong", "MACHINE " + machine),
        element("small", online ? "VERSION " + version + " · " + transport : "Non raggiungibile"));
      if (monitor) {
        const label=element("small","Monitor · "+monitor);
        label.title=monitorUrl ?? "";
        details.append(label);
      }
      if (blockchain?.length) details.append(element("small","Blockchain · "+blockchain.join(", ")));
      if (checkpoint) details.append(element("small","Salvataggio · "+new Date(checkpoint).toLocaleString()));
      details.title = online ? Object.keys(states).join(" · ") : error;
      const active = connected.has(machine);
      const toggle = control(active ? "Scollega" : "Connetti", async () => {
        toggle.disabled = true;
        if (active) optedOut.add(machine);
        else optedOut.delete(machine);
        await refreshMachines();
      });
      toggle.setAttribute("aria-label", toggle.textContent + " " + machine);
      toggle.setAttribute("aria-pressed", String(active));
      toggle.disabled = !online;
      row.append(details, toggle);
      list.append(row);
    }
    const programs = get("running-programs");
    programs.replaceChildren();
    for (const program of data.programs) {
      const row = element("div", undefined, "machine-row");
      const details = element("div", program.name);
      details.append(element("small", "In esecuzione · " + program.id.slice(0, 6)));
      const attach = control("Osserva", () => run(true, program.id));
      attach.disabled = recording || !connected.size;
      const resume = control("Gestisci", () => run(true, program.id, true));
      resume.disabled = attach.disabled;
      row.append(details, attach, resume);
      programs.append(row);
    }
    machineStatus(connected.size ? endpoint + " · " + [...connected].join(", ") :
      "Connetti una macchina per osservare gli stimoli.", !connected.size);
  } catch (error) {
    machineStatus(endpoint + " · " + error.message, true);
  } finally { button.disabled = false; }
}

get("refresh-machines").addEventListener("click", refreshMachines);

function updateInputs(preset) {
  const numeric = /Line Input #1|\(Natural\)|Device:\s*NATURAL\b/.test(source.value);
  const keyboard = /Device:\s*KEYBOARD|\(KEYBOARD\)|\[KEYBOARD\]\s*=/.test(source.value);
  const mouse = /Device:\s*MOUSE|\(Mouse\)/.test(source.value);
  get("numeric-label").hidden = !numeric;
  get("keyboard-label").hidden = !keyboard;
  get("mouse-label").hidden = !mouse;
  get("inputs").hidden = !(numeric || keyboard || mouse);
  if (preset) {
    get("inputs").open = numeric || keyboard || mouse;
    get("numeric").value = numeric ? "3, 4, 4, 4, 5" : "";
    get("keyboard").value = "";
    get("mouse").value = mouse ? "10,20" : "";
  }
}

function clearLibraries() {
  get("libraries").value = "";
  get("library-count").textContent = "Librerie locali";
}
get("clear-libraries").addEventListener("click", clearLibraries);
get("libraries").addEventListener("change", () => {
  const names = Array.from(get("libraries").files, file => file.name);
  get("library-count").textContent = ["Librerie locali", ...names].join(" · ");
});

function openSource(name, text) {
  clearLibraries();
  endRun();
  pause();
  fileName = name;
  source.value = text;
  get("filename").textContent = name;
  updateInputs(true);
  setMode(true);
  setResult({ cells: [], links: [], timeline: [] });
  status(name + " pronto");
}

async function openExample(name) {
  const data = await request("/api/examples?name=" + encodeURIComponent(name));
  openSource(name, data.source);
}

function endRun() {
  activeProgram = undefined;
  subscription = undefined;
  watching = false;
  get("end").textContent = "Termina";
  connection?.abort();
  connection = undefined;
  recording = false;
  keyboardSession = undefined;
  get("live-controls").hidden = true;
  renderTransport();
}

function setMode(debug) {
  debugging = debug;
  document.querySelector("main").classList.toggle("normal", !debug);
  document.querySelector(".workspace").hidden = !debug;
  document.querySelector(".inspector").hidden = !debug;
  get("program-output").hidden = debug;
  get("program-values").replaceChildren();
  liveVoices.clear();
  const keyboard = get("live-controls");
  const preview = get("pixel-preview");
  preview.hidden = true;
  if (debug) {
    get("graph-scroll").before(keyboard);
    document.querySelector(".inspector").append(preview);
  } else {
    get("program-keyboard").append(keyboard);
    get("program-display").append(preview);
  }
}

function showOutput(event) {
  if (event.detail.startsWith("AUDIO")) {
    if (event.stimulus === "OFF") liveVoices.delete(event.detail);
    else liveVoices.set(event.detail, event);
    sound(event);
  } else if (event.stimulus?.type === "pixels") {
    paintPixels(event.stimulus);
  } else {
    get("program-values").append(element("li", event.detail + " · " + valueOf(event.stimulus)));
  }
}

function receive(message) {
  switch (message.type) {
    case "graph":
      subscription = message.subscription;
      setResult({ cells: message.cells, links: message.links, timeline: [] });
    case "ready":
      activeProgram = message.program;
      renderTransport();
      keyboardSession = message.keyboard;
      if (keyboardSession) {
        get("live-controls").hidden = false;
        get("live-keyboard").focus({ preventScroll: true });
        status("Tastiera attiva. Premi un tasto per inviare uno stimolo.");
      }
      break;
    case "event":
      if (debugging) appendEvent(message.event);
      else showOutput(message.event);
      break;
    case "result":
      setResult(message.data);
      scheduleTick();
      break;
    case "complete":
      endTime = message.duration;
      break;
    case "error":
      throw Error(message.error);
  }
}

async function run(debug, program, control = false) {
  if (debug && !connected.size) return machineStatus("Connetti almeno una Cell Machine per avviare il debug.", true);
  if (recording) return;
  endRun();
  watching = Boolean(program) && !control;
  if (watching) get("end").textContent = "Scollega debugger";
  pause();
  setMode(debug);
  setResult({ cells: [], links: [], timeline: [] });
  const session = new AbortController();
  connection = session;
  recording = true;
  keyTail = Promise.resolve();
  status(watching ? "Osservazione in corso · " + program.slice(0, 6) : "Esecuzione in corso…");
  if (debug) play();
  else {
    renderTransport();
    enableAudio();
  }
  try {
    const deviceEvents = [
      { type: "KEYBOARD", value: get("keyboard").value, hidden: get("keyboard-label").hidden },
      { type: "MOUSE", value: get("mouse").value, hidden: get("mouse-label").hidden },
    ].filter((event) => !event.hidden && event.value !== "");
    const inputs = get("numeric-label").hidden ? [] : get("numeric").value.split(",").map((value) => value.trim()).filter(Boolean);
    const machines = [...connected];
    const response = await machineFetch(program ? "/api/studio/attach" : "/api/studio/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: session.signal,
      body: JSON.stringify(program ? {program, machines, control} : { source: source.value, name:fileName, inputs, events: deviceEvents, debug, machines,
        libraries:await Promise.all(Array.from(get("libraries").files, async file => ({name:file.name,source:await file.text()}))) }),
    });
    if (!response.ok) throw Error((await response.json()).error);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    while (true) {
      const chunk = await reader.read();
      if (chunk.done || connection !== session) break;
      pending += chunk.value;
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) if (line && connection === session) receive(JSON.parse(line));
    }
    if (connection === session) status(!debug || rows.length ? "Esecuzione completata." : "Esecuzione completata senza stimoli.");
  } catch (error) {
    if (connection === session && !session.signal.aborted) {
      pause();
      status(error.message, true);
    }
  } finally {
    if (connection === session) {
      endRun();
      refreshMachines();
      if (debug) scheduleTick();
      else silence();
    }
  }
}

function sendKey(key) {
  const session = keyboardSession;
  if (!session) return;
  keyTail = keyTail.then(async () => {
    if (keyboardSession !== session) return;
    await request("/api/studio/key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session, key }),
    });
  }).catch((error) => {
    if (keyboardSession === session) status(error.message, true);
  });
}

function eventTitle(event) {
  switch (event.kind) {
    case "bond": return (event.from ?? "Esterno") + " → " + (event.to ?? "Esterno") + (event.stimulus?.type === "pixels" ? " · Pixel" : "");
    case "send": return event.from + " → " + event.to + (event.stimulus?.type === "pixels" ? " · Pixel" : " · SEND");
    case "state": return event.to + " · Stato";
    case "fifo": return event.to + " · In coda";
    case "wait-alarm":
    case "fifo-pressure":
    case "fifo-recovery": return event.to + " · " + event.detail;
    case "dequeue": return event.to + " · Invio";
    case "growth": return event.to + " · " + ({clone:"Clonazione", rewire:"Collegamento", "-":"Rimozione in coda", "+":"Aggiunta in coda"}[event.operation] ?? event.operation);
    case "prediction": return event.to + " · " + (event.detail ?? "Anticipo Dream");
    case "verification": return event.to + " · Verifica · " + (event.detail ?? "Kernel");
    case "response":
    case "kernel": return event.to + " · " + event.detail;
    case "cell": return event.to + (event.detail ? " · " + event.detail : "");
    case "input": return "Ingresso · " + event.to;
    case "output": return "Uscita · " + event.detail;
    case "delay": return "Attesa · " + event.detail;
    default: return event.kind;
  }
}

function setResult(data) {
  result = data;
  timedTrace = data.cells.some((cell) => cell.device === "AUDIO" || cell.kernel.some((line) => /^(?:SOUND|CLOSE)\b/.test(line)));
  clockOrigin = undefined;
  endTime = data.duration;
  graphRevision = -2;
  tissue = "";
  selected = data.timeline.find((event) => data.cells.some((cell) => cell.name === event.to))?.to ?? data.cells[0]?.name ?? null;
  slider.max = data.timeline.length;
  rows = data.timeline.map(eventRow);
  events.replaceChildren(...rows);
  events.scrollTop = 0;
  seek(0);
}

function eventRow(event, index) {
  const row = control(undefined, () => {
    pause();
    seek(index + 1, true);
  }, "event");
  row.append(element("span", String(index + 1).padStart(2, "0"), "event-index"),
    element("strong", eventTitle(event)), element("span", valueOf(event.stimulus) + (event.kind === "delay" ? " ms" : ""), "event-data"));
  if (event.machine) {
    const machine = event.fromMachine && event.fromMachine !== event.machine
      ? event.fromMachine + " → " + event.machine : event.machine;
    row.querySelector("strong").prepend(element("span", machine, "machine-badge"));
  }
  row.title = eventTitle(event) + " · " + valueOf(event.stimulus);
  return row;
}

function appendEvent(event) {
  if (rows.length >= 10000) {
    detach();
    status("Limite della traccia raggiunto. Il programma continua sulla Cell Machine.");
    return;
  }
  const row = eventRow(event, rows.length);
  result.timeline.push(event);
  rows.push(row);
  events.append(row);
  slider.max = rows.length;
  renderTransport();
  scheduleTick();
}

function restoreGraph() {
  const history = result.timeline.slice(0, cursor);
  const revision = history.findLastIndex((event) => event.kind === "growth");
  if (revision === graphRevision) return;
  graphRevision = revision;
  cells = new Map(result.cells.map((cell) => [cell.name, cell]));
  const links = new Map(result.links.slice(0, result.initialLinkCount).map((link) => [link.id, link]));
  for (const event of history) {
    if (event.kind !== "growth") continue;
    cells.set(event.state.name, event.state);
    if (event.symbol) cells.set(event.symbol.name, event.symbol);
    for (const cell of event.created ?? []) cells.set(cell.name,cell);
    for (const id of event.removed) links.delete(id);
    for (const link of event.added) links.set(link.id, link);
  }
  visibleLinks = [...links.values()];
  if (selected && !cells.has(selected)) selected = tissue || result.cells[0]?.name || null;
  get("empty").hidden = cells.size > 0;
  get("counts").textContent = cells.size ? cells.size + " cellule · " + visibleLinks.length + " legami" : "";
  renderGraph();
}

function selectCell(cell) {
  selected = cell.name;
  if (cell.symbols) tab = "kernel";
  refresh(false);
}

function graphItem(cell, parents = []) {
  const name = cell.name;
  const isTissue = Boolean(cell.ordering);
  const title = control(undefined, () => selectCell(cell), isTissue ? "layer-title" : "node");
  title.title = name;
  title.append(element("strong", isTissue ? "[" + name + "]" : name),
    element("small", isTissue ? cell.ordering + " · " + cell.places.length + " posti" : cell.device ?? "Cellula"));
  if (!isTissue && cell.runtime) title.append(element("small", cell.runtime.machine, "machine-name"));
  if (!positions.has(name)) positions.set(name, []);
  positions.get(name).push({ anchor: title, parents });

  if (!isTissue || parents.includes(name)) return title;
  const layer = element("section", undefined, "tissue-layer");
  layer.setAttribute("aria-label", "Tessuto " + name);
  const contents = element("div", undefined, "layer-members");
  const nextParents = [...parents, name];
  for (const member of new Set(cell.places)) {
    if (!cells.has(member)) continue;
    const replicas = [...cells.values()].filter(item => item.replicaOf === member);
    const slot = replicas.length ? element("div", undefined, "replica-slot") : contents;
    slot.append(graphItem(cells.get(member), nextParents));
    for (const replica of replicas) slot.append(graphItem(replica, nextParents));
    if (slot !== contents) contents.append(slot);
  }
  layer.append(title, contents);
  return layer;
}

function renderGraph() {
  const ordered = [...cells.values()].filter((cell) => cell.ordering);
  const options = [["", "Tutti"], ...ordered.map((cell) => [cell.name, "[" + cell.name + "]"])];
  const tissues = get("tissues");
  tissues.replaceChildren(...(cells.size ? options.map(([name, text]) => {
    const button = control(text, () => {
      tissue = name;
      if (name) {
        selected = name;
        if (cells.get(name)?.symbols) tab = "kernel";
      }
      renderGraph();
      refresh(false);
    });
    button.setAttribute("aria-pressed", String(tissue === name));
    return button;
  }) : []));

  positions = new Map();
  const owner = cells.get(tissue);
  if (!owner) {
    const members = new Set(ordered.flatMap((cell) => cell.places));
    const roots = [...cells.values()].filter((cell) => !members.has(cell.name) && !members.has(cell.replicaOf));
    graph.replaceChildren(...roots.map((cell) => graphItem(cell)));
    return;
  }

  graph.replaceChildren(graphItem(owner));
  const members = new Set(positions.keys());
  const peers = new Set();
  for (const { from, to } of visibleLinks) {
    if (members.has(from) && !members.has(to)) peers.add(to);
    if (members.has(to) && !members.has(from)) peers.add(from);
  }
  const adjacent = [...peers].filter((name) => cells.has(name));
  if (adjacent.length) {
    const group = element("section", undefined, "adjacent-layer");
    group.setAttribute("aria-label", "Estremi esterni");
    const contents = element("div", undefined, "layer-members");
    contents.append(...adjacent.map((name) => {
      const cell = cells.get(name);
      const button = control(name, () => selectCell(cell), "node boundary-node");
      positions.set(name, [{ anchor: button, parents: [] }]);
      return button;
    }));
    group.append(element("h3", "Estremi esterni"), contents);
    graph.append(group);
  }
}

function anchorFor(locations, link) {
  if (!locations?.length) return null;
  return locations.find(({ parents }) => parents.at(-1) === link.tissue)
    ?? locations.find(({ parents }) => parents.includes(link.tissue))
    ?? locations[0];
}

function currentEvent() {
  return result.timeline[cursor - 1];
}

function point(rectangle, base) {
  return { x: rectangle.left - base.left + rectangle.width / 2, y: rectangle.top - base.top + rectangle.height / 2,
    w: rectangle.width, h: rectangle.height };
}

function draw() {
  activeCurves.clear();
  const bounds = stage.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(bounds.width * ratio);
  canvas.height = Math.round(bounds.height * ratio);
  canvas.style.width = bounds.width + "px";
  canvas.style.height = bounds.height + "px";
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  const points = new Map([...positions].map(([name, locations]) => [name, locations.map(({ anchor, parents }) => ({ parents, point: point(anchor.getBoundingClientRect(), bounds) }))]));
  const active = new Set(pulses.size ? pulses.keys() : [currentEvent()?.link]);
  const visible = visibleLinks.filter((link) => (!link.from || points.has(link.from)) && (!link.to || points.has(link.to)));
  for (const link of visible.sort((a, b) => Number(active.has(a.id)) - Number(active.has(b.id)))) {
    const a = anchorFor(points.get(link.from), link)?.point;
    const b = anchorFor(points.get(link.to), link)?.point;
    if (!a && !b) continue;
    const start = a ? { x: a.x, y: a.y + a.h / 2 } : { x: b.x, y: Math.max(2, b.y - b.h / 2 - 20) };
    const end = b ? { x: b.x, y: b.y - b.h / 2 - 3 } : { x: a.x, y: a.y + a.h / 2 + 20 };
    const isActive = active.has(link.id);
    const same = a && b && a.y === b.y;
    if (same) {
      start.x += a.w / 4;
      end.x -= b.w / 4;
      end.y = b.y + b.h / 2 + 4;
    }
    const bend = same ? end.y + 22 : (start.y + end.y) / 2;
    if (isActive) activeCurves.set(link.id, { start, end, bend });
    ctx.strokeStyle = ctx.fillStyle = isActive ? "#f5ca7a" : "#64798e";
    ctx.lineWidth = isActive ? 2.8 : 1.15;
    ctx.setLineDash(link.label === "SEND" ? [4, 3] : []);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(start.x, bend, end.x, bend, end.x, end.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const direction = end.y > bend ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(end.x, end.y);
    ctx.lineTo(end.x - 3.6, end.y - direction * 6);
    ctx.lineTo(end.x + 3.6, end.y - direction * 6);
    ctx.fill();
  }
}

function makeTable(headers, values) {
  const wrapper = element("div", undefined, "data-scroll");
  const table = element("table");
  const head = table.createTHead().insertRow();
  for (const header of headers) head.append(element("th", header));
  const tbody = table.createTBody();
  for (const row of values) {
    const tr = tbody.insertRow();
    for (const value of row) {
      const td = tr.insertCell();
      td.textContent = valueOf(value);
      td.title = td.textContent;
    }
  }
  wrapper.append(table);
  return wrapper;
}

function latestState(name) {
  for (let index = cursor - 1; index >= 0; index -= 1) {
    const state = result.timeline[index].state;
    if (state?.name === name) return state;
  }
  return cells.get(name);
}

function renderInspector() {
  const cell = latestState(selected);
  get("cell-name").textContent = cell?.name ?? "Nessuna cellula selezionata";
  get("cell-meta").textContent = cell ? [
    cell.ordering ? "Tessuto " + (cell.tissueIndex == null ? "" : "[" + cell.tissueIndex + "] ") + "· " + cell.ordering : cell.device ?? "Cellula",
    cell.cellIndex != null && !cell.ordering ? "CELLID " + valueOf(cell.cellIndex) : "",
    cell.parentId != null && !cell.ordering ? "PARENTID " + valueOf(cell.parentId) : "",
    cell.starts + " attivazioni",
    cell.runtime && !cell.ordering ? [cell.runtime.previous, cell.runtime.state, cell.runtime.next].filter(Boolean).join(" → ") : "",
    cell.runtime ? cell.runtime.machine + " · v" + cell.runtime.version : "",
    cell.lastKey !== undefined ? "Ultimo carattere " + JSON.stringify(cell.lastKey) : cell.stimulus !== undefined ? "Stimolo " + valueOf(cell.stimulus) : "",
    cell.cached ? "Risposta dal Dream" : "",
  ].filter(Boolean).join(" · ") : "";
  for (const button of tabs.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
  inspection.replaceChildren();
  if (!cell) return;
  const message = (text) => inspection.append(element("p", text, "empty-detail"));
  if (tab === "dream") {
    if (!cell.dream.length) return message("Nessuna riga nel Dream a questo passo.");
    const stats = cell.dreamStats;
    if (stats?.checks) {
      const percent = n => (100 * n).toFixed(1) + "%";
      inspection.append(element("p", "Accuratezza " + percent(stats.accuracy) + " · " +
        stats.correct + "/" + stats.checks + " verifiche · " + stats.anticipated + " anticipi"));
      const last = stats.last;
      inspection.append(element("p", "Input " + last.input + " · Previsione " + last.output +
        " · Confidenza " + percent(last.confidence) + " · Verificato " + last.verified));
    }
    const ms = value => value == null ? "—" : value.toFixed(5);
    if (cell.dream.some(row => row.tempoRisposta != null)) {
      inspection.append(makeTable(["Input", "Da ingresso a uscita (ms)"], cell.dream
        .filter(row => row.tempoRisposta != null).map(row => [row.input, ms(row.tempoRisposta)])));
    }
    inspection.append(makeTable(["Input", "Output", "Kernel ms", "Freq.", "Stato"], cell.dream.map((row) => [
      row.input, row.output, ms(row.tempo), row.frequenza, row.memoria ? "Memoria" : row.fissato ? "Fissato" : row.peso ?? "Appreso",
    ])));
    const reused = cell.dream.filter(row => row.riusi);
    if (reused.length) inspection.append(makeTable(["Input", "Dream ms", "Riusi", "Passi evitati"], reused.map(row => [
      row.input, ms(row.tempoDream), row.riusi, row.passi == null ? "—" : row.passi * row.riusi,
    ])));
  } else if (tab === "kernel") {
    if (!cell.kernel.length) return message("Kernel vuoto.");
    if (cell.runtime?.kernels?.length && !cell.ordering) {
      inspection.append(makeTable(["Kernel", "Precedente", "Stato", "Prossimo"], cell.runtime.kernels.map(
        k => [k.index, k.previous ?? "—", k.state, k.next ?? "—"])));
    }
    if (cell.symbols) {
      const symbolCode = cell.symbols.map((symbol) => "('" + symbol + "')").join(",");
      inspection.append(element("pre", "[" + cell.name + "](1..n)=" + symbolCode));
      const sequence = element("ol", undefined, "symbol-sequence");
      for (const [index, symbol] of cell.symbols.entries()) {
        const item = element("li");
        const button = control("('" + symbol + "')", () => {
          selected = cell.places[index];
          refresh(false);
        });
        button.title = "Posizione " + (index + 1);
        item.append(button);
        sequence.append(item);
      }
      inspection.append(sequence);
      return;
    }
    inspection.append(element("pre", cell.kernel.map((line, index) => String(index + 1).padStart(2, " ") + "  " + line).join("\n")));
  } else if (tab === "fitness") {
    if (!cell.fitness) return message("Fitness assente.");
    for (const [phase, instructions] of Object.entries(cell.fitness)) {
      inspection.append(element("div", phase, "inspection-title"), element("pre", instructions.join("\n") || "Nessuna istruzione"));
    }
    const decision = result.timeline.slice(0, cursor).findLast((event) => event.to === cell.name && event.members);
    if (decision) inspection.append(element("p", decision.detail), element("p", "Tessuto: " + decision.members.join(", ")));
  } else {
    const links = visibleLinks.filter((link) => link.from === cell.name || link.to === cell.name || link.tissue === cell.name);
    if (cell.runtime?.ports.length) {
      inspection.append(makeTable(["Canale", "Cellula", "In FIFO", "Memoria stimata", "SIGNAL / Output"], cell.runtime.ports.map(port =>
        [port.label, port.peer ?? "Aperto", port.depth, port.bytes == null ? "—" :
          port.bytes + " B" + (port.pressure ? " · soglia raggiunta" : ""), valueOf(port.last)])));
    }
    if (!links.length) return message("Nessun legame.");
    const input = links.filter((link) => link.to === cell.name || (!link.from && link.tissue === cell.name));
    const output = links.filter((link) => link.from === cell.name || (!link.to && link.tissue === cell.name));
    const tissueLinks = links.filter((link) => !input.includes(link) && !output.includes(link));
    for (const [label, group] of [["Input", input], ["Output", output], ["Legami del tessuto", tissueLinks]]) {
      if (!group.length) continue;
      inspection.append(element("div", label, "inspection-title"));
      for (const link of group) {
        const last = result.timeline.slice(0, cursor).findLastIndex((event) => event.link === link.id);
        const button = control((link.from ?? "Esterno") + " → " + (link.to ?? "Esterno"), () => {
          pause();
          seek(last + 1);
        }, "bond");
        button.append(element("small", link.label + " · " + (last < 0 ? "Nessun transito" : valueOf(result.timeline[last].stimulus))));
        button.disabled = last < 0;
        inspection.append(button);
      }
    }
  }
}

function renderPixels() {
  const event = currentEvent();
  const lastVideo = result.timeline.slice(0, cursor).findLast((item) => item.kind === "output" && item.stimulus?.type === "pixels");
  const frame = event?.stimulus?.type === "pixels" ? event.stimulus : lastVideo?.stimulus ?? latestState(selected)?.stimulus;
  paintPixels(frame);
}

function paintPixels(frame) {
  const figure = get("pixel-preview");
  figure.hidden = frame?.type !== "pixels";
  if (figure.hidden) return;
  const screen = get("pixel-screen");
  get("pixel-caption").textContent = valueOf(frame);
  const scale = Math.max(1, Math.min(7, Math.floor(250 / frame.width)));
  screen.width = frame.width * scale;
  screen.height = frame.height * scale;
  const context = screen.getContext("2d");
  context.fillStyle = "#18241f";
  context.fillRect(0, 0, screen.width, screen.height);
  context.fillStyle = "#92ecb4";
  for (const [y, row] of frame.rows.entries()) {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === "1") context.fillRect(x * scale, y * scale, scale, scale);
    }
  }
}

function refresh(scroll) {
  const event = currentEvent();
  const activeTissue = visibleLinks.find((link) => link.id === event?.link)?.tissue ?? event?.tissue;
  for (const [name, locations] of positions) {
    for (const { anchor, parents } of locations) {
      const active = name === activeTissue || ((event?.to === name || event?.from === name) && (!activeTissue || parents.includes(activeTissue) || locations.length === 1));
      anchor.classList.toggle("active", active);
      anchor.setAttribute("aria-pressed", String(selected === name));
    }
  }
  renderTransport();
  const row = rows[cursor - 1];
  if (scroll && row) {
    const view = events.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.bottom > view.bottom) events.scrollTop += item.bottom - view.bottom;
    else if (item.top < view.top) events.scrollTop -= view.top - item.top;
  }
  renderInspector();
  renderPixels();
  draw();
}

function seek(index, follow = false, preserveMotion = false) {
  if (!preserveMotion) stopMotion();
  rows[cursor - 1]?.removeAttribute("aria-current");
  cursor = Math.max(0, Math.min(index, rows.length));
  rows[cursor - 1]?.setAttribute("aria-current", "true");
  if (follow && currentEvent()?.to) selected = currentEvent().to;
  restoreGraph();
  refresh(follow);
}

function renderAudioStatus() {
  get("audio-status").textContent = audioError || (voices.size && audioContext?.state === "running"
    ? voices.size + (voices.size === 1 ? " voce attiva" : " voci attive") : "");
}

function silence() {
  for (const voice of voices.values()) {
    voice.oscillator.stop();
    voice.oscillator.disconnect();
    voice.gain.disconnect();
  }
  voices.clear();
  renderAudioStatus();
}

function restoreVoices() {
  if (!get("sound").checked) return;
  if (!debugging) {
    if (recording) for (const event of liveVoices.values()) sound(event);
    return;
  }
  if (!playing) return;
  const previous = result.timeline.slice(0, cursor);
  const current = new Map();
  for (const event of previous) {
    if (event.kind === "output" && event.detail.startsWith("AUDIO")) current.set(event.detail, event);
  }
  for (const event of current.values()) sound(event);
}

async function enableAudio() {
  if (!get("sound").checked) return;
  audioError = "";
  try {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) throw Error("Audio Web non disponibile.");
    audioContext ??= new Context();
    await audioContext.resume();
    restoreVoices();
  } catch {
    audioError = "Audio non disponibile nel browser.";
  }
  renderAudioStatus();
}

function sound(event) {
  if (!get("sound").checked || !audioContext || event.kind !== "output" || !event.detail.startsWith("AUDIO")) return;
  const key = event.detail;
  if (event.stimulus === "OFF") {
    const voice = voices.get(key);
    if (voice) {
      voice.oscillator.stop();
      voice.oscillator.disconnect();
      voice.gain.disconnect();
      voices.delete(key);
    }
    renderAudioStatus();
    return;
  }
  const hz = Number(event.stimulus);
  if (!Number.isFinite(hz) || hz <= 0) return;
  if (!voices.has(key)) {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    gain.gain.value = 0.045;
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start();
    voices.set(key, { oscillator, gain });
  }
  voices.get(key).oscillator.frequency.setValueAtTime(hz, audioContext.currentTime);
  renderAudioStatus();
}

function renderTransport() {
  slider.value = cursor;
  slider.disabled = !rows.length;
  get("position").textContent = cursor + " / " + rows.length;
  get("back").disabled = !cursor;
  get("next").disabled = cursor >= rows.length;
  get("play").disabled = playing || (!rows.length && !recording);
  get("play").textContent = !recording && cursor === rows.length && rows.length ? "Riproduci" : "Riprendi";
  get("pause").disabled = !playing;
  get("end").disabled = !recording || !activeProgram;
  get("detach").hidden = !activeProgram || watching;
  get("run").disabled = recording;
  get("debug").disabled = recording || !connected.size;
}

function stopMotion() {
  for (const { dot, timer } of pulses.values()) {
    clearTimeout(timer);
    dot?.remove();
  }
  pulses.clear();
}

function moveStimuli(links, duration) {
  for (const id of links) {
    const previous = pulses.get(id);
    clearTimeout(previous?.timer);
    previous?.dot?.remove();
    const timer = setTimeout(() => {
      pulses.get(id)?.dot?.remove();
      pulses.delete(id);
      draw();
    }, duration);
    pulses.set(id, { timer });
  }
  draw();
  if (reducedMotion.matches) return;
  for (const id of links) {
    const curve = activeCurves.get(id);
    if (curve) pulses.get(id).dot = moveStimulus(curve, duration);
  }
}

function moveStimulus({ start, end, bend }, duration) {
  const frames = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10;
    const u = 1 - t;
    const x = (u ** 3 + 3 * u ** 2 * t) * start.x + (3 * u * t ** 2 + t ** 3) * end.x;
    const y = u ** 3 * start.y + (3 * u ** 2 * t + 3 * u * t ** 2) * bend + t ** 3 * end.y;
    return { transform: "translate(" + x + "px," + y + "px)" };
  });
  const dot = element("span", undefined, "stimulus-dot");
  dot.setAttribute("aria-hidden", "true");
  stage.append(dot);
  dot.animate(frames, { duration, fill: "forwards" });
  return dot;
}

function pause() {
  playing = false;
  clearTimeout(timer);
  timer = undefined;
  stopMotion();
  draw();
  silence();
  renderTransport();
}

function scheduleTick(delay = 0) {
  if (!playing || timer !== undefined) return;
  if (timedTrace) return scheduleTimedTick();
  if (cursor >= rows.length) {
    if (!recording) pause();
    return;
  }
  timer = setTimeout(() => {
    timer = undefined;
    seek(cursor + 1, true);
    const event = currentEvent();
    sound(event);
    const duration = event.link !== undefined ? 200 : event.kind === "output" ? 140 : 32;
    if (event.link !== undefined) moveStimuli([event.link], duration);
    scheduleTick(duration);
  }, delay);
}

function scheduleTimedTick() {
  const next = result.timeline[cursor];
  if (!next && recording) return;
  if (clockOrigin === undefined && next) {
    const resumeAt = currentEvent()?.at ?? next.at;
    clockOrigin = performance.now() - resumeAt + (recording && cursor === 0 ? 60 : 0);
  }
  if (!next) {
    const remaining = endTime === undefined || clockOrigin === undefined ? 0 : clockOrigin + endTime - performance.now();
    if (remaining <= 0) return pause();
    timer = setTimeout(() => {
      timer = undefined;
      pause();
    }, remaining);
    return;
  }
  timer = setTimeout(() => {
    timer = undefined;
    const through = performance.now() - clockOrigin + 1;
    let index = cursor;
    const traversedLinks = new Set();
    while (index < result.timeline.length && result.timeline[index].at <= through) {
      const event = result.timeline[index++];
      sound(event);
      if (event.link !== undefined) traversedLinks.add(event.link);
    }
    if (index > cursor) {
      seek(index, true, true);
      if (traversedLinks.size) moveStimuli(traversedLinks, 220);
    }
    scheduleTick();
  }, Math.max(0, clockOrigin + next.at - performance.now()));
}

function play() {
  if (playing) return;
  if (!recording && cursor === rows.length) seek(0);
  if (!recording && !rows.length) return;
  clockOrigin = undefined;
  playing = true;
  enableAudio();
  renderTransport();
  scheduleTick();
}

example.addEventListener("change", () => {
  if (example.value) openExample(example.value).catch((error) => status(error.message, true));
});
get("file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    openSource(file.name, await file.text());
    example.value = "";
  } catch (error) {
    status(error.message, true);
  } finally {
    event.target.value = "";
  }
});
get("save").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([source.value], { type: "text/plain;charset=utf-8" }));
  const link = element("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
source.addEventListener("input", () => {
  updateInputs(false);
  status("Sorgente modificato.");
});
source.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !get("run").disabled) {
    event.preventDefault();
    run(event.shiftKey);
  }
});
get("run").addEventListener("click", () => run(false));
get("debug").addEventListener("click", () => run(true));
get("play").addEventListener("click", play);
get("pause").addEventListener("click", pause);
function detach() {
  endRun();
  pause();
  refreshMachines();
  status("Debugger scollegato. Il programma continua sulla Cell Machine.");
}
get("detach").addEventListener("click", detach);
get("end").addEventListener("click", async () => {
  if (watching) return detach();
  const program = activeProgram;
  if (!program) return;
  try {
    await request("/api/studio/stop", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({program}),
    });
    if (activeProgram === program) {
      endRun();
      pause();
    }
    refreshMachines();
    status("Programma terminato sulla Cell Machine.");
  } catch (error) { status(error.message, true); }
});
const liveKeyboard = get("live-keyboard");
liveKeyboard.addEventListener("input", (event) => {
  if (event.isComposing) return;
  for (const character of liveKeyboard.value) sendKey(character);
  liveKeyboard.value = "";
});
document.addEventListener("keydown", (event) => {
  if (!keyboardSession || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || (event.key !== "Backspace" && [...event.key].length !== 1)) return;
  if (event.target !== liveKeyboard && event.target.closest?.("input,textarea,select,[contenteditable]")) return;
  if (event.key === " " && event.target.closest?.("button")) return;
  event.preventDefault();
  sendKey(event.key === "Backspace" ? "\b" : event.key);
});
get("sound").addEventListener("change", () => {
  if (get("sound").checked && (playing || (!debugging && recording))) enableAudio();
  else {
    audioError = "";
    silence();
  }
});
get("back").addEventListener("click", () => { pause(); seek(cursor - 1, true); });
get("next").addEventListener("click", () => { pause(); seek(cursor + 1, true); });
slider.addEventListener("input", () => { pause(); seek(Number(slider.value), true); });
tabs.addEventListener("click", (event) => {
  if (event.target.dataset.tab) {
    tab = event.target.dataset.tab;
    renderInspector();
  }
});
new ResizeObserver(draw).observe(stage);

setResult(result);
refreshMachines();
try {
  const files = await request("/api/examples");
  const custom = element("option", "File locale");
  custom.value = "";
  example.append(custom);
  for (const name of files) example.append(element("option", name));
  if (files.length) {
    example.value = files.includes("hello-cell.cell") ? "hello-cell.cell" : files[0];
    await openExample(example.value);
  } else {
    status("Nessun esempio disponibile.");
  }
} catch (error) {
  status(error.message, true);
}
