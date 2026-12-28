import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { acceptLink } from "../src/cellc/link.mjs";
import { freezeHost,restoreHost,hostMachine } from "../src/cellc/host.mjs";
import { MachineRegistry } from "../src/cellc/programs.mjs";
import { Machine } from "../src/cellc/machine.mjs";
import { createCell } from "../src/cellc/cell.mjs";

async function connect(t) {
  let identity = {id:"M2",sessions:new Map()};
  const hosts = [];
  const server = createServer(socket=>acceptLink(socket,identity,(link,options)=>{
    hosts.push(link);
    hostMachine(link,options);
  }));
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const registry = new MachineRegistry(["M2@127.0.0.1:"+server.address().port]);
  const {bridge} = registry;
  t.after(async()=>{
    await bridge.close();
    for (const host of hosts) host.close();
    server.close();
  });
  assert.equal((await registry.inventory()).machines[1].online,true);
  async function restart() {
    const state = JSON.parse(JSON.stringify(await freezeHost(identity)));
    for (const link of identity.sessions.values()) link.close(false);
    identity = {id:"M2",sessions:new Map()};
    restoreHost(identity,state);
    hosts.push(...identity.sessions.values());
  }
  return {bridge,restart,client:bridge.peers.get("M2"),server:hosts[0],hosts};
}

// Cut the real socket after enqueue but before the matching ACK leaves it.
function dropConfirmation(link,prefix) {
  const wire = link.wire;
  const send = wire.postMessage;
  wire.postMessage = packet=>{
    if (packet.ack && packet.channel.startsWith(prefix)) return wire.close();
    send(packet);
  };
  return once(link,"offline");
}

test("OUTPUT perso dopo accodamento: il Kernel prosegue e il bridge ritrasmette senza duplicati", {timeout:10000}, async t=>{
  const {bridge,client,server,hosts} = await connect(t);
  const cell = createCell({name:"Clock",opcode:[
    "ADD DREAM[1], 1","OUTPUT = DREAM[1]","DELAY 10","IF DREAM[1] == 4 : SLEEP",
  ]});
  new Machine([cell],{id:"M2"});
  const signal = AbortSignal.timeout(8000);
  const values = [];
  let finished;
  const idle = new Promise(resolve=>{finished=resolve;});
  const offline = dropConfirmation(client,"out/");
  let reconnect;
  const permit = new Promise(resolve=>{reconnect=resolve;});
  const dial = client.reconnect;
  client.reconnect = async()=>{await permit;return dial();};
  const queued = new Promise(resolve=>{
    const send = server.postMessage.bind(server);
    server.postMessage = message=>{
      send(message);
      if (message.event?.type==="idle") resolve();
    };
  });
  await bridge.install("M2",cell,signal,event=>{
    if (event.type==="output") values.push(event.value);
    if (event.type==="idle") finished();
  });
  await offline;
  await queued;
  assert.equal(bridge.has("M2"),false);
  assert.deepEqual(values,["1"]);
  assert.deepEqual(server.outbox.filter(x=>x.channel.startsWith("out/")).map(x=>x.position),[1,2,3,4]);
  reconnect();
  await idle;
  assert.deepEqual(values,["1","2","3","4"]);
  assert.equal((await bridge.describe("M2")).cells,1);
  assert.equal(hosts.length,1);
  assert.equal(server.outbox.some(x=>x.channel.startsWith("out/")),false);
});

test("la perdita della conferma INPUT non ripete il calcolo e il Dream resta vivo", {timeout:10000}, async t=>{
  const {bridge,server,hosts} = await connect(t);
  const cell = createCell({name:"Somma",opcode:["ADD DREAM[0], INPUT","OUTPUT = DREAM[0]","SLEEP"]});
  new Machine([cell],{id:"M2"});
  const signal = AbortSignal.timeout(8000);
  await bridge.install("M2",cell,signal);
  const offline = dropConfirmation(server,"in/");
  const first = bridge.deliver(cell,0,"42",signal);
  await offline;
  assert.deepEqual((await first).outputs,["42"]);
  assert.deepEqual((await bridge.deliver(cell,0,"42",signal)).outputs,["84"]);
  assert.equal(hosts.length,1);
  assert.equal(server.received.get("in/"+cell.runtime.address+"/0"),2);
});

test("il peer ripristina replica, Dream e progressivi dopo un riavvio",{timeout:10000},async t=>{
  const {bridge,restart,client,hosts} = await connect(t);
  const cell = createCell({name:"Somma",opcode:["ADD DREAM[0], INPUT","OUTPUT = DREAM[0]","SLEEP"]});
  new Machine([cell],{id:"M2"});
  const signal = AbortSignal.timeout(8000);
  await bridge.install("M2",cell,signal);
  assert.deepEqual((await bridge.deliver(cell,0,"42",signal)).outputs,["42"]);
  const online = once(client,"online");
  await restart();
  await online;
  assert.deepEqual((await bridge.deliver(cell,0,"8",signal)).outputs,["50"]);
  assert.equal(hosts[1].received.get("in/"+cell.runtime.address+"/0"),2);
});

test("riavvio durante DELAY con OUTPUT senza ACK, nessuna emissione duplicata",{timeout:10000},async t=>{
  const {bridge,restart,client} = await connect(t);
  const cell = createCell({name:"Clock",opcode:[
    "ADD DREAM[1], 1","OUTPUT = DREAM[1]","DELAY 100","IF DREAM[1] == 3 : SLEEP",
  ]});
  new Machine([cell],{id:"M2"});
  const values = [];
  let done;
  const idle = new Promise(resolve=>{done=resolve;});
  let allow;
  const permit = new Promise(resolve=>{allow=resolve;});
  const dial = client.reconnect;
  client.reconnect = async()=>{await permit;return dial();};
  const offline = dropConfirmation(client,"out/");
  await bridge.install("M2",cell,AbortSignal.timeout(8000),event=>{
    if (event.type==="output") values.push(event.value);
    if (event.type==="idle") done();
  });
  await offline;
  await restart();
  allow();
  await idle;
  assert.deepEqual(values,["1","2","3"]);
});
