import {stream} from "../src/cellc/numbers.mjs";
import {createServer,connect} from "node:net";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {serveProgram} from "../src/cellc/native-bridge.mjs";
import {replicaServer} from "../src/cellc/native-replicas.mjs";
import {nativeRelay} from "../src/cellc/native-link.mjs";
import {spawn,execFileSync} from "node:child_process";
import {once} from "node:events";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {promisify} from "node:util";
import {execFile} from "node:child_process";
import assert from "node:assert/strict";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell,connect as linkCells,openThreads,runStimulatedCell} from "../src/cellc/cell.mjs";
import {prepareExecution,runProgram} from "../src/cellc/run.mjs";
import {genomeOf,materialize} from "../src/cellc/genome.mjs";
import {pack,unpack} from "../src/cellc/packets.mjs";
import {encodeValue,executableCode} from "../src/cellc/cell1.mjs";
import {Bridge} from "../src/cellc/bridge.mjs";
const cli=resolve(process.argv[2]);
const temp=mkdtempSync(join(tmpdir(),"cell3-"));
const servers=[], children=[], bridge=new Bridge();
const options={windowsHide:true,timeout:20000};
const source=name=>"native/examples/bridge-"+name+".cell";
function compile(name) {
  const file=join(temp,name+".cellg");
  execFileSync(cli,["compile",source(name),file,"."],options);
  return file;
}
async function start(cmd,args) {
  const child=spawn(cmd,args,{windowsHide:true,stdio:["ignore","pipe","inherit"]});
  children.push(child);
  const line=await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw Error("Bridge stopped");})]);
  return Number(/:(\d+)/.exec(String(line[0]))[1]);
}
try {
  const port=await start(cli,["serve",compile("somma"),"0","C1"]);
  const info=await bridge.connectNative("C1",{port});
  assert.equal(info.transport,"CEL/3");
  const values=await Promise.all(["10","12","20"].map(x=>bridge.exchange("C1",x)));
  assert.deepEqual(values,[["10"],["22"],["42"]]);
  console.log("Node -> C: 10, 22, 42");
  const node=await start(process.execPath,["src/cellc/native-bridge.mjs","serve",source("somma"),"0","Somma"]);
  const result=await promisify(execFile)(cli,["forward",compile("sorgente"),String(node),"1","1","2"],options);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/),["10","22","42"]);
  console.log("C -> Node -> C: 10, 22, 42");
  const echo=await start(cli,["serve",compile("eco"),"0","Eco"]);
  await bridge.connectNative("Eco",{port:echo});
  for (const x of [stream("Pippo"),stream("è🌍"),stream(""),null,"0","-123456789123456789123456789",{type:"cell-number",domain:"BYTE",value:"255"},
    {type:"cell-number",domain:"RATIONAL",value:"1/3"},{nested:{"0":"42","BYTE(0)":"8",value:null}}, "z".repeat(300000)]) {
    const [y]=await bridge.exchange("Eco",x);
    assert.deepEqual(y,x);
  }
  console.log("CEL/3 typed FIFO OK");
  const channel=await start(process.execPath,["src/cellc/native-bridge.mjs","serve",source("canale"),"0","Canale"]);
  const graph=await promisify(execFile)(cli,["forward",compile("rete"),String(channel),"3","1","4"],options);
  assert.equal(graph.stdout.trim(),"42");
  console.log("C -> Node -> C: nested CELL_CODE 42");
  const code={type:"cell-code",code:"OUTPUT = 42; SLEEP;"};
  assert.deepEqual((await bridge.exchange("Eco",code)).map(executableCode),[code]);

  const records=compileSource("[Base]({Kernel: INPUT; OUTPUT = 42; SLEEP;})\n[Modulo](1..n)=(Base)\n[Sistema](1..n)=[Modulo]");
  const cells=openThreads(linkCells(records.map(createCell),records.entry,records.routes));
  const original=prepareExecution({cells});
  // Compare the actual FIFO representation. Optional JS fields with undefined
  // values are absent in the bootstrap packet, including on local queues.
  const packet=unpack(pack(genomeOf(original.machine.names.get("Sistema"),true)));
  const [returned]=await bridge.exchange("Eco",packet);
  assert.deepEqual(encodeValue(returned),encodeValue(packet));
  let count=0;
  const batch=materialize(returned,"=>+[]",()=>"Copy"+(++count));
  const copy=prepareExecution({cells:openThreads(batch.cells)});
  await runStimulatedCell(batch.root,null,copy.deliver);
  assert.equal(copy.machine.read(batch.root.placeCells[0].placeCells[0],"OUTPUT"),"42");
  console.log("Node -> C -> Node: nested CELL_CODE 42");

  const receive=await start(process.execPath,["src/cellc/native-bridge.mjs","serve",source("ricevi"),"0","Ingresso","Risultato"]);
  const computed=await promisify(execFile)(cli,["forward",compile("invia"),String(receive),"3","1"],options);
  assert.equal(computed.stdout.trim(),"73");
  console.log("C -> Node: Genome executed on Node");
  const dest=await start(cli,["serve",compile("ricevi"),"0","Dest","1","2"]);
  const archive=join(temp,"system.bin");
  const tool="scripts/send-genome.mjs";
  execFileSync(process.execPath,[tool,"pack",archive,source("invia"),"Sistema"],options);
  // The compiler process has exited. The courier has no source or live cells.
  const reply=await promisify(execFile)(process.execPath,[tool,"send",archive,"Dest",String(dest)],options);
  assert.equal(reply.stdout.trim(),"73");
  console.log("Node -> C: archived Genome executed on C");

  // No value travels on the ordinary port 1. Only a restored, typed link
  // can deliver the source stimulus to the second member.
  const dynamic=compileSource("[Producer]({Kernel: INPUT; OUTPUT[BYTE(7)] = 41; SLEEP;})\n[Consumer]({Kernel: DREAM[0] = INPUT[BYTE(8)]; ADD DREAM[0], 1; OUTPUT = DREAM[0]; SLEEP;})\n[Group](1..n)=(Producer),(Consumer)");
  const {machine}=prepareExecution({cells:openThreads(linkCells(dynamic.map(createCell),dynamic.entry,dynamic.routes))});
  const producer=machine.names.get("Producer"), consumer=machine.names.get("Consumer");
  machine.rewire(producer,"ADDRESS(OUTPUT[BYTE(7)])",consumer.runtime.address,undefined,"BYTE(8)");
  const linked=genomeOf(machine.names.get("Group"),true);
  assert.equal(linked.genome.links.length,1);
  const target=await start(cli,["serve",compile("ricevi"),"0","Linked","1","2"]);
  await bridge.connectNative("Linked",{port:target});
  assert.deepEqual(await bridge.exchange("Linked",linked),["42"]);
  console.log("Node -> C: dynamic BYTE(7) to BYTE(8) restored");
  const rna=await start(cli,["serve",compile("rna"),"0","Kernel"]);
  await bridge.connectNative("Kernel",{port:rna});
  assert.deepEqual(await bridge.exchange("Kernel",{type:"cell-code",code:"DREAM[1][1] = -87; DREAM[1][2] = 87; DREAM[1][3] = 99; FOR DREAM[1] ORDER (ABS(FOR VALUE) ASC, FOR VALUE DESC); OUTPUT = FOR VALUE; SLEEP;"}),["87"]);
  const receiver=await start(process.execPath,["src/cellc/native-bridge.mjs","serve",source("rna"),"0","Ricevente"]);
  const installed=await promisify(execFile)(cli,["forward",compile("kernel"),String(receiver),"1","1"],options);
  assert.equal(installed.stdout.trim(),"87");
  console.log("Multi-criterion ORDER installed on both destinations");

  const writes=[];
  const led=serveProgram(readFileSync(source("ricevi"),"utf8"),{
    entry:"Ingresso",exit:"Risultato",port:0,
    output:(cell,line,value)=>writes.push([cell.device,value])
  });
  servers.push(led);
  await once(led,"listening");
  const remoteWrite=await promisify(execFile)(cli,["forward",compile("device"),String(led.address().port),"3","1"],options);
  assert.equal(remoteWrite.stdout.trim(),"17");
  assert.deepEqual(writes,[["LED","17"]]);
  const ledPort=await start(cli,["serve",compile("ricevi"),"0","Display","1","2"]);
  const log=[];
  children.at(-1).stdout.on("data",data=>log.push(data.toString()));
  const ledFile=join(temp,"led.bin");
  execFileSync(process.execPath,[tool,"pack",ledFile,source("device"),"Sistema"],options);


  // Split a header and discard the first completed response, forcing an
  // identical retransmission. The remote accumulator must only add once.
  let lost=false,targetPort=ledPort;
  const proxy=createServer(socket=>{
    const peer=connect(targetPort,"127.0.0.1");
    socket.on("error",()=>peer.destroy());
    peer.on("error",()=>socket.destroy());
    socket.on("close",()=>peer.destroy());
    socket.once("data",chunk=>{
      peer.write(chunk.subarray(0,3));
      setTimeout(()=>{peer.write(chunk.subarray(3));socket.pipe(peer);},5);
    });
    const blocks=[];
    peer.on("data",b=>blocks.push(b));
    peer.on("end",()=>{
      const reply=Buffer.concat(blocks);
      if (!lost && reply.length>=32 && reply.readBigUInt64BE(24)>0n) {
        lost=true;socket.destroy();
      } else socket.end(reply);
    });
  });
  servers.push(proxy);
  proxy.listen(0,"127.0.0.1");
  await once(proxy,"listening");
  const localWrite=await promisify(execFile)(process.execPath,[tool,"send",ledFile,"Display",String(proxy.address().port)],options);
  assert.equal(localWrite.stdout.trim(),"17");
  assert.equal(log.join("").trim(),"LED 17");
  console.log("Device rebound on C and Node");
  // Reverse the sender and receiver languages, including the actual export
  // instruction and the return inlet. Keep the inlet dormant until a reply.
  async function reverse(name,entry,outlet,destination,target,expected,reply) {
    const records=compileSource(readFileSync(source(name),"utf8"));
    const cells=openThreads(linkCells(records.map(createCell),records.entry,records.routes));
    const frames=[];
    const {machine,deliver,drain}=prepareExecution({cells},undefined,{
      output:(cell,scope,value)=>frames.push(value.text)
    });
    const address="Reverse"+name;
    const port=await start(cli,["serve",compile(destination),"0",address,...target]);
    await bridge.connectNative(address,{port});
    await runStimulatedCell(machine.names.get(entry),null,deliver);
    await drain();
    const fifo=machine.port(machine.names.get(outlet),"OUTPUT").channel;
    while(fifo.fifo.length) {
      const values=await bridge.exchange(address,machine.dequeue(fifo));
      if(reply) for(const value of values)
        await runStimulatedCell(machine.names.get(reply),value,deliver);
      else frames.push(...values);
      await drain();
    }
    assert.deepEqual(frames,expected,name+" -> "+destination);
    console.log("OK reverse",name,destination);
    console.log("CHECKED",source(name));
    console.log("CHECKED",source(destination));
  }
  await reverse("sorgente","Sorgente","Sorgente","somma",[],["10","22","42"],"Ritorno");
  await reverse("rete","Sistema","Invio","canale",[],["42"],"Ritorno");
  await reverse("invia","Sistema","Invio","ricevi",["1","2"],["73"]);
  await reverse("device","Sistema","Invio","ricevi",["1","2"],["17"]);
  await reverse("kernel","Origine","Origine","rna",[],["87"]);
  const nodeEcho=await start(process.execPath,["src/cellc/native-bridge.mjs","serve",source("eco"),"0","Eco","Eco","EchoNode"]);
  await bridge.connectNative("EchoNode",{port:nodeEcho});
  for (const x of [stream("è🌍"),null,"-123456789123456789",{nested:{"0":"42","BYTE(0)":"8",value:null}}])
    assert.deepEqual(await bridge.exchange("EchoNode",x),[x]);
  console.log("CHECKED",source("eco"));
  assert(lost);
  lost=false; targetPort=port;
  const other=new Bridge();
  try {
    await other.connectNative("C1",{port:proxy.address().port});
    assert.deepEqual(await other.exchange("C1","1"),["43"]);
    assert(lost);
    assert.deepEqual(await other.exchange("C1","2"),["45"]);
  } finally { await other.close(); }
  console.log("CEL/3 replay OK");

  const ssl=existsSync("C:/Program Files/Git/usr/bin/openssl.exe")?"C:/Program Files/Git/usr/bin/openssl.exe":"openssl";
  const identity=name=>{
    writeFileSync(join(temp,"tls.cnf"),"[req]\nprompt=no\ndistinguished_name=dn\nx509_extensions=ext\n[dn]\nCN="+name+"\n[ext]\nsubjectAltName=IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\n");
    execFileSync(ssl,["req","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1","-x509","-nodes","-days","1","-config","tls.cnf","-keyout","key.pem","-out","cert.pem"],{...options,cwd:temp,stdio:"pipe"});
    return {key:readFileSync(join(temp,"key.pem")),cert:readFileSync(join(temp,"cert.pem"))};
  };
  const host=identity("host"),client=identity("client");
  const gateway=nativeRelay({port:0,credentials:{...host,ca:client.cert}},{port:echo});
  servers.push(gateway);
  await once(gateway,"listening");
  const remote={host:"127.0.0.1",port:gateway.address().port,credentials:{...client,ca:host.cert}};
  const tls=new Bridge();
  try {
    await tls.connectNative("Eco",remote);
    assert.deepEqual(await tls.exchange("Eco","42"),["42"]);
    await assert.rejects(new Bridge().connectNative("Eco",{...remote,credentials:{...client,ca:client.cert}}));
  } finally { await tls.close(); }
  const tunnel=nativeRelay({port:0},remote);
  servers.push(tunnel);
  await once(tunnel,"listening");
  const mirrored=await promisify(execFile)(cli,["forward",compile("sorgente"),String(tunnel.address().port),"1","1","2"],options);
  assert.deepEqual(mirrored.stdout.trim().split(/\r?\n/),["10","12","20"]);
  console.log("CEL/3 mTLS and C -> gateway -> gateway -> C OK");

  const worker=await start(cli,["worker","0","M2"]);
  const publish=nativeRelay({port:0,credentials:{...host,ca:client.cert}},{port:worker});
  servers.push(publish);
  await once(publish,"listening");
  const route=nativeRelay({port:0},{...remote,port:publish.address().port});
  servers.push(route);
  await once(route,"listening");
  const program=join(temp,"distributed.cellg");
  execFileSync(cli,["compile","examples/kernel-remoti.cell",program,"."],options);
  const replica=await promisify(execFile)(cli,["distributed",program,"M1","M2",String(route.address().port)],options);
  assert.deepEqual(replica.stdout.trim().split(/\r?\n/),["10","1","2","3"]);
  console.log("CEL/3 replica over mTLS OK");

  const live=join(temp,"fitness-live.cellg");
  execFileSync(cli,["compile","examples/fitness-live.cell",live,"."],options);
  const liveValues=Array.from({length:7},(_,i)=>i);
  const active=await promisify(execFile)(cli,["distributed",live,"M1","M2",String(route.address().port),
    ...liveValues.flatMap(n=>["--input",String(n)])],{...options,env:{...process.env,CELL_NETWORK_FITNESS:"1"}});
  assert.deepEqual(active.stdout.trim().split(/\r?\n/),liveValues.map(n=>String(10+n)));
  assert.match(active.stderr,/Live Fitness plan=3 windows=\d+ remote=[1-9]/);
  console.log("CEL/3 live network Fitness over mTLS OK");
  const ballot=join(temp,"ballot.cellg");
  execFileSync(cli,["compile","examples/fitness-distribuita.cell",ballot,"."],options);
  const partner=replicaServer({machine:"M2",port:0});
  servers.push(partner);
  await once(partner,"listening");
  for (const [kind,peer] of [["C",route],["Node",partner]]) {
    const run=await promisify(execFile)(cli,["distributed",ballot,"M1","M2",String(peer.address().port),
      ...liveValues.flatMap(n=>["--input",String(n)])],{...options,env:{...process.env,CELL_NETWORK_FITNESS:"1"}});
    assert.deepEqual(run.stdout.trim().split(/\r?\n/),liveValues.map(n=>String(10+n)));
    assert.match(run.stderr,/Fitness coordinated=1 aborted=0/);
    console.log("C -> "+kind+" coordinated Fitness OK");
  }
  const mixed=new Bridge(), delivered=[], rendered=[];
  try {
    await mixed.connectNative("M2",{port:route.address().port});
    const deliver=mixed.deliver.bind(mixed);
    mixed.deliver=(cell,index,value,...rest)=>{
      delivered.push(String(value));
      return deliver(cell,index,value,...rest);
    };
    async function* streamInputs() {
      for (const value of liveValues) {
        yield {type:"NATURAL",value};
        await new Promise(resolve=>setTimeout(resolve,80));
      }
    }
    const result=await runProgram(readFileSync("examples/fitness-distribuita.cell","utf8"),join(temp,"mixed"),undefined,{
      machine:{id:"M1",bridge:mixed},networkFitness:true,events:streamInputs(),
      output:(_,line,frame)=>rendered.push(frame.text)
    });
    assert.deepEqual(rendered,liveValues.map(n=>String(10+n)));
    assert.equal(new Set(delivered).size,delivered.length);
    assert.ok(result.liveFitness.remote>0 && result.liveFitness.plan===3,JSON.stringify(result.liveFitness));
    assert.equal(result.liveFitness.coordinated,1,JSON.stringify(result.liveFitness));
    console.log("Node -> C coordinated Fitness over mTLS OK");
  } finally { await mixed.close(); }
} finally {
  for (const server of servers) server.close();
  await bridge.close();
  for (const p of children) if (p.exitCode===null) p.kill();
  rmSync(temp,{recursive:true,force:true});
}
