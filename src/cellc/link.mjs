import { EventEmitter, once } from "node:events";
import { randomUUID } from "node:crypto";
import { streamPort } from "./transport.mjs";

// The sequence visible to the RPC layer is independent of the FIFO cursor.
function lane(message) {
  if (message.type === "deliver") return "in/" + message.address + "/" + message.index;
  if (message.result?.outputs?.length && message.source) return "out/" + message.source + "/0";
  if (message.event?.type === "output") return "out/" + message.replica + "/" + message.event.output;
  return "control";
}

// A logical connection survives socket replacement. Keep wire order across
// queues too, so that "idle" cannot overtake the outputs it completes.
export class BridgeLink extends EventEmitter {
  token = randomUUID();
  sent = new Map();
  received = new Map();
  outbox = [];
  inbox = [];
  bytes = 0;
  online = false;
  closed = false;
  established = false;
  backoff = 100;

  constructor(reconnect) {
    super();
    this.reconnect = reconnect;
  }

  postMessage(message) {
    if (this.closed) throw new Error("Sessione bridge chiusa");
    // Debug snapshots are optional. Never let them fill a disconnected FIFO.
    if ((!this.online || this.bytes > 1024*1024) && (message.event?.type === "trace" ||
        (!message.replica && message.event))) return;
    const channel = lane(message);
    const position = (this.sent.get(channel) ?? 0) + 1;
    const data = JSON.stringify({seq:position,channel,message});
    const size = Buffer.byteLength(data);
    if (size > 64*1024*1024) throw new RangeError("Messaggio bridge oltre 64 MiB");
    this.sent.set(channel,position);
    this.outbox.push({channel,position,data,size});
    this.bytes += size;
    this.flush();
  }

  async waitForCapacity(limit,signal) {
    if (this.bytes < limit) return;
    do { await once(this,"progress",{signal}); } while (this.bytes > limit/2);
  }

  flush() {
    if (!this.online || this.inFlight || !this.outbox.length) return;
    this.inFlight = true;
    this.write(JSON.parse(this.outbox[0].data));
  }

  write(frame) {
    try { this.wire.postMessage(frame); }
    catch { this.wire.close(); }
  }

  receive(frame) {
    if (this.paused) { this.paused.push(frame); return; }
    if (frame.end) return this.close(false);
    if (!this.online) {
      if (frame.ready !== this.token) return this.close(false);
      this.online = this.established = true;
      this.backoff = 100;
      this.flush();
      this.emit("online");
      return;
    }
    const {seq,channel,message} = frame;
    if (frame.ack) {
      const head = this.outbox[0];
      if (!head || head.channel !== channel || head.position !== seq) return this.wire.close();
      this.outbox.shift();
      this.bytes -= head.size;
      this.inFlight = false;
      this.flush();
      this.emit("progress");
      return;
    }
    if (!Number.isSafeInteger(message?.seq) || message.seq < 1 || channel !== lane(message))
      return this.wire.close();
    const last = this.received.get(channel) ?? 0;
    if (seq > last + 1) return this.wire.close();
    if (seq === last + 1) {
      this.inbox.push(message);
      this.received.set(channel,seq);
      if (this.inbox.length === 1) queueMicrotask(()=>{
        while (this.inbox.length) this.emit("message",this.inbox.shift());
      });
    }
    // ACK only after the receiving Machine owns the copy. A repeated frame
    // receives another ACK without a second enqueue or Kernel invocation.
    this.write({seq,channel,ack:true});
  }

  attach(wire,server=false) {
    if (this.closed || (this.identity && this.identity !== wire.identity)) {
      wire.close();
      throw new Error("Identità del bridge cambiata");
    }
    clearTimeout(this.timer);
    const previous = this.wire;
    this.wire = wire;
    this.identity = wire.identity;
    this.transport = wire.transport;
    this.online = server;
    this.inFlight = false;
    previous?.close();
    wire.on("message",frame=>{ if (wire === this.wire) this.receive(frame); });
    wire.on("error",()=>wire.close());
    wire.once("close",()=>{
      if (wire !== this.wire || this.closed) return;
      this.online = false;
      this.wire = null;
      this.emit("offline");
      this.retry();
    });
    if (server) {
      this.write({seq:1,ready:this.token});
      this.flush();
    } else this.write({seq:1,open:this.token,resume:this.established});
  }

  retry() {
    if (this.closed || !this.reconnect || this.wire) return;
    this.timer = setTimeout(async ()=>{
      try {
        const socket = await this.reconnect();
        if (this.closed || this.wire) return socket.destroy();
        this.attach(streamPort(socket));
      } catch { this.retry(); }
    },this.backoff);
    this.backoff = Math.min(5000,2*this.backoff);
  }

  snapshot() {
    return structuredClone({token:this.token, identity:this.identity, transport:this.transport,
      sent:[...this.sent],received:[...this.received],outbox:this.outbox});
  }

  static restore(options,state) {
    const link = new BridgeLink();
    const {token,identity,transport,sent,received,outbox} = structuredClone(state);
    Object.assign(link,{token,identity,transport,sent:new Map(sent),received:new Map(received),
      outbox,bytes:outbox.reduce((sum,frame)=>sum+frame.size,0),established:true});
    const key = JSON.stringify([options.id,identity,token]);
    options.sessions.set(key,link);
    link.once("close",()=>options.sessions.delete(key));
    return link;
  }

  close(notify=true) {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    if (notify && this.online) this.write({seq:1,end:true});
    this.online = false;
    this.wire?.close();
    this.emit("close");
  }
}

// Separate listeners and authenticated clients cannot claim each other's
// sessions. A restart loses the cursors: fail explicitly rather than replay.
const listeners = new WeakMap();
export function acceptLink(socket,options,start) {
  const wire = streamPort(socket);
  const listener = socket.server ?? options;
  if (!listeners.has(listener)) listeners.set(listener,new Map());
  const links = options.sessions ?? listeners.get(listener);
  wire.on("error",()=>wire.close());
  wire.once("message",({open,resume})=>{
    if (options.freezing || typeof open !== "string" || !/^[a-f0-9-]{36}$/.test(open)) return wire.close();
    const key = JSON.stringify([options.id,wire.identity,open]);
    let link = links.get(key);
    if (!link && resume) {
      wire.postMessage({seq:1,end:true});
      return;
    }
    if (!link) {
      link = new BridgeLink();
      link.token = open;
      links.set(key,link);
      link.once("close",()=>links.delete(key));
      start(link,options);
    }
    link.attach(wire,true);
  });
  return () => wire.close();
}
