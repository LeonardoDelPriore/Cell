import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { execFileSync } from "node:child_process";
import { connect as tlsConnect } from "node:tls";
import { deflateRawSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { MAX_JSON, pack, unpack, QueueCodec } from "../src/cellc/packets.mjs";
import { connectPeer, peerServer, streamPort } from "../src/cellc/transport.mjs";
import { Machine } from "../src/cellc/machine.mjs";
import { createCell } from "../src/cellc/cell.mjs";
import { Bridge } from "../src/cellc/bridge.mjs";
import { hostStream } from "../src/cellc/host.mjs";

const data = {type:"RNA",code:"OUTPUT = 44;",notes:Array(100).fill({frequenza:440,durata:500,volume:80})};

test("FIFO cifrate: una struttura, un elemento, apertura automatica e nessuna mutazione condivisa", t => {
  const c = createCell({name:"A",opcode:[]});
  const machine = new Machine([c]);
  const input = machine.port(c,"INPUT").channel;
  const output = machine.port(c,"OUTPUT").channel;
  const original = structuredClone(data);
  machine.enqueue(output,original);
  original.notes[0].volume = 0;
  const sealed = output.fifo[0];
  assert.ok(Buffer.isBuffer(sealed));
  assert.equal(sealed.includes("OUTPUT"),false);
  const size = Buffer.byteLength(JSON.stringify(data));
  t.diagnostic("JSON " + size + " B, FIFO " + sealed.length + " B");
  assert.ok(sealed.length < size);
  machine.enqueue(input,machine.dequeue(output));
  assert.equal(input.fifo.length,1);
  assert.notDeepEqual(input.fifo[0],sealed);
  assert.deepEqual(machine.read(c,"INPUT"),data);
  assert.equal(machine.read(c,"SIGNAL[1][notes][0][volume]"),80);
  assert.equal(machine.read(c,"INPUT"),null);
  assert.equal(machine.read(c,"SIGNAL"),null);
});

test("un pacchetto alterato o di un altro ambiente viene rifiutato", () => {
  const codec = new QueueCodec();
  const packet = codec.seal(data);
  assert.throws(() => new QueueCodec().open(packet));
  packet[14] ^= 1;
  assert.throws(() => codec.open(packet));
  assert.deepEqual(unpack(pack([1,"è","🧬",false,null])),[1,"è","🧬",false,null]);
  assert.throws(() => unpack(Buffer.concat([Buffer.from([1]),deflateRawSync(Buffer.alloc(MAX_JSON+1))])));
});

function socket(remoteAddress = "127.0.0.1") {
  return Object.assign(new EventEmitter(), {
    localAddress:"127.0.0.1",remoteAddress,writableLength:0,frames:[],
    write(frame){ this.frames.push(frame); },
    destroy(error){ this.destroyed = true; this.failure = error; },
  });
}

test("intestazioni frammentate, più pacchetti e limite in byte", () => {
  const stream = socket();
  const port = streamPort(stream);
  const got = [];
  port.on("message",m=>got.push(m));
  const messages = [{seq:1,value:"à🧬"},{seq:2,value:data},{seq:3,value:0}];
  for (const msg of messages) port.postMessage(msg);
  const wire = Buffer.concat(stream.frames);
  for (const byte of wire.subarray(0,19)) stream.emit("data",Buffer.from([byte]));
  stream.emit("data",wire.subarray(19));
  assert.deepEqual(got,messages);
  const malformed = Buffer.from(wire.subarray(0,8));
  malformed.writeUInt32BE(MAX_JSON+2,4);
  stream.emit("data",malformed);
  assert.match(stream.failure.message,/Intestazione/);
});

test("blocchi, pausa della scrittura e consegna atomica in ordine", () => {
  const stream = socket();
  stream.write = frame => stream.frames.push(frame) !== 1;
  const port = streamPort(stream), received = [];
  port.on("message", m => received.push(m));
  const first = {seq:1,text:"🧬".repeat(MAX_JSON/4+1)};
  const codec = new QueueCodec();
  assert.equal(codec.open(codec.seal(first)).text === first.text,true);
  port.postMessage(first);
  port.postMessage({seq:2});
  assert.equal(stream.frames.length,1);
  stream.emit("drain");
  assert.ok(stream.frames.length > 32);
  stream.emit("data", Buffer.concat(stream.frames.slice(0,-2)));
  assert.equal(received.length,0);
  stream.emit("data", Buffer.concat(stream.frames.slice(-2)));
  assert.deepEqual(received.map(m=>m.seq),[1,2]);
  assert.ok(received[0].text === first.text);
  for (const tail of [null,stream.frames[0],stream.frames[2],stream.frames.at(-1)]) {
    const broken = socket();
    streamPort(broken).on("message",()=>assert.fail("consegna parziale"));
    broken.emit("data",stream.frames[0]);
    if (tail) broken.emit("data",tail);
    else broken.emit("end");
    assert.ok(broken.failure);
  }
});

test("uno stream TCP non locale viene chiuso prima di inviare dati", () => {
  const plain = socket("192.0.2.1");
  assert.throws(()=>streamPort(plain),/TLS/);
  assert.equal(plain.destroyed,true);
  assert.equal(plain.frames.length,0);
});

const gitSSL = "C:/Program Files/Git/usr/bin/openssl.exe";
const openssl = fs.existsSync(gitSSL) ? gitSSL : "openssl";
test("mTLS tra processi logici: verifica reciproca e trasmissione RNA", {timeout:15000}, async t => {
  try { execFileSync(openssl,["version"],{windowsHide:true}); }
  catch { return t.skip("OpenSSL assente"); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cell-tls-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function identity(name) {
    fs.writeFileSync(path.join(dir,"test.cnf"),"[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN="+name+"\n[ext]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\n");
    execFileSync(openssl,["req","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1","-x509","-nodes","-days","1","-config","test.cnf","-keyout","key.pem","-out","cert.pem"],{cwd:dir,windowsHide:true,stdio:"pipe"});
    return {key:fs.readFileSync(path.join(dir,"key.pem")),cert:fs.readFileSync(path.join(dir,"cert.pem"))};
  }
  const client = identity("client"), host = identity("host");
  let accepted = 0;
  const server = peerServer({...host,ca:client.cert}, s => { accepted++; hostStream(s,{id:"M2"}); });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const bridge = new Bridge();
  t.after(async()=>{ await bridge.close(); server.close(); });
  const peer = {host:"127.0.0.1",port:server.address().port};
  await assert.rejects(connectPeer(peer,{...client,ca:client.cert}));
  const denied = tlsConnect({...peer,ca:host.cert,minVersion:"TLSv1.3"});
  denied.on("error",()=>{});
  await new Promise(resolve=>denied.once("close",resolve));
  assert.equal(accepted,0);
  const dial = () => connectPeer(peer,{...client,ca:host.cert});
  const secure = await dial();
  const link = bridge.connectStream("M2",secure,dial);
  assert.equal((await bridge.describe("M2")).machine,"M2");
  assert.equal(accepted,1);
  const c = createCell({name:"A",opcode:["INPUT","IF SIGNAL[1][type] == RNA : KERNEL[1] = SIGNAL[1][code]"]});
  new Machine([c]);
  c.runtime.machine="M2";
  const signal = AbortSignal.timeout(3000);
  await bridge.install("M2",c,signal);
  const normal = await bridge.deliver(c,0,data,signal);
  assert.deepEqual(normal.outputs,["44"]);
  for (const key of ["dream","input","output"]) assert.ok(!Object.hasOwn(normal,key));
  const debug = await bridge.deliver(c,0,data,signal,()=>{});
  assert.ok(Array.isArray(debug.dream));
  assert.deepEqual(debug.input[0].last,data);
  const resumed = once(link,"online");
  secure.destroy();
  await resumed;
  assert.equal(accepted,2);
  assert.equal((await bridge.describe("M2")).cells,1);
  assert.deepEqual((await bridge.deliver(c,0,data,signal)).outputs,["44"]);
  const bulk = AbortSignal.timeout(10000);
  const echo = createCell({name:"Eco",opcode:["OUTPUT = INPUT","OUTPUT = DREAM[1]"]});
  new Machine([echo]);
  const payload = {text:"è".repeat(300000)};
  echo.areas.Dream.push({input:"1",output:payload,memoria:true});
  echo.runtime.machine = "M2";
  await bridge.install("M2",echo,bulk);
  const result = await bridge.deliver(echo,0,{bulk:payload},bulk);
  assert.ok(result.outputs[0]?.bulk?.text === payload.text);
  assert.ok(result.outputs[1]?.text === payload.text);
  const counter = createCell({name:"Cicli",opcode:[
    "ADD DREAM[1], 1","OUTPUT = DREAM[1]","DELAY 5","IF DREAM[1] == 3 : SLEEP",
  ]});
  new Machine([counter],{id:"M2"});
  const session = bridge.session();
  const values = [];
  let finish;
  const idle = new Promise(resolve=>{finish=resolve;});
  try {
    await session.install("M2",counter,bulk,event=>{
      if (event.type === "output") values.push(event.value);
      if (event.type === "idle") finish(event);
    });
    const last = await idle;
    assert.deepEqual(values,["1","2","3"]);
    assert.equal(last.status.state,"SLEEP");
    assert.equal(Object.hasOwn(last,"dream"),false);
  } finally { await session.close(); }
});
