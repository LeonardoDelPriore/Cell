import { connectPeer } from "./transport.mjs";
import { Bridge } from "./bridge.mjs";
import { Machine } from "./machine.mjs";

// Only the Studio operator configures destinations. The web client can
// choose registered identities but cannot ask the server to dial a URL.
export class MachineRegistry {
  bridge = new Bridge();
  local;
  peers = new Map();
  programs = new Map();

  constructor(entries, id = "local") {
    this.local = new Machine([], {id});
    for (const entry of entries) {
      const match = /^([\w.-]+)(?:@([\w.-]+):(\d+))?$/.exec(entry);
      if (!match || match[1] === this.local.id || this.peers.has(match[1])) throw new Error("Machine non valida o duplicata: " + entry);
      const [, id, host, port] = match;
      this.peers.set(id, {id, host, port:Number(port)});
    }
  }

  async connect(peer) {
    if (peer.pending) return peer.pending;
    peer.pending = (async () => {
      try {
        if (!this.bridge.peers.has(peer.id)) {
          if (peer.host) {
            const socket = await connectPeer(peer);
            this.bridge.connectStream(peer.id, socket,()=>connectPeer(peer));
          } else this.bridge.spawn(peer.id);
        }
        if (!this.bridge.has(peer.id))
          return {machine:peer.id, online:false, error:"Riconnessione in corso"};
        const info = await this.bridge.describe(peer.id);
        return {...info, online:true, transport:this.bridge.peers.get(peer.id)?.transport ?? "Worker"};
      } catch (error) {
        if (!peer.host || error.message === "Identità Cell Machine inattesa")
          this.bridge.peers.get(peer.id)?.close?.();
        return {machine:peer.id, online:false, error:error.message};
      }
    })();
    try { return await peer.pending; } finally { peer.pending = null; }
  }

  async inventory() {
    const {id, version, states} = this.local;
    return {
      machines: [{ machine:id, version, states, online:true, transport:"Server",
          monitor:process.env.CELL_MONITOR_ID || null,monitorUrl:process.env.CELL_MONITOR_URL || null },
        ...await Promise.all([...this.peers.values()].map(peer => this.connect(peer)))],
      programs: [...this.programs].map(([id, program]) => ({id, name:program.name, started:program.started, keyboard:Boolean(program.keyboard)})),
    };
  }

  async select(ids) {
    const { machines } = await this.inventory();
    const available = machines.filter(m => m.online).map(m => m.machine);
    if (ids === undefined) return new Set(available);
    if (!Array.isArray(ids) || !ids.length || ids.some(id => !available.includes(id))) {
      throw new Error("Seleziona almeno una Cell Machine disponibile. Aggiorna le connessioni.");
    }
    return new Set(ids);
  }
}

// A second debugger gets the current graph, then only future events.
// Detaching it never cancels the program or takes ownership of its keyboard.
export class LiveProgram {
  cells = new Map();
  links = new Map();
  observers = new Set();

  constructor(name) {
    this.name = name;
    this.started = Date.now();
  }

  graph(cells, links) {
    for (const cell of cells) this.cells.set(cell.name, cell);
    for (const link of links) this.links.set(link.id, link);
  }

  publish(event) {
    if (event.state) this.cells.set(event.state.name, event.state);
    if (event.symbol) this.cells.set(event.symbol.name, event.symbol);
    for (const cell of event.created ?? []) this.cells.set(cell.name,cell);
    if (event.kind === "growth") {
      for (const id of event.removed) this.links.delete(id);
      this.graph([], event.added);
    }
    for (const observer of this.observers) observer.event(event);
  }

  observing(machine) {
    return [...this.observers].some(observer => observer.selected.has(machine));
  }

  attach(response, selected, subscription, {debug = true, control = false} = {}) {
    if (response.destroyed) return;
    const start = performance.now();
    response.writeHead(200, {"Content-Type":"application/x-ndjson; charset=utf-8", "Cache-Control":"no-store"});
    const send = data => {
      if (response.destroyed) return;
      if (response.writableLength > 4 * 1024 * 1024) return response.destroy();
      response.write(JSON.stringify(data) + "\n");
    };
    const metadata = {program:this.id, keyboard:control && this.keyboard ? this.id : null};
    const cells = this.snapshot?.() ?? [...this.cells.values()];
    send(debug ? {type:"graph", ...metadata, subscription, cells, links:[...this.links.values()]}
      : {type:"ready", ...metadata});
    const observer = {
      selected,
      event: event => {
        if (debug ? visible(event, selected) : event.kind === "output") send({type:"event", event:{...event, at:performance.now()-start}});
      },
      finish: error => { send(error ? {type:"error",error:error.message} : {type:"complete", duration:performance.now()-start}); response.end(); },
    };
    this.observers.add(observer);
    response.once("close", () => this.observers.delete(observer));
  }

  finish(error) {
    for (const observer of this.observers) observer.finish(error);
    this.observers.clear();
  }
}

export function visible(event, selected) {
  return event.kind === "growth" || selected.has(event.machine) ||
    (event.kind === "bond" && selected.has(event.fromMachine));
}
