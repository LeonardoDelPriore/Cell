import {EventEmitter} from "node:events";
import {hostMachine} from "./host.mjs";
import {nativeServer,channelKey} from "./native-link.mjs";
import {executableCode} from "./cell1.mjs";
import {MACHINE_VERSION} from "./version.mjs";
import {bindDreamLabels} from "./compile.mjs";
import {spelling} from "./numbers.mjs";

// CEL/3 uses one session per replica. Keep its scheduler separate from the
// request lifetime: a poll only takes completed output off the queue.
function start(message,session,machine,cut){
  const g=executableCode(message[2])?.genome;
  if (g?.members?.length!==1 || !g.members[0].opcode || g.members[0].device)
    throw Error("È richiesta una cellula senza endpoint");
  const member=g.members[0], port=new EventEmitter();
  const inputs=member.input.length?member.input:["1"],outputs=member.output.length?member.output:["1"];
  let active=false,failed,seq=0;
  const ballots=new Map();
  const queue=[], pending=new Set(),release=new Set();
  const emit=(key,value)=>{
    if (queue.length>=4096) throw Error("FIFO remota piena");
    queue.push({1:channelKey(key),2:value});
  };
  port.transport="CEL/3";
  port.waitForCapacity=()=>queue.length<256?undefined:new Promise(done=>release.add(done));
  port.postMessage=({seq,event,error,result})=>{
    if (!event && ballots.has(seq)) {
      const finish=ballots.get(seq);
      ballots.delete(seq);
      finish(result===true);
      return;
    }
    if (error || event?.type==="failure") failed=error??event.error;
    if (event?.type==="busy") active=true;
    if (event?.type==="idle") active=false;
    if (event?.type==="output") emit(outputs[event.output]??String(event.output+1),event.value);
    if (!event && result!==undefined) {
      pending.delete(seq);
      for (const x of result.outputs??[]) emit(outputs[0],x);
    }
  };
  hostMachine(port,{id:machine,version:MACHINE_VERSION,idleApoptosisMs:0,initialTurn:true});
  const send=job=>{
    pending.add(++seq);
    port.emit("message",{...job,address:session,seq});
  };
  const labels=new Map();
  const opcode=bindDreamLabels(member.opcode,labels,member.dream.map(d=>d.input));
  const dream=member.dream.map(d=>({...d,input:labels.get(d.input)??d.input}));
  if (cut) port.recoverCut(cut);
  else send({type:"install",name:"Replica",origin:member.origin??session,cellIndex:"1",
    parentId:member.parentId,opcode,kernelKeys:member.kernelKeys,kernelImages:member.kernelImages,
    dream,fitness:member.fitness,streaming:true,
    portKeys:{input:inputs.map(spelling),output:outputs.map(spelling)},
    ports:{input:inputs.map(()=>session),output:outputs.map(()=>session)}});
  return {
    checkpoint(){return {message,cut:port.fitnessCut(session)};},
    close(){port.emit("close");for(const done of release)done();release.clear();},
    request(msg){
      if(failed) throw Error(failed);
      if (["5","6","7"].includes(msg[1])) {
        if (msg[1]==="5" && (active || pending.size || queue.length)) return ["0",msg[2]];
        return new Promise(resolve=>{
          ballots.set(++seq,ok=>resolve([ok?"1":"0",msg[2]]));
          port.emit("message",{type:"fitness",seq,address:session,
            phase:Number(msg[1]),tx:Number(msg[2]),pc:Number(msg[3])});
        });
      }
      if(msg[1]==="2"){
        const index=inputs.findIndex(k=>spelling(k)===spelling(msg[2]));
        if(index<0 || !Object.hasOwn(msg,3)) throw Error("Canale non valido");
        send({type:"deliver",index,stimulus:msg[3],minimal:true});
      }
      const batch=queue.splice(0,64);
      if(queue.length<256){for(const done of release)done();release.clear();}
      return [active||pending.size||queue.length?"1":"0",...batch];
    }
  };
}
export function replicaServer({machine,...options}){
  if(!machine || Buffer.byteLength(machine)>128) throw Error("Nome Machine non valido");
  const jobs=new Map();
  function remove(key){jobs.get(key)?.close();jobs.delete(key);}
  const server=nativeServer({...options,machine,version:MACHINE_VERSION,replicas:true,expire:remove,
    checkpoint:key=>jobs.get(key).checkpoint(),
    restore:(key,{message,cut})=>jobs.set(key,start(message,key,machine,cut))},(msg,key)=>{
    if(msg[1]==="4"){remove(key);return ["0"];}
    if(msg[1]==="1" && !jobs.has(key))jobs.set(key,start(msg,key,machine));
    if(!jobs.has(key) || !["1","2","3","5","6","7"].includes(msg[1]))throw Error("Sessione non valida");
    return jobs.get(key).request(msg);
  });
  server.once("close",()=>{for(const key of jobs.keys())remove(key);});
  return server;
}
