import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { TextDecoder } from "node:util";

export const MAX_JSON = 8 * 1024 * 1024;
const MAX_STRUCTURE = 4 * MAX_JSON;
const utf8 = new TextDecoder("utf-8", {fatal:true});

// Each packet is self-contained. No compression dictionary crosses messages.
export function pack(value, limit = MAX_JSON) {
  return packBytes(Buffer.from(JSON.stringify(value)), limit);
}

export function packBytes(raw, limit) {
  if (raw.length > limit) throw new RangeError("Messaggio Cell troppo grande");
  const compressed = raw.length >= 32 ? deflateRawSync(raw, {level:3}) : null;
  const use = compressed && compressed.length < raw.length;
  return Buffer.concat([Buffer.from([use ? 1 : 0]), use ? compressed : raw]);
}

export function unpackBytes(bytes, limit) {
  if (bytes.length < 2 || bytes.length > limit + 1 || bytes[0] > 1)
    throw new Error("Pacchetto Cell non valido");
  const data = bytes.subarray(1);
  return bytes[0] ? inflateRawSync(data, {maxOutputLength:limit}) : data;
}

export function decodeJSON(raw) {
  return JSON.parse(utf8.decode(raw));
}

export function unpack(bytes, limit = MAX_JSON) {
  return decodeJSON(unpackBytes(bytes, limit));
}

// Scalar integers keep their free domain. Pick the narrowest native lane
// when it saves payload bytes over the canonical decimal spelling.
const signed = [Int8Array, Int16Array, Int32Array, BigInt64Array];
const unsigned = [Uint8Array, Uint16Array, Uint32Array, BigUint64Array];
function compactInteger(text) {
  if (text.length < 2 || text.length > 20 || !/^-?[1-9]\d*$/.test(text)) return text;
  const n = BigInt(text);
  for (const Lane of n < 0n ? signed : unsigned) {
    const bytes = Lane.BYTES_PER_ELEMENT;
    if (bytes >= text.length) break;
    if ((n < 0n ? BigInt.asIntN : BigInt.asUintN)(8 * bytes,n) === n)
      return Lane.of(bytes === 8 ? n : Number(n));
  }
  return text;
}

// Only structured values are sealed. The key stays in this execution and is
// never serialized into a Dream, a clone, a trace or a network frame.
export class QueueCodec {
  #key = randomBytes(32);

  seal(value) {
    if (typeof value === "string") return compactInteger(value);
    if (value === null || typeof value !== "object") return value;
    const bytes = pack(value, MAX_STRUCTURE);
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.#key, nonce);
    return Buffer.concat([nonce, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
  }

  open(packet) {
    if (ArrayBuffer.isView(packet) && !Buffer.isBuffer(packet)) return String(packet[0]);
    if (!Buffer.isBuffer(packet)) return packet;
    if (packet.length < 30 || packet.length > MAX_STRUCTURE + 29) throw new Error("Pacchetto FIFO non valido");
    const decipher = createDecipheriv("aes-256-gcm", this.#key, packet.subarray(0,12));
    decipher.setAuthTag(packet.subarray(-16));
    const bytes = Buffer.concat([decipher.update(packet.subarray(12,-16)), decipher.final()]);
    return unpack(bytes, MAX_STRUCTURE);
  }
}
