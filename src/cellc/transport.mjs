import { EventEmitter, once } from "node:events";
import { readFileSync } from "node:fs";
import { connect, isIP } from "node:net";
import { connect as tlsConnect, createServer, TLSSocket } from "node:tls";
import { MAX_JSON, packBytes, unpackBytes, unpack, decodeJSON } from "./packets.mjs";

const magic = Buffer.from([0x43, 0x45, 0x4c, 1]); // CEL, wire version 1
const headerSize = 8;
const block = 256 * 1024;
const maxMessage = 64 * 1024 * 1024;
const metadata = 12; // transfer id, total JSON bytes, byte offset

function* frames(raw, id) {
  const split = raw.length > block;
  for (let offset = 0; offset < raw.length; offset += block) {
    const body = packBytes(raw.subarray(offset, offset + block), block);
    const header = Buffer.allocUnsafe(headerSize + (split ? metadata : 0));
    magic.copy(header);
    header.writeUInt32BE(body.length + header.length - headerSize, 4);
    if (split) {
      header[3] = 2;
      header.writeUInt32BE(id, 8);
      header.writeUInt32BE(raw.length, 12);
      header.writeUInt32BE(offset, 16);
    }
    yield Buffer.concat([header, body]);
  }
}
const loopback = address => ["127.0.0.1","::1","::ffff:127.0.0.1"].includes(address);

export function bridgeCredentials(env = process.env) {
  const {CELL_BRIDGE_CA:ca, CELL_BRIDGE_CERT:cert, CELL_BRIDGE_KEY:key} = env;
  if (!ca || !cert || !key) throw new Error("Il bridge richiede CELL_BRIDGE_CA, CELL_BRIDGE_CERT e CELL_BRIDGE_KEY");
  return {ca:readFileSync(ca),cert:readFileSync(cert),key:readFileSync(key)};
}

function tlsOptions({ca,cert,key}) {
  if (!ca || !cert || !key) throw new Error("Credenziali del bridge incomplete");
  return {ca,cert,key,minVersion:"TLSv1.3",rejectUnauthorized:true};
}

export function peerServer(credentials, accept) {
  return createServer({...tlsOptions(credentials), requestCert:true, handshakeTimeout:5000}, socket => {
    if (!socket.authorized) return socket.destroy();
    accept(socket);
  });
}

export async function connectPeer({host,port}, credentials) {
  const configured = ["CELL_BRIDGE_CA","CELL_BRIDGE_CERT","CELL_BRIDGE_KEY"].some(key => process.env[key]);
  const local = (loopback(host) || host === "localhost") && !credentials && !configured;
  if (local && host === "localhost") host = "127.0.0.1";
  const socket = local ? connect({host,port}) : tlsConnect({
    ...tlsOptions(credentials ?? bridgeCredentials()), host, port, servername:isIP(host) ? undefined : host,
  });
  try {
    await once(socket, local ? "connect" : "secureConnect", {signal:AbortSignal.timeout(5000)});
    return socket;
  } catch (error) {
    socket.destroy();
    throw error;
  }
}

// Verify the actual socket endpoints, even for streams supplied by embedders.
export function streamPort(stream) {
  const secure = stream instanceof TLSSocket;
  if (secure ? !stream.authorized || stream.getProtocol() !== "TLSv1.3"
    : !loopback(stream.localAddress) || !loopback(stream.remoteAddress)) {
    stream.destroy();
    throw new Error("Bridge esterno senza TLS 1.3 autenticato");
  }
  const port = new EventEmitter();
  port.transport = secure ? "mTLS" : "TCP locale";
  port.identity = secure ? stream.getPeerCertificate().fingerprint256 : "loopback";
  stream.setKeepAlive?.(true, 10000);
  const pending = [];
  let queued = 0, serial = 0, blocked = false;
  function flush() {
    blocked = false;
    while (pending.length && !stream.destroyed) {
      const {value, done} = pending[0].iterator.next();
      if (done) {
        queued -= pending.shift().size;
      } else if (stream.write(value) === false) {
        blocked = true;
        stream.once("drain", flush);
        return;
      }
    }
  }
  port.postMessage = value => {
    const raw = Buffer.from(JSON.stringify(value));
    if (raw.length > maxMessage) throw new RangeError("Messaggio bridge oltre 64 MiB");
    const size = raw.length + Math.ceil(raw.length / block) * (headerSize + metadata + 1);
    if (stream.destroyed || pending.length >= 4096 || stream.writableLength + queued + size > 3 * maxMessage)
      throw new Error("Bridge chiuso o coda di invio piena");
    queued += size;
    pending.push({size,iterator:frames(raw, ++serial >>> 0)});
    if (!blocked) flush();
  };
  port.close = () => stream.destroy();
  let batch;
  stream.once("close", () => {
    pending.length = 0;
    batch = undefined;
    stream.off("drain", flush);
    port.emit("close");
  });
  stream.once("error", error => port.emit("error", error));
  // TCP can split a header, split a payload or coalesce multiple packets.
  const header = Buffer.alloc(headerSize);
  let target = header, used = 0;
  stream.on("data", chunk => {
    let offset = 0;
    while (offset < chunk.length) {
      const count = chunk.copy(target, used, offset, offset + target.length - used);
      used += count;
      offset += count;
      if (used !== target.length) continue;
      used = 0;
      if (target === header) {
        const size = header.readUInt32BE(4);
        const valid = header[3] === 2
          ? size >= metadata + 2 && size <= metadata + block + 1
          : header[3] === 1 && !batch && size >= 2 && size <= MAX_JSON + 1;
        if (!header.subarray(0,3).equals(magic.subarray(0,3)) || !valid)
          return stream.destroy(new Error("Intestazione bridge non valida"));
        target = Buffer.allocUnsafe(size);
        continue;
      }
      let message;
      const body = target;
      target = header;
      try {
        if (header[3] === 1) message = unpack(body);
        else {
          const id = body.readUInt32BE(), total = body.readUInt32BE(4), start = body.readUInt32BE(8);
          batch ??= {id,total,next:0,parts:[]};
          if (total <= block || total > maxMessage || batch.id !== id || batch.total !== total || batch.next !== start)
            throw new Error("Frammento inatteso");
          const expected = Math.min(block, total - start);
          const part = unpackBytes(body.subarray(metadata), expected);
          if (part.length !== expected) throw new Error("Frammento incompleto");
          batch.parts.push(part);
          batch.next += part.length;
          if (batch.next < total) continue;
          message = decodeJSON(Buffer.concat(batch.parts,total));
          batch = undefined;
        }
      }
      catch { return stream.destroy(new Error("Pacchetto bridge non valido")); }
      if (!Number.isSafeInteger(message?.seq) || message.seq < 1)
        return stream.destroy(new Error("Sequenza bridge non valida"));
      port.emit("message", message);
    }
  });
  stream.once("end", () => {
    if (target !== header || used || batch) stream.destroy(new Error("Pacchetto bridge incompleto"));
  });
  return port;
}
