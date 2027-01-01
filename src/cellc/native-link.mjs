import {readRecord,writeRecord,forgetRecord} from "./fitness-journal.mjs";
import {join} from "node:path";
import {EventEmitter} from "node:events";
import {createServer,connect} from "node:net";
import {randomBytes} from "node:crypto";
import {setTimeout as wait} from "node:timers/promises";
import {connectPeer,peerServer} from "./transport.mjs";
import {numericConstant,spelling} from "./numbers.mjs";
import {encodeValue,decodeValue,limit} from "./cell1.mjs";

const magic=Buffer.from([67,69,76,3]);
function frame(token,seq,body) {
  const head=Buffer.alloc(32);
  magic.copy(head); head.writeUInt32BE(body.length,4);
  token.copy(head,8); head.writeBigUInt64BE(seq,24);
  return Buffer.concat([head,body]);
}

// One request and one reply per connection. Never allocate on a partial header.
function receive(socket) {
  return new Promise((resolve,reject)=>{
    const header=Buffer.alloc(32);
    let offset=0,body;
    const timer=setTimeout(()=>socket.destroy(),5000);
    const failed=()=>reject(new Error("CEL/3 connessione interrotta"));
    socket.on("error",failed);
    socket.once("close",()=>{clearTimeout(timer);failed();});
    socket.on("data",function data(chunk) {
      if (!body) {
        const n=chunk.copy(header,offset);
        offset+=n; chunk=chunk.subarray(n);
        if (offset!==32) return;
        const size=header.readUInt32BE(4);
        if (!header.subarray(0,4).equals(magic) || !size || size>limit) return socket.destroy();
        body=Buffer.allocUnsafe(size); offset=0;
      }
      if (chunk.length>body.length-offset) return socket.destroy();
      offset+=chunk.copy(body,offset);
      if (offset!==body.length) return;
      clearTimeout(timer);
      socket.off("data",data);
      socket.pause();
      socket.setTimeout(10000,()=>socket.destroy());
      resolve({header,body,seq:header.readBigUInt64BE(24),token:header.subarray(8,24)});
    });
  });
}
async function exchange(options,request) {
  const socket=options.local ? connect({host:"127.0.0.1",port:options.port}) :
    await connectPeer(options,options.credentials);
  try {
    const response=receive(socket);
    socket.write(request);
    const reply=await response;
    if (!reply.header.subarray(8).equals(request.subarray(8,32))) throw new Error("CEL/3 risposta inattesa");
    return reply;
  } finally { socket.destroy(); }
}

// Port dictionaries keep the spelling of a typed key, while CEL/3 sends
// the key as a value, including its original domain.
export function channelKey(key) {
  if(key==="NULL") return null;
  return typeof key==="string" && /^[A-Z0-9]+\(/.test(key) ? numericConstant(key) : key;
}

// A dedicated sequence space per replica keeps retries independent of
// the polling rate and of other programs using the same Bridge.
function replicaClient(port,options,version) {
  const copies=new Map();
  port.fitnessCut=address=>{
    const r=copies.get(address);
    return {native:true,keys:r.keys,cursor:r.link.cursor()};
  };
  port.recoverCut=(address,cut)=>{
    copies.get(address)?.link.close();
    copies.set(address,{link:nativePort(options,cut.cursor),keys:cut.keys,tail:Promise.resolve()});
  };
  port.on("close",()=>{for(const r of copies.values())r.link.close();copies.clear();});
  return ({seq,address,type,index=0,stimulus,genome,portKeys,phase,tx,pc})=>{
    if(!["install","deliver","release","fitness"].includes(type)) throw Error("Operazione replica sconosciuta");
    if(!address) throw Error("Indirizzo replica mancante");
    if(type==="install"){
      if(copies.has(address)) throw Error("Replica già installata");
      copies.set(address,{link:nativePort(options),keys:portKeys,tail:Promise.resolve()});
    }
    const r=copies.get(address);
    if(!r){
      if(type==="release") return port.emit("message",{seq,result:true});
      throw Error("Replica non installata");
    }
    const event=event=>port.emit("message",{replica:address,event});
    const request=body=>new Promise((resolve,reject)=>{
      const answer=m=>m.error?reject(Error(m.error)):resolve(m.result.outputs);
      r.link.once("message",answer);
      try {r.link.postMessage({type:"deliver",stimulus:body});}
      catch(error){r.link.off("message",answer);reject(error);}
    });
    const poll=async body=>{
      const [state,...events]=await request(body);
      for(const entry of events){
        const key=spelling(entry[1]);
        const out=r.keys.output.indexOf(key);
        if(out<0 && key!=="1") throw Error("Uscita remota sconosciuta "+key);
        event({type:"output",index,output:Math.max(out,0),value:entry[2]});
      }
      if(state==="1"){
        r.timer=setTimeout(()=>{
          if(copies.has(address)) r.tail=r.tail.then(()=>poll({1:"3"})).catch(fail);
        },4);
      }else event({type:"idle",status:{state:state==="2"?"RUNNING":"SLEEP",previous:"RUNNING",next:null,retired:false}});
    };
    const fail=error=>event({type:"failure",error:error.message});
    r.tail=r.tail.then(async()=>{
      if (type==="fitness") {
        const cursor=r.link.cursor();
        let reply;
        try { reply=await request({1:String(phase),2:String(tx),3:String(pc)}); }
        catch (error) {
          r.link.close();
          r.link=nativePort(options,cursor);
          throw error;
        }
        const [ok,epoch]=reply;
        if (epoch!==String(tx)) throw Error("Fitness transaction mismatch");
        port.emit("message",{seq,result:ok==="1"});
        return;
      }
      clearTimeout(r.timer);
      if(type==="release"){
        try {await request({1:"4"});}
        finally {copies.delete(address);r.link.close();}
      }else{
        event({type:"busy"});
        await poll(type==="install"?{1:"1",2:genome}:
          {1:"2",2:channelKey(r.keys.input[index]??String(index+1)),3:stimulus});
      }
      port.emit("message",{seq,result:type==="install"?version:{outputs:[]}});
    }).catch(error=>{port.emit("message",{seq,error:error.message});if(type!=="fitness") fail(error);});
  };
}

export function nativePort(options,cursor) {
  const port=new EventEmitter(), token=randomBytes(16);
  let position=0n,tail=Promise.resolve(),closed=false,last=0;
  if (cursor) { token.set(cursor.token); position=cursor.position; last=performance.now(); }
  port.cursor=()=>({token:Buffer.from(token),position});
  port.transport="CEL/3";
  port.close=()=>{if (!closed) {closed=true;port.emit("close");}};
  port.postMessage=job=>{
    const {seq,type,stimulus,index=0}=job;
    if(!closed && port.replicas && type!=="describe") return port.replicas(job);
    if (closed || !["describe","deliver"].includes(type) || index!==0)
      throw new Error("CEL/3 richiede un connettore pubblicato");
    const describe=type==="describe",body=encodeValue(describe ? null : stimulus);
    tail=tail.then(async()=>{
      if (closed) return;
      if (!describe && position && performance.now()-last>250000) {
        randomBytes(16).copy(token);
        position=0n;
      }
      const request=frame(token,describe?0n:++position,body);
      if (!describe) last=performance.now();
      for (let attempt=0;;attempt++) {
        try {
          const reply=await exchange(options,request);
          const outputs=decodeValue(reply.body,true);
          if(describe && !port.replicas && outputs[2]==="replica/1")
            port.replicas=replicaClient(port,options,outputs[1]);
          const result=describe ? {machine:outputs[0],version:outputs[1],transport:"CEL/3"} : {outputs};
          port.emit("message",{seq,result});
          return;
        } catch(error) {
          if (attempt>=2 || closed) throw error;
          await wait(100*(attempt+1));
        }
      }
    }).catch(error=>{
      port.emit("message",{seq,error:error.message});
      port.close();
    });
  };
  return port;
}

function listen({credentials,host="127.0.0.1",port=0},handle) {
  if (!credentials && host!=="127.0.0.1") throw new Error("CEL/3 richiede mTLS fuori dal loopback");
  const accept=async socket=>{
    try {
      const request=await receive(socket);
      const response=await handle(request);
      socket.end(frame(request.token,request.seq,response));
    } catch(error) { if(process.env.CELL_BRIDGE_DEBUG) console.error(error.message); socket.destroy(); }
  };
  const server=credentials ? peerServer(credentials,accept) : createServer(accept);
  server.maxConnections=64;
  return server.listen(port,host);
}

// mTLS gateway retains the exact request ID and CELL/1 bytes on retries.
export function nativeRelay(local,remote) {
  if (!local.credentials && !remote.credentials) throw new Error("Credenziali mTLS mancanti");
  return listen(local,async ({header,body})=>
    (await exchange({...remote,local:Boolean(local.credentials)},Buffer.concat([header,body]))).body);
}

export function nativeServer(options,deliver) {
  const sessions=new Map();
  let tail=Promise.resolve(),used=0;
  function expire(now){
    for (const [k,v] of sessions) if (now-v.time>300000) {
      options.expire?.(k);
      sessions.delete(k);
      used-=v.size;
    }
  }
  async function accept({body,seq,token}) {
    if (!seq) return encodeValue([options.machine,options.version,...(options.replicas?["replica/1"]:[])],true);
    const now=performance.now();
    expire(now);
    const key=token.toString("hex");
    const dir=options.fitnessStore??process.env.CELL_FITNESS_STORE;
    const file=options.replicas && dir && join(dir,"fitness-"+key+".node");
    if (file && !sessions.has(key) && seq>1n && sessions.size<64) {
      const record=readRecord(file);
      if (record) {
        if (record.machine!==options.machine || record.key!==key) throw Error("Sessione Fitness incompatibile");
        options.restore(key,record.cut);
        sessions.set(key,{...record.last,time:now});
        used+=record.last.size;
      }
    }
    const prior=sessions.get(key);
    if (prior?.seq===seq && prior.request.equals(body) && prior.reply) return prior.reply;
    if(!prior && sessions.size>=64 && options.replicas){
      for(const [id,item] of sessions)if(item.released){
        used-=item.size;
        sessions.delete(id);
        break;
      }
    }
    if (seq!==(prior?.seq??0n)+1n || (!prior && sessions.size>=64) || (prior && !prior.reply))
      throw new Error("CEL/3 progressivo inatteso");
    const value=decodeValue(body);
    const next={seq,request:body,time:now,size:body.length};
    const bytes=used-(prior?.size??0)+body.length;
    if (bytes>3*limit) throw new Error("CEL/3 memoria esaurita");
    // Reserve the sequence before invoking a stateful Kernel. If processing
    // fails, never execute the same request again in this session.
    sessions.set(key,next); used=bytes;
    const reply=encodeValue(await deliver(value,key),true);
    next.released=options.replicas && value[1]==="4";
    used+=reply.length;
    next.size=reply.length+body.length;
    if (file) {
      if (["5","6"].includes(value[1]) && decodeValue(reply,true)[0]==="1") {
        writeRecord(file,{key,machine:options.machine,cut:options.checkpoint(key),last:{...next,reply}});
      } else if (["2","3","4"].includes(value[1]) || (value[1]==="7" && decodeValue(reply,true)[0]==="1")) forgetRecord(file);
    }
    next.reply=reply;
    return reply;
  }
  const server=listen(options,request=>{
    const job=tail.then(()=>accept(request));
    tail=job.catch(()=>{});
    return job;
  });
  if(options.replicas){
    const sweep=setInterval(()=>expire(performance.now()),5000).unref();
    server.once("close",()=>clearInterval(sweep));
  }
  return server;
}
